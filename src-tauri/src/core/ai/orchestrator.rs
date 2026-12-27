use serde_json::{json, Value};
use uuid::Uuid;

use crate::core::ai::cancel::{is_cancelled, CancelRx};
use crate::core::ai::config::{AiConfig, ProviderKind};
use crate::core::ai::history::{
    ensure_thread, load_thread_messages, save_chat_message_with_reasoning, ChatMessageRecord,
};
use crate::core::ai::prompt_modules::{detect_task_kind, TaskKind};
use crate::core::ai::prompts::{
    build_context_note_for_task, build_main_system_prompt_for_task, FINAL_SYNTHESIS_NUDGE,
};
use crate::core::ai::providers::stream_provider_round;
use crate::core::ai::types::{
    CanonicalMessage, CanonicalPart, CanonicalRole, ProviderRequest, ProviderStreamEvent,
};
use crate::core::ai::{AssistantTurn, ChatContext, StreamEventPayload, ToolTraceItem};
use crate::core::tools::{execute_tool_with_policy, tool_specs_for_turn, ToolPolicy};
use crate::core::AppError;
use crate::db::Database;

pub use crate::core::ai::orchestrator_vault::{
    complete_text, complete_vision, run_vault_agent_chat,
};

const NORMAL_MAX_TOOL_ROUNDS: usize = 6;
const DEEP_RESEARCH_MAX_TOOL_ROUNDS: usize = 12;
const NORMAL_TOOL_OUTPUT_CHAR_LIMIT: usize = 4_500;
const DEEP_TOOL_OUTPUT_CHAR_LIMIT: usize = 6_500;

fn truncate_chars(text: &str, max_chars: usize, suffix: &str) -> String {
    if text.chars().count() <= max_chars {
        return text.to_string();
    }
    let head: String = text.chars().take(max_chars).collect();
    format!("{head}{suffix}")
}

pub(crate) fn history_to_canonical_budgeted(
    history: &[ChatMessageRecord],
    prompt: &str,
    max_msgs: usize,
    max_total_chars: usize,
    older_msg_cap: usize,
) -> Vec<CanonicalMessage> {
    let slice_start = history.len().saturating_sub(max_msgs);
    let recent = &history[slice_start..];
    let mut selected: Vec<(CanonicalRole, String)> = Vec::new();
    let mut used_chars = 0usize;

    for (idx_from_end, m) in recent.iter().rev().enumerate() {
        let trimmed = m.content.trim();
        if trimmed.is_empty() {
            continue;
        }
        let role = if m.role == "assistant" { CanonicalRole::Assistant } else { CanonicalRole::User };
        let content = if idx_from_end >= 2 {
            truncate_chars(trimmed, older_msg_cap, "… [сокращено]")
        } else {
            truncate_chars(trimmed, 4_500, "… [сокращено]")
        };
        let len = content.chars().count();
        if used_chars + len > max_total_chars && !selected.is_empty() {
            break;
        }
        used_chars += len;
        selected.push((role, content));
    }
    selected.reverse();

    let mut msgs: Vec<CanonicalMessage> = Vec::new();
    let mut push_turn = |role: CanonicalRole, text: &str| {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return;
        }
        if let Some(last) = msgs.last_mut() {
            if last.role == role {
                if let Some(CanonicalPart::Text { text: prev }) = last.parts.last_mut() {
                    prev.push_str("\n\n");
                    prev.push_str(trimmed);
                    return;
                }
            }
        }
        msgs.push(CanonicalMessage {
            role,
            parts: vec![CanonicalPart::Text { text: trimmed.to_string() }],
        });
    };

    for (role, text) in &selected {
        push_turn(*role, text);
    }
    push_turn(CanonicalRole::User, prompt);
    msgs
}

pub(crate) fn history_to_canonical(history: &[ChatMessageRecord], prompt: &str) -> Vec<CanonicalMessage> {
    history_to_canonical_budgeted(history, prompt, 10, 12_000, 1_800)
}

