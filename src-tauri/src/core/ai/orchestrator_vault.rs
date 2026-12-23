use serde_json::Value;

use crate::core::ai::cancel::{is_cancelled, never_cancel_rx, CancelRx};
use crate::core::ai::config::AiConfig;
use crate::core::ai::history::{
    create_vault_thread, load_thread_messages, save_chat_message_with_reasoning,
};
use crate::core::ai::orchestrator::history_to_canonical;
use crate::core::ai::providers::{complete_provider_once, stream_provider_round};
use crate::core::ai::types::{
    CanonicalMessage, CanonicalPart, CanonicalRole, ProviderRequest, ProviderStreamEvent, ToolSpec,
};
use crate::core::ai::{AssistantTurn, StreamEventPayload, ToolTraceItem};
use crate::core::vault::chat_tools::{execute_vault_tool, register_source_ref, vault_tool_schemas};
use crate::core::vault::citations::{resolve_short_citations, SourceRef};
use crate::core::vault::storage::{list_vault_contents, load_scoped_chunks};
use crate::core::AppError;
use crate::db::Database;

const DIRECT_CONTEXT_CHAR_LIMIT: usize = 25_000;

const VAULT_SYSTEM_PROMPT: &str = "Ты — строгий юридический аналитик модуля «ИИ-Архив» (Legal). Отвечай ИСКЛЮЧИТЕЛЬНО на основании предоставленных фрагментов документов архива. Не используй внешние знания и не домысливай факты. На каждое утверждение ставь ссылку строго в формате [[S1|Краткое имя файла, стр. N]] с номером источника S1, S2 из контекста. Если ответа нет в документах архива, прямо напиши: «В выбранных материалах архива сведений не найдено».";

/// Single-turn text completion across ANY configured provider (used by Vault Review Table, Timeline, Draft).
pub async fn complete_text(cfg: &AiConfig, system: &str, user: &str) -> Result<String, AppError> {
    let req = ProviderRequest {
        system: system.to_string(),
        messages: vec![CanonicalMessage::user_text(user)],
        temperature: Some(0.1),
        stream: false,
        ..ProviderRequest::default()
    };
    let res = complete_provider_once(cfg, &req, never_cancel_rx()).await?;
    Ok(res.joined_text())
}

/// Single-turn multimodal Vision completion across ANY configured provider (used by Vault OCR).
pub async fn complete_vision(
    cfg: &AiConfig,
    instruction: &str,
    mime: &str,
    image_base64: &str,
) -> Result<String, AppError> {
    let req = ProviderRequest {
        messages: vec![CanonicalMessage {
            role: CanonicalRole::User,
            parts: vec![
                CanonicalPart::Text { text: instruction.to_string() },
                CanonicalPart::ImageBase64 { mime: mime.to_string(), data: image_base64.to_string() },
            ],
        }],
        temperature: Some(0.0),
        stream: false,
        ..ProviderRequest::default()
    };
    let res = complete_provider_once(cfg, &req, never_cancel_rx()).await?;
    Ok(res.joined_text().trim().to_string())
}

fn vault_tool_specs() -> Vec<ToolSpec> {
    vault_tool_schemas()
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|v| {
            let f = v.get("function")?;
            Some(ToolSpec {
                name: f.get("name")?.as_str()?.to_string(),
                description: f.get("description").and_then(Value::as_str).unwrap_or("").to_string(),
                parameters: f.get("parameters").cloned()?,
            })
        })
        .collect()
}

