use serde_json::{json, Value};

use crate::core::ai::cancel::never_cancel_rx;
use crate::core::ai::history::ChatMessageRecord;
use crate::core::ai::orchestrator::run_agent_chat;
use crate::core::ai::providers::http::{
    map_provider_http_error, parse_retry_after_secs as provider_retry_after,
};
use crate::core::ai::providers::test_provider_connection;
pub use crate::core::ai::sse_parser::parse_non_stream_message;
use crate::core::ai::{AiConfig, AssistantTurn, ChatContext, StreamEventPayload};
use crate::core::AppError;
use crate::db::Database;

pub fn parse_retry_after_secs(header_val: Option<&str>, attempt: usize) -> u64 {
    provider_retry_after(header_val, attempt)
}

pub fn map_http_status_error_with_ctx(
    status: reqwest::StatusCode,
    body: &str,
    url: &str,
    model: &str,
) -> AppError {
    map_provider_http_error(status, body, url, model)
}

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
        if trimmed.is_empty() { return; }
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

pub async fn test_ai_connection(cfg: &AiConfig) -> Result<String, AppError> {
    test_provider_connection(cfg).await
}

/// Backward-compatible wrapper routing directly into the unified `AgentOrchestrator`.
pub async fn stream_openai_with_emitter<F>(
    db: &Database,
    cfg: &AiConfig,
    thread_id: Option<&str>,
    prompt: &str,
    ctx: &ChatContext,
    emit: F,
) -> Result<AssistantTurn, AppError>
where
    F: FnMut(StreamEventPayload),
{
    run_agent_chat(db, cfg, thread_id, prompt, ctx, never_cancel_rx(), emit).await
}
