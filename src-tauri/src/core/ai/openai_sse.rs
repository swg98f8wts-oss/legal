use std::time::Duration;

use futures_util::StreamExt;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::core::ai::history::{ensure_thread, load_thread_messages, save_chat_message};
use crate::core::ai::sse_parser::SseAccumulator;
use crate::core::ai::{
    build_context_note, AiConfig, AssistantTurn, ChatContext, StreamEventPayload, ToolTraceItem,
};
use crate::core::tools::{execute_tool, run_web_search, tool_schemas_with_web};
use crate::core::AppError;
use crate::db::Database;

const AI_CONNECT_TIMEOUT_SECS: u64 = 12;
const AI_READ_TIMEOUT_SECS: u64 = 90;
const MAX_TOOL_ROUNDS: usize = 6;
const SYSTEM_PROMPT: &str = "Ты — ИИ-агент российского юриста в приложении Legal. \
Опирайся на законодательство РФ и используй инструменты Tool Bus. \
При редактировании открытого документа вызывай update_document с его doc_id. \
Если используешь web_search, в конце каждого абзаца с фактами из интернета добавляй ссылку в формате Markdown [Название](https://...) для отображения кнопки-источника. \
Всегда указывай точные ссылки на статьи кодексов РФ (например, ст. 395 ГК РФ).";

pub fn build_streaming_client() -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder().connect_timeout(Duration::from_secs(AI_CONNECT_TIMEOUT_SECS)).read_timeout(Duration::from_secs(AI_READ_TIMEOUT_SECS)).build()
        .map_err(|e| AppError::Network(format!("Не удалось создать HTTP-клиент ИИ: {e}")))
}

pub fn build_ping_client() -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder().connect_timeout(Duration::from_secs(AI_CONNECT_TIMEOUT_SECS)).timeout(Duration::from_secs(20)).build()
        .map_err(|e| AppError::Network(format!("Не удалось создать HTTP-клиент ИИ: {e}")))
}

pub fn map_http_status_error(status: reqwest::StatusCode, body: &str) -> AppError {
    let code = status.as_u16();
    match code {
        401 | 403 => AppError::Network(format!("Ошибка авторизации ИИ-провайдера (HTTP {code}): проверьте API-ключ в Настройках.")),
        429 => AppError::Network("Превышен лимит запросов к ИИ-провайдеру (HTTP 429): повторите попытку позже.".into()),
        500..=599 => AppError::Network(format!("Сервер ИИ-провайдера временно недоступен (HTTP {code}): повторите попытку позже.")),
        _ => AppError::Network(format!("ИИ-провайдер вернул HTTP {code}: {}", body.trim().chars().take(240).collect::<String>())),
    }
}

pub async fn test_ai_connection(cfg: &AiConfig) -> Result<String, AppError> {
    let base = cfg.base_url.trim().trim_end_matches('/');
    if base.is_empty() { return Err(AppError::Validation("Укажите базовый URL ИИ-провайдера".into())); }
    let mut req = build_ping_client()?.get(format!("{base}/models"));
    if !cfg.api_key.trim().is_empty() { req = req.bearer_auth(cfg.api_key.trim()); }
    let resp = req.send().await.map_err(|e| AppError::Network(format!("Не удалось подключиться к ИИ-провайдеру: {e}")))?;
    if !resp.status().is_success() {
        let status = resp.status();
        return Err(map_http_status_error(status, &resp.text().await.unwrap_or_default()));
    }
    Ok(format!("Подключение к {base} успешно проверено (HTTP {})", resp.status().as_u16()))
}

