use std::time::Duration;

use futures_util::StreamExt;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::core::ai::gemini_native::{is_google_gemini_endpoint, run_gemini_native_chat};
use crate::core::ai::history::{ensure_thread, load_thread_messages, save_chat_message, ChatMessageRecord};
pub use crate::core::ai::sse_parser::parse_non_stream_message;
use crate::core::ai::sse_parser::{PendingToolCall, SseAccumulator};
use crate::core::ai::{
    build_context_note, AiConfig, AssistantTurn, ChatContext, StreamEventPayload, ToolTraceItem,
};
use crate::core::tools::{execute_tool, run_web_search, tool_schemas_with_web};
use crate::core::AppError;
use crate::db::Database;

const AI_CONNECT_TIMEOUT_SECS: u64 = 12;
const AI_READ_TIMEOUT_SECS: u64 = 90;
const MAX_TOOL_ROUNDS: usize = 8;
const FINAL_SYNTHESIS_NUDGE: &str = "Все необходимые инструменты уже выполнены и их результаты приведены выше. \
Теперь дай пользователю полный, структурированный и подробный итоговый ответ на русском языке со ссылками на статьи кодексов РФ и найденные источники [Название](https://...). \
Не перечисляй свои шаги поиска и не вызывай инструменты.";
const SYSTEM_PROMPT: &str = "Ты — ИИ-агент российского юриста в приложении Legal. \
Опирайся на законодательство РФ и используй инструменты Tool Bus. \
Сделай 1–3 целевых вызова инструментов и сразу дай полный, структурированный итоговый ответ пользователю на русском языке (не оставляй ответ пустым и не ограничивайся описанием шагов поиска). \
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

fn extract_host(url: &str) -> String {
    let stripped = url.trim().trim_start_matches("https://").trim_start_matches("http://");
    stripped.split('/').next().unwrap_or("").to_string()
}

fn extract_provider_error_detail(body: &str) -> String {
    if let Ok(v) = serde_json::from_str::<Value>(body.trim()) {
        let msg = v.pointer("/error/message")
            .or_else(|| v.pointer("/0/error/message"))
            .or_else(|| v.pointer("/message"))
            .or_else(|| v.pointer("/detail"))
            .and_then(Value::as_str);
        if let Some(m) = msg.map(str::trim).filter(|s| !s.is_empty()) {
            return m.chars().take(260).collect();
        }
    }
    body.trim().chars().take(260).collect()
}

pub fn parse_retry_after_secs(header_val: Option<&str>, attempt: usize) -> u64 {
    if let Some(raw) = header_val.map(str::trim) {
        if let Ok(sec) = raw.parse::<u64>() {
            return sec.clamp(1, 10);
        }
    }
    if attempt == 0 { 2 } else { 5 }
}

fn is_permanent_zero_quota(body: &str) -> bool {
    let lower = body.to_ascii_lowercase();
    lower.contains("limit: 0") || lower.contains("insufficient_quota") || lower.contains("billing")
}

pub fn map_http_status_error_with_ctx(status: reqwest::StatusCode, body: &str, url: &str, model: &str) -> AppError {
    let code = status.as_u16();
    let host = extract_host(url);
    let ctx = if !host.is_empty() && !model.trim().is_empty() {
        format!(" [{host} / {}]", model.trim())
    } else if !host.is_empty() {
        format!(" [{host}]")
    } else {
        String::new()
    };
    let detail = extract_provider_error_detail(body);
    let suffix = if detail.is_empty() { String::new() } else { format!(" — {detail}") };
    match code {
        401 | 403 => AppError::Network(format!("Ошибка авторизации ИИ-провайдера (HTTP {code}){ctx}: проверьте API-ключ в Настройках{suffix}")),
        429 => AppError::Network(format!("Превышен лимит запросов к ИИ-провайдеру (HTTP 429){ctx}{suffix}")),
        500..=599 => AppError::Network(format!("Сервер ИИ-провайдера временно недоступен (HTTP {code}){ctx}{suffix}")),
        _ => AppError::Network(format!("ИИ-провайдер вернул HTTP {code}{ctx}: {}", body.trim().chars().take(420).collect::<String>())),
    }
}

pub fn map_http_status_error(status: reqwest::StatusCode, body: &str) -> AppError {
    map_http_status_error_with_ctx(status, body, "", "")
}