/// Unified multi-provider Vault chat strictly isolated to the active archive's chunks.
#[allow(clippy::too_many_arguments)]
pub async fn run_vault_agent_chat<F>(
    db: &Database,
    cfg: &AiConfig,
    vault_id: &str,
    thread_id: Option<&str>,
    file_ids: &[String],
    prompt: &str,
    request_id: Option<String>,
    cancel_rx: CancelRx,
    mut emit: F,
) -> Result<AssistantTurn, AppError>
where
    F: FnMut(StreamEventPayload),
{
    let scoped_chunks = load_scoped_chunks(db, vault_id, file_ids)?;
    let total_chars: usize = scoped_chunks.iter().map(|(c, _)| c.content.chars().count()).sum();
    let use_tools = total_chars > DIRECT_CONTEXT_CHAR_LIMIT;

    let mut refs: Vec<SourceRef> = Vec::new();
    let mut ctx_note = String::new();
    if !use_tools {
        ctx_note.push_str("Материалы архива (используй номера S1, S2... для ссылок):\n");
        for (ch, fname) in &scoped_chunks {
            let sid = register_source_ref(&mut refs, &ch.file_id, &ch.id, fname, &ch.location_label);
            ctx_note.push_str(&format!("\n[{sid} | {fname}, {}]\n{}\n", ch.location_label, ch.content));
        }
    } else if let Ok(contents) = list_vault_contents(db, vault_id) {
        ctx_note.push_str("Файлы в области анализа (вызывай search_vault_chunks и read_vault_file_chunks):\n");
        for f in contents.files.into_iter().filter(|f| file_ids.is_empty() || file_ids.iter().any(|id| id == &f.id)) {
            ctx_note.push_str(&format!("- file_id={} | {} ({}, {} стр.)\n", f.id, f.filename, f.doc_category, f.page_count));
        }
    }

    let existing_tid = thread_id.filter(|s| !s.trim().is_empty()).map(str::to_string);
    let stream_tid = existing_tid.clone().unwrap_or_else(|| "pending".to_string());
    let history = match &existing_tid {
        Some(id) => load_thread_messages(db, id)?,
        None => Vec::new(),
    };
    let system = format!("{VAULT_SYSTEM_PROMPT}\n\n{ctx_note}");
    let tools = if use_tools { vault_tool_specs() } else { Vec::new() };
    let mut messages = history_to_canonical(&history, prompt);

    let mut trace: Vec<ToolTraceItem> = Vec::new();
    let mut reasoning_acc = String::new();
    let mut final_raw = String::new();

    for _round in 0..6 {
        if is_cancelled(&cancel_rx) {
            return Err(AppError::Cancelled("Генерация остановлена пользователем".into()));
        }
        let req = ProviderRequest { system: system.clone(), messages: messages.clone(), tools: tools.clone(), stream: true, ..ProviderRequest::default() };
        let mut emitted_text = false;
        let resp = stream_provider_round(cfg, &req, cancel_rx.clone(), |ev| match ev {
            ProviderStreamEvent::TextDelta(d) => {
                emitted_text = true;
                emit(StreamEventPayload::Delta { thread_id: stream_tid.clone(), request_id: request_id.clone(), delta: d });
            }
            ProviderStreamEvent::ThinkingDelta(d) => {
                reasoning_acc.push_str(&d);
                emit(StreamEventPayload::Reasoning { thread_id: stream_tid.clone(), request_id: request_id.clone(), delta: d });
            }
        }).await?;

        let calls = resp.tool_calls();
        if calls.is_empty() {
            final_raw = resp.joined_text();
            break;
        }
        if emitted_text {
            emit(StreamEventPayload::ResetDelta { thread_id: stream_tid.clone(), request_id: request_id.clone() });
        }
        messages.push(CanonicalMessage { role: CanonicalRole::Assistant, parts: resp.parts });
        let mut tool_parts = Vec::with_capacity(calls.len());
        for (call_id, name, args, _) in calls {
            if is_cancelled(&cancel_rx) {
                return Err(AppError::Cancelled("Генерация остановлена пользователем".into()));
            }
            let (out_json, summary, ok) = execute_vault_tool(db, vault_id, file_ids, &name, &args, &mut refs);
            let item = ToolTraceItem { name: name.clone(), args, summary, ok };
            emit(StreamEventPayload::ToolCall { thread_id: stream_tid.clone(), request_id: request_id.clone(), tool: item.clone() });
            trace.push(item);
            tool_parts.push(CanonicalPart::ToolResult { call_id, name, content: out_json, is_error: !ok });
        }
        messages.push(CanonicalMessage { role: CanonicalRole::Tool, parts: tool_parts });
    }

    if final_raw.trim().is_empty() && !trace.is_empty() && !is_cancelled(&cancel_rx) {
        messages.push(CanonicalMessage::user_text("Инструменты архива выполнены. Сформулируй итоговый ответ пользователю строго по найденным фрагментам со ссылками [[S1|Файл, стр. N]]."));
        let synth_req = ProviderRequest { system, messages, tools: Vec::new(), stream: true, ..ProviderRequest::default() };
        if let Ok(synth) = stream_provider_round(cfg, &synth_req, cancel_rx.clone(), |ev| match ev {
            ProviderStreamEvent::TextDelta(d) => emit(StreamEventPayload::Delta { thread_id: stream_tid.clone(), request_id: request_id.clone(), delta: d }),
            ProviderStreamEvent::ThinkingDelta(d) => {
                reasoning_acc.push_str(&d);
                emit(StreamEventPayload::Reasoning { thread_id: stream_tid.clone(), request_id: request_id.clone(), delta: d });
            }
        }).await {
            if !synth.joined_text().trim().is_empty() { final_raw = synth.joined_text(); }
        }
    }

    if is_cancelled(&cancel_rx) {
        return Err(AppError::Cancelled("Генерация остановлена пользователем".into()));
    }
    let tid = match existing_tid {
        Some(id) => id,
        None => create_vault_thread(db, vault_id, prompt, file_ids)?,
    };
    let resolved = resolve_short_citations(&final_raw, &refs);
    let reasoning_clean = reasoning_acc.trim().to_string();
    let user_msg_id = save_chat_message_with_reasoning(db, &tid, "user", prompt, "", &[], None)?;
    let asst_id = save_chat_message_with_reasoning(db, &tid, "assistant", &resolved, &reasoning_clean, &trace, None)?;
    let turn = AssistantTurn {
        thread_id: tid,
        user_message_id: user_msg_id,
        assistant_message_id: asst_id,
        content: resolved,
        reasoning: reasoning_clean,
        tool_calls: trace,
        linked_doc_id: None,
        rollback_version_id: None,
        doc_edit: None,
    };
    emit(StreamEventPayload::Done { request_id, turn: turn.clone() });
    Ok(turn)
}