pub async fn stream_openai_with_emitter<F>(
    db: &Database, cfg: &AiConfig, thread_id: Option<&str>, prompt: &str, ctx: &ChatContext, mut emit: F,
) -> Result<AssistantTurn, AppError>
where
    F: FnMut(StreamEventPayload),
{
    let base = cfg.base_url.trim().trim_end_matches('/');
    if base.is_empty() || cfg.model.trim().is_empty() {
        return Err(AppError::Validation("Не настроены URL или модель ИИ-провайдера".into()));
    }
    let pending_tid = thread_id.filter(|s| !s.trim().is_empty()).map(str::to_string).unwrap_or_else(|| Uuid::new_v4().to_string());
    let history = match thread_id.filter(|s| !s.trim().is_empty()) {
        Some(existing) => load_thread_messages(db, existing)?,
        None => Vec::new(),
    };
    let (client, schemas) = (build_streaming_client()?, tool_schemas_with_web(ctx.allow_web_search));

    let mut messages = vec![json!({ "role": "system", "content": SYSTEM_PROMPT })];
    if let Some(ctx_note) = build_context_note(db, ctx) {
        messages.push(json!({ "role": "system", "content": ctx_note }));
    }
    for m in history.iter().rev().take(16).rev() {
        messages.push(json!({ "role": m.role, "content": m.content }));
    }
    messages.push(json!({ "role": "user", "content": prompt }));

    let (mut traces, mut linked_doc_id, mut rollback_version_id, mut final_text) = (Vec::new(), None, None, String::new());
    for round in 0..MAX_TOOL_ROUNDS {
        let mut req = client.post(format!("{base}/chat/completions")).json(&json!({
            "model": cfg.model.trim(), "messages": messages, "tools": schemas, "stream": true
        }));
        if !cfg.api_key.trim().is_empty() { req = req.bearer_auth(cfg.api_key.trim()); }
        let resp = req.send().await.map_err(|e| AppError::Network(format!("Сбой соединения с ИИ-провайдером: {e}")))?;
        if !resp.status().is_success() {
            let status = resp.status();
            return Err(map_http_status_error(status, &resp.text().await.unwrap_or_default()));
        }

        let (mut acc, mut stream) = (SseAccumulator::default(), resp.bytes_stream());
        while let Some(chunk) = stream.next().await {
            let bytes = chunk.map_err(|e| AppError::Network(format!("Обрыв SSE-потока ИИ: {e}")))?;
            acc.push_bytes(&bytes, &pending_tid, &mut emit);
        }
        acc.finish(&pending_tid, &mut emit);
        let (text, pending_tools) = acc.into_parts();
        if pending_tools.is_empty() {
            final_text = text;
            break;
        }

        let mut normalized_ids = Vec::with_capacity(pending_tools.len());
        let tc_json: Vec<Value> = pending_tools.iter().enumerate().map(|(i, tc)| {
            let cid = if tc.id.trim().is_empty() { format!("call_{round}_{i}") } else { tc.id.clone() };
            normalized_ids.push(cid.clone());
            let mut obj = json!({
                "id": cid, "type": "function",
                "function": { "name": tc.name, "arguments": if tc.arguments.trim().is_empty() { "{}" } else { tc.arguments.as_str() } }
            });
            if let Some(extra) = &tc.extra_content {
                obj["extra_content"] = extra.clone();
            }
            obj
        }).collect();
        let content_val = if text.trim().is_empty() { Value::Null } else { json!(text) };
        messages.push(json!({ "role": "assistant", "content": content_val, "tool_calls": tc_json }));

        for (tc, cid) in pending_tools.into_iter().zip(normalized_ids.into_iter()) {
            let args: Value = serde_json::from_str(&tc.arguments).unwrap_or_else(|_| json!({}));
            let res = if tc.name == "web_search" {
                let q = args.get("query").and_then(Value::as_str).unwrap_or("");
                let lim = args.get("limit").and_then(Value::as_u64).unwrap_or(5) as usize;
                run_web_search(q, lim).await
            } else {
                execute_tool(db, &tc.name, args.clone())
            };
            let (out, ok, summary) = match res {
                Ok(val) => {
                    if tc.name == "create_document" {
                        if let Some(id) = val["id"].as_str() { linked_doc_id = Some(id.to_string()); }
                        rollback_version_id = None;
                    } else if tc.name == "update_document" {
                        if let Some(id) = val["id"].as_str() { linked_doc_id = Some(id.to_string()); }
                        rollback_version_id = val["version_id"].as_str().map(str::to_string);
                    }
                    let msg = if tc.name == "web_search" {
                        format!("Поиск в интернете: {}", args.get("query").and_then(Value::as_str).unwrap_or(""))
                    } else {
                        format!("Инструмент {} выполнен", tc.name)
                    };
                    (val.to_string(), true, msg)
                }
                Err(err) => (json!({ "error": err.to_string() }).to_string(), false, err.to_string()),
            };
            let item = ToolTraceItem { name: tc.name.clone(), args, summary, ok };
            emit(StreamEventPayload::ToolCall { thread_id: pending_tid.clone(), tool: item.clone() });
            traces.push(item);
            messages.push(json!({ "role": "tool", "tool_call_id": cid, "content": out }));
        }
    }

    if final_text.trim().is_empty() && !traces.is_empty() {
        let lines: Vec<String> = traces.iter().map(|t| format!("• {}: {}", t.name, t.summary)).collect();
        final_text = format!("Выполнены шаги Агента:\n{}", lines.join("\n"));
    }
    let tid = ensure_thread(db, Some(&pending_tid), prompt, ctx.client_id.as_deref())?;
    let user_msg_id = save_chat_message(db, &tid, "user", prompt, &[], None)?;
    let assistant_msg_id = save_chat_message(db, &tid, "assistant", &final_text, &traces, linked_doc_id.as_deref())?;
    let turn = AssistantTurn {
        thread_id: tid, user_message_id: user_msg_id, assistant_message_id: assistant_msg_id,
        content: final_text, tool_calls: traces, linked_doc_id, rollback_version_id, doc_edit: None,
    };
    emit(StreamEventPayload::Done { turn: turn.clone() });
    Ok(turn)
}
