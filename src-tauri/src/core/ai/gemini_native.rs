use std::time::Duration;

use serde_json::{json, Map, Value};

use crate::core::ai::history::{ensure_thread, load_thread_messages, save_chat_message, ChatMessageRecord};
use crate::core::ai::openai_sse::{
    build_streaming_client, map_http_status_error_with_ctx, parse_retry_after_secs,
};
use crate::core::ai::sse_parser::split_think_tags;
use crate::core::ai::{
    build_context_note, AiConfig, AssistantTurn, ChatContext, StreamEventPayload, ToolTraceItem,
};
use crate::core::tools::{execute_tool, run_web_search, tool_schemas_with_web};
use crate::core::AppError;
use crate::db::Database;

const MAX_TOOL_ROUNDS: usize = 8;
const FINAL_SYNTHESIS_NUDGE: &str = "Все необходимые инструменты уже выполнены и их результаты приведены выше. \
Теперь дай пользователю полный, структурированный и подробный итоговый ответ на русском языке со ссылками на статьи кодексов РФ и найденные источники [Название](https://...). \
Не перечисляй свои шаги поиска и не вызывай инструменты.";
const SYSTEM_PROMPT: &str = "Ты — ИИ-агент российского юриста в приложении Legal. \
Опирайся на законодательство РФ и используй инструменты Tool Bus. \
Сделай 1–3 целевых вызова инструментов и сразу дай полный, структурированный итоговый ответ пользователю на русском языке (не ограничивайся описанием шагов поиска). \
При редактировании открытого документа вызывай update_document с его doc_id. \
Если используешь web_search, в конце каждого абзаца с фактами из интернета добавляй ссылку в формате Markdown [Название](https://...) для отображения кнопки-источника. \
Всегда указывай точные ссылки на статьи кодексов РФ (например, ст. 395 ГК РФ).";

/// Detects Google Gemini API base URLs (including `/v1beta/openai`) so we bypass the brittle
/// OpenAI translation shim and speak native Gemini `generateContent` with verbatim `thoughtSignature`.
pub fn is_google_gemini_endpoint(base_url: &str) -> bool {
    base_url.to_ascii_lowercase().contains("generativelanguage.googleapis.com")
}

fn convert_schema_node(node: &Value) -> Value {
    let Some(obj) = node.as_object() else {
        return node.clone();
    };
    let mut out = Map::new();
    for (k, v) in obj {
        match k.as_str() {
            "type" => {
                if let Some(t) = v.as_str() {
                    out.insert(k.clone(), json!(t.to_ascii_uppercase()));
                }
            }
            "properties" => {
                if let Some(props) = v.as_object() {
                    let mut mapped = Map::new();
                    for (pk, pv) in props {
                        mapped.insert(pk.clone(), convert_schema_node(pv));
                    }
                    out.insert(k.clone(), Value::Object(mapped));
                }
            }
            "items" => {
                out.insert(k.clone(), convert_schema_node(v));
            }
            "required" => {
                if v.as_array().is_some_and(|a| !a.is_empty()) {
                    out.insert(k.clone(), v.clone());
                }
            }
            "description" | "enum" => {
                out.insert(k.clone(), v.clone());
            }
            _ => {}
        }
    }
    Value::Object(out)
}

/// Converts OpenAI `tools` JSON definitions into native Gemini `functionDeclarations`.
pub fn convert_openai_tools_to_gemini(openai_tools: &[Value]) -> Value {
    let decls: Vec<Value> = openai_tools
        .iter()
        .filter_map(|t| t.get("function"))
        .map(|f| {
            let mut decl = Map::new();
            decl.insert("name".into(), f.get("name").cloned().unwrap_or_else(|| json!("")));
            if let Some(desc) = f.get("description") {
                decl.insert("description".into(), desc.clone());
            }
            if let Some(params) = f.get("parameters") {
                decl.insert("parameters".into(), convert_schema_node(params));
            }
            Value::Object(decl)
        })
        .collect();
    json!([{ "functionDeclarations": decls }])
}

pub fn build_gemini_contents(history: &[ChatMessageRecord], prompt: &str) -> Vec<Value> {
    let mut contents: Vec<Value> = Vec::new();
    let mut push = |role: &str, text: &str| {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return;
        }
        if let Some(last) = contents.last_mut() {
            if last.get("role").and_then(Value::as_str) == Some(role) {
                if let Some(parts) = last.get_mut("parts").and_then(Value::as_array_mut) {
                    parts.push(json!({ "text": trimmed }));
                    return;
                }
            }
        }
        contents.push(json!({ "role": role, "parts": [{ "text": trimmed }] }));
    };
    for m in history.iter().rev().take(16).rev() {
        let role = if m.role == "assistant" { "model" } else { "user" };
        push(role, &m.content);
    }
    push("user", prompt);
    contents
}