/// Builds a Gemini/OpenAI-strict message list: a single merged `system` prompt,
/// sanitized history with no empty or consecutive same-role messages, and the final user turn.
pub fn build_initial_messages(
    system_prompt: &str,
    ctx_note: Option<&str>,
    history: &[ChatMessageRecord],
    prompt: &str,
) -> Vec<Value> {
    let merged_system = match ctx_note.map(str::trim).filter(|s| !s.is_empty()) {
        Some(note) => format!("{system_prompt}\n\n{note}"),
        None => system_prompt.to_string(),
    };
    let mut messages = vec![json!({ "role": "system", "content": merged_system })];

    let mut push_turn = |role: &str, content: &str| {
        let trimmed = content.trim();
        if trimmed.is_empty() {
            return;
        }
        if let Some(last) = messages.last_mut() {
            if last.get("role").and_then(Value::as_str) == Some(role) && role != "system" {
                let prev = last.get("content").and_then(Value::as_str).unwrap_or("");
                last["content"] = json!(format!("{prev}\n\n{trimmed}"));
                return;
            }
        }
        messages.push(json!({ "role": role, "content": trimmed }));
    };

    for m in history.iter().rev().take(16).rev() {
        let role = if m.role == "assistant" { "assistant" } else { "user" };
        push_turn(role, &m.content);
    }
    push_turn("user", prompt);
    messages
}

fn normalize_tool_args(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return "{}".to_string();
    }
    match serde_json::from_str::<Value>(trimmed) {
        Ok(Value::Object(map)) => Value::Object(map).to_string(),
        _ => "{}".to_string(),
    }
}

pub fn build_assistant_tool_msg(text: &str, pending_tools: &[PendingToolCall], round: usize) -> (Value, Vec<String>) {
    let mut normalized_ids = Vec::with_capacity(pending_tools.len());
    let tc_json: Vec<Value> = pending_tools.iter().enumerate().map(|(i, tc)| {
        let cid = if tc.id.trim().is_empty() { format!("call_{round}_{i}") } else { tc.id.clone() };
        normalized_ids.push(cid.clone());
        let mut obj = json!({
            "id": cid, "type": "function",
            "function": { "name": tc.name, "arguments": normalize_tool_args(&tc.arguments) }
        });
        if let Some(extra) = &tc.extra_content {
            obj["extra_content"] = extra.clone();
        }
        obj
    }).collect();

    let mut msg = serde_json::Map::new();
    msg.insert("role".into(), json!("assistant"));
    if !text.trim().is_empty() {
        msg.insert("content".into(), json!(text));
    }
    msg.insert("tool_calls".into(), Value::Array(tc_json));
    (Value::Object(msg), normalized_ids)
}