fn summarize_tool_ok(name: &str, args: &Value, val: &Value) -> String {
    match name {
        "web_search" => format!(
            "Поиск в интернете: {} (найдено: {})",
            args.get("query").and_then(Value::as_str).unwrap_or(""),
            val["items"].as_array().map(Vec::len).unwrap_or(0)
        ),
        "fetch_webpage" => format!(
            "Прочитана страница: {}",
            val["title"].as_str().filter(|s| !s.is_empty()).unwrap_or_else(|| args.get("url").and_then(Value::as_str).unwrap_or(""))
        ),
        "search_pravo_live" => format!(
            "Официальное опубликование: найдено {}",
            val["items"].as_array().map(Vec::len).unwrap_or(0)
        ),
        "search_vaults" => format!(
            "Поиск по ИИ-Архивам: найдено {}",
            val["items"].as_array().map(Vec::len).unwrap_or(0)
        ),
        "check_citations" => format!(
            "Проверено ссылок: {}",
            val["items"].as_array().map(Vec::len).unwrap_or(0)
        ),
        _ => format!("Инструмент {name} выполнен"),
    }
}

/// Unified multi-provider Agent Orchestrator for Main Chat and Document Editor AI panel.
pub async fn run_agent_chat<F>(
    db: &Database,
    cfg: &AiConfig,
    thread_id: Option<&str>,
    prompt: &str,
    ctx: &ChatContext,
    cancel_rx: CancelRx,
    mut emit: F,
) -> Result<AssistantTurn, AppError>
where
    F: FnMut(StreamEventPayload),
{
    let policy = ToolPolicy::from_context(ctx);
    let pending_tid = thread_id
        .filter(|s| !s.trim().is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let req_id = ctx.request_id.clone();
    let history = match thread_id.filter(|s| !s.trim().is_empty()) {
        Some(existing) => load_thread_messages(db, existing)?,
        None => Vec::new(),
    };

    let task = detect_task_kind(prompt, ctx);
    let base_sys = build_main_system_prompt_for_task(&policy, task, ctx.deep_research, policy.has_active_doc);
    let system = match build_context_note_for_task(db, ctx, &policy, task) {
        Some(note) => format!("{base_sys}\n\n{note}"),
        None => base_sys,
    };
    let tools = tool_specs_for_turn(&policy, task, prompt, ctx);
    let mut messages = if task == TaskKind::SmallTalk {
        history_to_canonical_budgeted(&history, prompt, 4, 2_000, 600)
    } else if ctx.deep_research {
        history_to_canonical_budgeted(&history, prompt, 12, 16_000, 2_200)
    } else {
        history_to_canonical(&history, prompt)
    };
    let max_rounds = if ctx.deep_research { DEEP_RESEARCH_MAX_TOOL_ROUNDS } else { NORMAL_MAX_TOOL_ROUNDS };
    let tool_out_cap = if ctx.deep_research { DEEP_TOOL_OUTPUT_CHAR_LIMIT } else { NORMAL_TOOL_OUTPUT_CHAR_LIMIT };
    let is_gigachat = cfg.resolve_provider() == ProviderKind::GigaChat
        || cfg.model.to_ascii_lowercase().contains("gigachat");
    let temperature = Some(0.2_f32);
    let repetition_penalty = if is_gigachat { Some(1.0_f32) } else { None };

    let mut traces: Vec<ToolTraceItem> = Vec::new();
    let mut reasoning_acc = String::new();
    let mut linked_doc_id: Option<String> = None;
    let mut rollback_version_id: Option<String> = None;
    let mut final_text = String::new();

    for _round in 0..max_rounds {
        if is_cancelled(&cancel_rx) {
            return Err(AppError::Cancelled("Генерация остановлена пользователем".into()));
        }
        let req = ProviderRequest {
            system: system.clone(),
            messages: messages.clone(),
            tools: tools.clone(),
            temperature,
            repetition_penalty,
            stream: true,
            enable_thinking: ctx.deep_research,
            ..ProviderRequest::default()
        };
        let mut emitted_text_in_round = false;
        let resp = stream_provider_round(cfg, &req, cancel_rx.clone(), |ev| match ev {
            ProviderStreamEvent::TextDelta(d) => {
                emitted_text_in_round = true;
                emit(StreamEventPayload::Delta { thread_id: pending_tid.clone(), request_id: req_id.clone(), delta: d });
            }
            ProviderStreamEvent::ThinkingDelta(d) => {
                reasoning_acc.push_str(&d);
                emit(StreamEventPayload::Reasoning { thread_id: pending_tid.clone(), request_id: req_id.clone(), delta: d });
            }
        }).await?;

        let calls = resp.tool_calls();
        if calls.is_empty() {
            final_text = resp.joined_text();
            break;
        }

        // Prevent round-1 preamble text from gluing onto final answer in UI
        if emitted_text_in_round {
            let preamble = resp.joined_text();
            if !preamble.trim().is_empty() {
                if !reasoning_acc.is_empty() && !reasoning_acc.ends_with('\n') { reasoning_acc.push('\n'); }
                reasoning_acc.push_str(preamble.trim());
                reasoning_acc.push('\n');
                emit(StreamEventPayload::Reasoning { thread_id: pending_tid.clone(), request_id: req_id.clone(), delta: format!("{}\n", preamble.trim()) });
            }
            emit(StreamEventPayload::ResetDelta { thread_id: pending_tid.clone(), request_id: req_id.clone() });
        }

        messages.push(CanonicalMessage { role: CanonicalRole::Assistant, parts: resp.parts });
        let mut tool_result_parts = Vec::with_capacity(calls.len());

        for (call_id, name, args, _) in calls {
            if is_cancelled(&cancel_rx) {
                return Err(AppError::Cancelled("Генерация остановлена пользователем".into()));
            }
            let res = execute_tool_with_policy(db, &policy, ctx, &cfg.web_search, &name, args.clone()).await;
            let (out, ok, summary) = match res {
                Ok(val) => {
                    if name == "create_document" {
                        if let Some(id) = val["id"].as_str() { linked_doc_id = Some(id.to_string()); }
                        rollback_version_id = None;
                    } else if name == "update_document" {
                        if let Some(id) = val["id"].as_str() { linked_doc_id = Some(id.to_string()); }
                        rollback_version_id = val["version_id"].as_str().map(str::to_string);
                    }
                    let sum = summarize_tool_ok(&name, &args, &val);
                    (val.to_string(), true, sum)
                }
                Err(err) => (json!({ "error": err.to_string() }).to_string(), false, err.to_string()),
            };
            let item = ToolTraceItem { name: name.clone(), args, summary, ok };
            emit(StreamEventPayload::ToolCall { thread_id: pending_tid.clone(), request_id: req_id.clone(), tool: item.clone() });
            traces.push(item);
            let bounded_out = truncate_chars(&out, tool_out_cap, "… [сокращено для экономии контекста]");
            tool_result_parts.push(CanonicalPart::ToolResult { call_id, name, content: bounded_out, is_error: !ok });
        }
        messages.push(CanonicalMessage { role: CanonicalRole::Tool, parts: tool_result_parts });
    }

    if final_text.trim().is_empty() && !is_cancelled(&cancel_rx) {
        messages.push(CanonicalMessage::user_text(FINAL_SYNTHESIS_NUDGE));
        let synth_req = ProviderRequest {
            system,
            messages,
            tools: Vec::new(),
            temperature,
            repetition_penalty,
            stream: true,
            ..ProviderRequest::default()
        };
        if let Ok(synth) = stream_provider_round(cfg, &synth_req, cancel_rx.clone(), |ev| match ev {
            ProviderStreamEvent::TextDelta(d) => emit(StreamEventPayload::Delta { thread_id: pending_tid.clone(), request_id: req_id.clone(), delta: d }),
            ProviderStreamEvent::ThinkingDelta(d) => {
                reasoning_acc.push_str(&d);
                emit(StreamEventPayload::Reasoning { thread_id: pending_tid.clone(), request_id: req_id.clone(), delta: d });
            }
        }).await {
            if !synth.joined_text().trim().is_empty() {
                final_text = synth.joined_text();
            }
        }
    }

    if is_cancelled(&cancel_rx) {
        return Err(AppError::Cancelled("Генерация остановлена пользователем".into()));
    }
    if final_text.trim().is_empty() && !traces.is_empty() {
        let lines: Vec<String> = traces.iter().map(|t| format!("• {}: {}", t.name, t.summary)).collect();
        final_text = format!("Выполнены шаги Агента:\n{}", lines.join("\n"));
    }

    let tid = ensure_thread(db, Some(&pending_tid), prompt, ctx.client_id.as_deref())?;
    let user_msg_id = save_chat_message_with_reasoning(db, &tid, "user", prompt, "", &[], None)?;
    let reasoning_clean = reasoning_acc.trim().to_string();
    let assistant_msg_id = save_chat_message_with_reasoning(db, &tid, "assistant", &final_text, &reasoning_clean, &traces, linked_doc_id.as_deref())?;
    let turn = AssistantTurn {
        thread_id: tid,
        user_message_id: user_msg_id,
        assistant_message_id: assistant_msg_id,
        content: final_text,
        reasoning: reasoning_clean,
        tool_calls: traces,
        linked_doc_id,
        rollback_version_id,
        doc_edit: None,
    };
    emit(StreamEventPayload::Done { request_id: req_id, turn: turn.clone() });
    Ok(turn)
}