#[derive(Debug, Clone)]
pub struct GeminiCall {
    pub name: String,
    pub args: Value,
}

pub fn extract_gemini_parts(candidate_content: &Value) -> (String, String, Vec<GeminiCall>) {
    let mut thoughts = String::new();
    let mut text = String::new();
    let mut calls = Vec::new();
    if let Some(parts) = candidate_content.get("parts").and_then(Value::as_array) {
        for p in parts {
            let is_thought = p.get("thought").and_then(Value::as_bool).unwrap_or(false);
            if let Some(t) = p.get("text").and_then(Value::as_str) {
                if is_thought {
                    thoughts.push_str(t);
                } else {
                    text.push_str(t);
                }
            }
            if let Some(fc) = p.get("functionCall") {
                let name = fc.get("name").and_then(Value::as_str).unwrap_or("").to_string();
                let args = fc.get("args").cloned().unwrap_or_else(|| json!({}));
                if !name.is_empty() {
                    calls.push(GeminiCall { name, args });
                }
            }
        }
    }
    (thoughts, text, calls)
}

pub async fn call_gemini_native_round(
    client: &reqwest::Client,
    cfg: &AiConfig,
    system_text: &str,
    contents: &[Value],
    gemini_tools: Option<&Value>,
) -> Result<Value, AppError> {
    let clean_model = cfg.model.trim().strip_prefix("models/").unwrap_or(cfg.model.trim());
    let url = format!("https://generativelanguage.googleapis.com/v1beta/models/{clean_model}:generateContent");
    let mut body = json!({
        "systemInstruction": { "parts": [{ "text": system_text }] },
        "contents": contents
    });
    if let Some(tools) = gemini_tools {
        body["tools"] = tools.clone();
    }
    for attempt in 0..3usize {
        let resp = client
            .post(&url)
            .header("x-goog-api-key", cfg.api_key.trim())
            .json(&body)
            .send()
            .await
            .map_err(|e| AppError::Network(format!("Сбой соединения с Gemini API: {e}")))?;
        if resp.status().as_u16() == 429 {
            let retry_hdr = resp.headers().get("retry-after").and_then(|v| v.to_str().ok()).map(str::to_string);
            let err_body = resp.text().await.unwrap_or_default();
            let lower = err_body.to_ascii_lowercase();
            let permanent = lower.contains("limit: 0") || lower.contains("insufficient_quota") || lower.contains("billing");
            if attempt < 2 && !permanent {
                let wait = parse_retry_after_secs(retry_hdr.as_deref(), attempt);
                tokio::time::sleep(Duration::from_secs(wait)).await;
                continue;
            }
            return Err(map_http_status_error_with_ctx(reqwest::StatusCode::TOO_MANY_REQUESTS, &err_body, &url, clean_model));
        }
        if !resp.status().is_success() {
            let status = resp.status();
            return Err(map_http_status_error_with_ctx(status, &resp.text().await.unwrap_or_default(), &url, clean_model));
        }
        let parsed: Value = resp.json().await.map_err(|e| AppError::Network(format!("Некорректный JSON Gemini: {e}")))?;
        return parsed
            .pointer("/candidates/0/content")
            .cloned()
            .ok_or_else(|| AppError::Network("Gemini вернул пустой ответ без candidates[0].content".into()));
    }
    Err(AppError::Network("Превышен лимит повторных попыток к Gemini API (HTTP 429)".into()))
}

pub fn wrap_tool_response_object(val: Value) -> Value {
    match val {
        Value::Object(map) => Value::Object(map),
        other => json!({ "result": other }),
    }
}