/// Sends one chat completions round with SSE streaming; automatically retries once with `stream: false`
/// if the provider returns HTTP 400 (working around Gemini streaming tool-translation quirks).
pub async fn send_completion_round<F>(
    client: &reqwest::Client,
    endpoint: &str,
    api_key: &str,
    model: &str,
    messages: &[Value],
    tools: Option<&Value>,
    thread_id: &str,
    emit: &mut F,
) -> Result<(String, Vec<PendingToolCall>), AppError>
where
    F: FnMut(StreamEventPayload),
{
    let build_body = |stream: bool| {
        let mut b = json!({ "model": model, "messages": messages, "stream": stream });
        if let Some(t) = tools {
            b["tools"] = t.clone();
        }
        b
    };

    let mut last_429_body: Option<String> = None;
    for attempt in 0..3usize {
        let mut req = client.post(endpoint).json(&build_body(true));
        if !api_key.trim().is_empty() { req = req.bearer_auth(api_key.trim()); }
        let resp = match req.send().await {
            Ok(r) => r,
            Err(e) => {
                if let Some(prev) = last_429_body {
                    return Err(map_http_status_error_with_ctx(reqwest::StatusCode::TOO_MANY_REQUESTS, &prev, endpoint, model));
                }
                return Err(AppError::Network(format!("Сбой соединения с ИИ-провайдером: {e}")));
            }
        };

        if resp.status().as_u16() == 429 {
            let retry_hdr = resp.headers().get("retry-after").and_then(|v| v.to_str().ok()).map(str::to_string);
            let body = resp.text().await.unwrap_or_default();
            if attempt < 2 && !is_permanent_zero_quota(&body) {
                last_429_body = Some(body);
                let wait = parse_retry_after_secs(retry_hdr.as_deref(), attempt);
                emit(StreamEventPayload::Reasoning {
                    thread_id: thread_id.to_string(),
                    request_id: None,
                    delta: format!("Лимит частоты провайдера (HTTP 429), повтор через {wait} сек...\n"),
                });
                tokio::time::sleep(Duration::from_secs(wait)).await;
                continue;
            }
            return Err(map_http_status_error_with_ctx(reqwest::StatusCode::TOO_MANY_REQUESTS, &body, endpoint, model));
        }

        if resp.status().as_u16() == 400 {
            let first_err = resp.text().await.unwrap_or_default();
            let mut fallback = client.post(endpoint).json(&build_body(false));
            if !api_key.trim().is_empty() { fallback = fallback.bearer_auth(api_key.trim()); }
            let fb_resp = fallback.send().await.map_err(|e| AppError::Network(format!("Сбой соединения с ИИ-провайдером: {e}")))?;
            if !fb_resp.status().is_success() {
                let status = fb_resp.status();
                let fb_body = fb_resp.text().await.unwrap_or(first_err);
                return Err(map_http_status_error_with_ctx(status, &fb_body, endpoint, model));
            }
            let parsed: Value = fb_resp.json().await.map_err(|e| AppError::Network(format!("Некорректный JSON ответа ИИ: {e}")))?;
            return Ok(parse_non_stream_message(&parsed, thread_id, emit));
        }

        if !resp.status().is_success() {
            let status = resp.status();
            return Err(map_http_status_error_with_ctx(status, &resp.text().await.unwrap_or_default(), endpoint, model));
        }

        let (mut acc, mut stream) = (SseAccumulator::default(), resp.bytes_stream());
        while let Some(chunk) = stream.next().await {
            let bytes = chunk.map_err(|e| AppError::Network(format!("Обрыв SSE-потока ИИ: {e}")))?;
            acc.push_bytes(&bytes, thread_id, emit);
        }
        acc.finish(thread_id, emit);
        return Ok(acc.into_parts());
    }
    Err(AppError::Network("Превышен лимит повторных попыток к ИИ-провайдеру (HTTP 429)".into()))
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
    if is_google_gemini_endpoint(base) {
        return run_gemini_native_chat(db, cfg, thread_id, prompt, ctx, emit).await;
    }
    let endpoint = format!("{base}/chat/completions");
    let pending_tid = thread_id.filter(|s| !s.trim().is_empty()).map(str::to_string).unwrap_or_else(|| Uuid::new_v4().to_string());
    let history = match thread_id.filter(|s| !s.trim().is_empty()) {
        Some(existing) => load_thread_messages(db, existing)?,
        None => Vec::new(),
    };
    let client = build_streaming_client()?;
    let schemas_val = Value::Array(tool_schemas_with_web(ctx.use_web));
    let ctx_note = build_context_note(db, ctx);
    let mut messages = build_initial_messages(SYSTEM_PROMPT, ctx_note.as_deref(), &history, prompt);

    let (mut traces, mut linked_doc_id, mut rollback_version_id, mut final_text) = (Vec::new(), None, None, String::new());
    for round in 0..MAX_TOOL_ROUNDS {
        let (text, pending_tools) = send_completion_round(
            &client, &endpoint, &cfg.api_key, cfg.model.trim(), &messages, Some(&schemas_val), &pending_tid, &mut emit,
        ).await?;
        if pending_tools.is_empty() {
            final_text = text;
            break;
        }

        let (assistant_msg, normalized_ids) = build_assistant_tool_msg(&text, &pending_tools, round);
        messages.push(assistant_msg);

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
            emit(StreamEventPayload::ToolCall { thread_id: pending_tid.clone(), request_id: ctx.request_id.clone(), tool: item.clone() });
            traces.push(item);
            messages.push(json!({ "role": "tool", "tool_call_id": cid, "name": tc.name, "content": out }));
        }
    }

    if final_text.trim().is_empty() {
        messages.push(json!({ "role": "user", "content": FINAL_SYNTHESIS_NUDGE }));
        if let Ok((synth_text, _)) = send_completion_round(
            &client, &endpoint, &cfg.api_key, cfg.model.trim(), &messages, None, &pending_tid, &mut emit,
        ).await {
            if !synth_text.trim().is_empty() {
                final_text = synth_text;
            }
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
        content: final_text, reasoning: String::new(), tool_calls: traces, linked_doc_id, rollback_version_id, doc_edit: None,
    };
    emit(StreamEventPayload::Done { request_id: ctx.request_id.clone(), turn: turn.clone() });
    Ok(turn)
}