/// Runs the full multi-turn Legal Agent loop natively against Google Gemini `generateContent`,
/// preserving `candidates[0].content` (and its `thoughtSignature` parts) verbatim across rounds.
pub async fn run_gemini_native_chat<F>(
    db: &Database,
    cfg: &AiConfig,
    thread_id: Option<&str>,
    prompt: &str,
    ctx: &ChatContext,
    mut emit: F,
) -> Result<AssistantTurn, AppError>
where
    F: FnMut(StreamEventPayload),
{
    let pending_tid = thread_id.filter(|s| !s.trim().is_empty()).map(str::to_string).unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let history = match thread_id.filter(|s| !s.trim().is_empty()) {
        Some(existing) => load_thread_messages(db, existing)?,
        None => Vec::new(),
    };
    let client = build_streaming_client()?;
    let gemini_tools = convert_openai_tools_to_gemini(&tool_schemas_with_web(ctx.use_web));
    let system_text = match build_context_note(db, ctx) {
        Some(note) => format!("{SYSTEM_PROMPT}\n\n{note}"),
        None => SYSTEM_PROMPT.to_string(),
    };
    let mut contents = build_gemini_contents(&history, prompt);

    let (mut traces, mut linked_doc_id, mut rollback_version_id, mut final_text) = (Vec::new(), None, None, String::new());
    for _round in 0..MAX_TOOL_ROUNDS {
        let model_content = call_gemini_native_round(&client, cfg, &system_text, &contents, Some(&gemini_tools)).await?;
        let (thoughts, raw_text, calls) = extract_gemini_parts(&model_content);
        let (inline_thought, text) = split_think_tags(&raw_text);
        let combined_thoughts = [thoughts.trim(), inline_thought.trim()].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join("\n");
        if !combined_thoughts.is_empty() {
            emit(StreamEventPayload::Reasoning { thread_id: pending_tid.clone(), request_id: ctx.request_id.clone(), delta: combined_thoughts });
        }
        if calls.is_empty() {
            if !text.is_empty() {
                emit(StreamEventPayload::Delta { thread_id: pending_tid.clone(), request_id: ctx.request_id.clone(), delta: text.clone() });
            }
            final_text = text;
            break;
        }
        // Append model content VERBATIM so Gemini thoughtSignature parts are 100% preserved!
        contents.push(model_content);

        let mut fn_response_parts = Vec::with_capacity(calls.len());
        for call in calls {
            let res = if call.name == "web_search" {
                let q = call.args.get("query").and_then(Value::as_str).unwrap_or("");
                let lim = call.args.get("limit").and_then(Value::as_u64).unwrap_or(5) as usize;
                run_web_search(q, lim).await
            } else {
                execute_tool(db, &call.name, call.args.clone())
            };
            let (resp_obj, ok, summary) = match res {
                Ok(val) => {
                    if call.name == "create_document" {
                        if let Some(id) = val["id"].as_str() { linked_doc_id = Some(id.to_string()); }
                        rollback_version_id = None;
                    } else if call.name == "update_document" {
                        if let Some(id) = val["id"].as_str() { linked_doc_id = Some(id.to_string()); }
                        rollback_version_id = val["version_id"].as_str().map(str::to_string);
                    }
                    let msg = if call.name == "web_search" {
                        format!("Поиск в интернете: {}", call.args.get("query").and_then(Value::as_str).unwrap_or(""))
                    } else {
                        format!("Инструмент {} выполнен", call.name)
                    };
                    (wrap_tool_response_object(val), true, msg)
                }
                Err(err) => (json!({ "error": err.to_string() }), false, err.to_string()),
            };
            let item = ToolTraceItem { name: call.name.clone(), args: call.args, summary, ok };
            emit(StreamEventPayload::ToolCall { thread_id: pending_tid.clone(), request_id: ctx.request_id.clone(), tool: item.clone() });
            traces.push(item);
            fn_response_parts.push(json!({ "functionResponse": { "name": call.name, "response": resp_obj } }));
        }
        contents.push(json!({ "role": "user", "parts": fn_response_parts }));
    }

    if final_text.trim().is_empty() {
        contents.push(json!({ "role": "user", "parts": [{ "text": FINAL_SYNTHESIS_NUDGE }] }));
        if let Ok(synth_content) = call_gemini_native_round(&client, cfg, &system_text, &contents, None).await {
            let (thoughts, raw_text, _) = extract_gemini_parts(&synth_content);
            let (inline_thought, clean) = split_think_tags(&raw_text);
            let combined_thoughts = [thoughts.trim(), inline_thought.trim()].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join("\n");
            if !combined_thoughts.is_empty() {
                emit(StreamEventPayload::Reasoning { thread_id: pending_tid.clone(), request_id: ctx.request_id.clone(), delta: combined_thoughts });
            }
            if !clean.is_empty() {
                emit(StreamEventPayload::Delta { thread_id: pending_tid.clone(), request_id: ctx.request_id.clone(), delta: clean.clone() });
                final_text = clean;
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
