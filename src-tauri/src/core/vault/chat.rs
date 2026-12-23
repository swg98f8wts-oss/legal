use serde_json::{json, Value};

use crate::core::ai::gemini_native::{
    build_gemini_contents, call_gemini_native_round, convert_openai_tools_to_gemini,
    extract_gemini_parts, is_google_gemini_endpoint, wrap_tool_response_object,
};
use crate::core::ai::history::{create_vault_thread, load_thread_messages, save_chat_message};
use crate::core::ai::openai_sse::{
    build_assistant_tool_msg, build_initial_messages, build_streaming_client, send_completion_round,
};
use crate::core::ai::{AiConfig, AssistantTurn, StreamEventPayload, ToolTraceItem};
use crate::core::vault::chat_tools::{execute_vault_tool, register_source_ref, vault_tool_schemas};
use crate::core::vault::citations::{resolve_short_citations, SourceRef};
use crate::core::vault::storage::{list_vault_contents, load_scoped_chunks, search_vault_chunks};
use crate::core::AppError;
use crate::db::Database;

const DIRECT_CONTEXT_CHAR_LIMIT: usize = 25_000;

const VAULT_SYSTEM_PROMPT: &str = "Ты — строгий юридический аналитик модуля «ИИ-Архив» (Legal). Отвечай ИСКЛЮЧИТЕЛЬНО на основании предоставленных фрагментов документов архива. Не используй внешние знания и не домысливай факты. На каждое утверждение ставь ссылку строго в формате [[S1|Краткое имя файла, стр. N]] с номером источника S1, S2 из контекста. Если ответа нет в документах архива, прямо напиши: «В выбранных материалах архива сведений не найдено».";

fn ensure_vault_thread(db: &Database, vault_id: &str, thread_id: Option<&str>, prompt: &str, file_ids: &[String]) -> Result<String, AppError> {
    if let Some(tid) = thread_id.filter(|s| !s.trim().is_empty()) {
        return Ok(tid.to_string());
    }
    create_vault_thread(db, vault_id, prompt, file_ids)
}

/// Offline `local_demo` Vault chat backed strictly by isolated `vault_chunks_fts`.
pub fn run_local_vault_chat(
    db: &Database,
    vault_id: &str,
    thread_id: Option<&str>,
    file_ids: &[String],
    prompt: &str,
) -> Result<AssistantTurn, AppError> {
    let tid = ensure_vault_thread(db, vault_id, thread_id, prompt, file_ids)?;
    let user_msg_id = save_chat_message(db, &tid, "user", prompt, &[], None)?;

    let hits = search_vault_chunks(db, vault_id, prompt, file_ids, 6)?;
    let mut refs = Vec::new();
    let trace = vec![ToolTraceItem {
        name: "search_vault_chunks".into(),
        args: json!({ "query": prompt }),
        summary: format!("Найдено фрагментов в архиве: {}", hits.len()),
        ok: true,
    }];

    let raw_reply = if hits.is_empty() {
        "В выбранных материалах архива сведений не найдено по вашему запросу. Попробуйте уточнить формулировку или проверить, распознаны ли сканы (OCR).".to_string()
    } else {
        let mut lines = vec!["## Найденные фрагменты в материалах архива".to_string()];
        for h in &hits {
            let sid = register_source_ref(&mut refs, &h.file_id, &h.chunk_id, &h.filename, &h.location_label);
            let excerpt: String = h.content.chars().take(280).collect();
            let suffix = if h.content.chars().count() > 280 { "..." } else { "" };
            lines.push(format!("- {excerpt}{suffix} [[{sid}|{}, {}]]", h.filename, h.location_label));
        }
        lines.push("\n*Режим локального поиска. Для глубокого анализа и синтеза подключите API-ключ в Настройках.*".to_string());
        lines.join("\n")
    };

    let final_text = resolve_short_citations(&raw_reply, &refs);
    let asst_id = save_chat_message(db, &tid, "assistant", &final_text, &trace, None)?;
    Ok(AssistantTurn {
        thread_id: tid,
        user_message_id: user_msg_id,
        assistant_message_id: asst_id,
        content: final_text,
        reasoning: String::new(),
        tool_calls: trace,
        linked_doc_id: None,
        rollback_version_id: None,
        doc_edit: None,
    })
}

/// Adaptive grounded Vault chat with OpenAI/Gemini streaming, short-ID citations, and strict 3-tool mode for large archives.
pub async fn stream_vault_chat<F>(
    db: &Database,
    cfg: &AiConfig,
    vault_id: &str,
    thread_id: Option<&str>,
    file_ids: &[String],
    prompt: &str,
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
    let client = build_streaming_client()?;
    let mut trace: Vec<ToolTraceItem> = Vec::new();
    let mut final_raw = String::new();

    if is_google_gemini_endpoint(&cfg.base_url) {
        let system_text = format!("{VAULT_SYSTEM_PROMPT}\n\n{ctx_note}");
        let mut contents = build_gemini_contents(&history, prompt);
        let gemini_tools = if use_tools {
            vault_tool_schemas().as_array().map(|a| convert_openai_tools_to_gemini(a))
        } else {
            None
        };
        for _round in 0..6 {
            let model_content = call_gemini_native_round(&client, cfg, &system_text, &contents, gemini_tools.as_ref()).await?;
            let (thoughts, text, calls) = extract_gemini_parts(&model_content);
            if !thoughts.is_empty() {
                emit(StreamEventPayload::Reasoning { thread_id: stream_tid.clone(), request_id: None, delta: thoughts });
            }
            if calls.is_empty() {
                if !text.is_empty() {
                    emit(StreamEventPayload::Delta { thread_id: stream_tid.clone(), request_id: None, delta: text.clone() });
                }
                final_raw = text;
                break;
            }
            contents.push(model_content);
            let mut fn_parts = Vec::with_capacity(calls.len());
            for call in calls {
                let (out_json, summary, ok) = execute_vault_tool(db, vault_id, file_ids, &call.name, &call.args, &mut refs);
                let item = ToolTraceItem { name: call.name.clone(), args: call.args, summary, ok };
                emit(StreamEventPayload::ToolCall { thread_id: stream_tid.clone(), request_id: None, tool: item.clone() });
                trace.push(item);
                let val: Value = serde_json::from_str(&out_json).unwrap_or_else(|_| json!({ "result": out_json }));
                fn_parts.push(json!({ "functionResponse": { "name": call.name, "response": wrap_tool_response_object(val) } }));
            }
            contents.push(json!({ "role": "user", "parts": fn_parts }));
        }
        if final_raw.trim().is_empty() && !trace.is_empty() {
            contents.push(json!({ "role": "user", "parts": [{ "text": "Инструменты архива выполнены. Сформулируй итоговый ответ пользователю строго по найденным фрагментам со ссылками [[S1|Файл, стр. N]]." }] }));
            if let Ok(synth) = call_gemini_native_round(&client, cfg, &system_text, &contents, None).await {
                let (_, text, _) = extract_gemini_parts(&synth);
                if !text.trim().is_empty() {
                    emit(StreamEventPayload::Delta { thread_id: stream_tid.clone(), request_id: None, delta: text.clone() });
                    final_raw = text;
                }
            }
        }
    } else {
        let mut messages = build_initial_messages(VAULT_SYSTEM_PROMPT, Some(&ctx_note), &history, prompt);
        let endpoint = format!("{}/chat/completions", cfg.base_url.trim_end_matches('/'));
        let tools_val = if use_tools { Some(vault_tool_schemas()) } else { None };
        for round in 0..6 {
            let (text, pending_tools) = send_completion_round(
                &client, &endpoint, &cfg.api_key, cfg.model.trim(), &messages, tools_val.as_ref(), &stream_tid, &mut emit,
            ).await?;
            if pending_tools.is_empty() {
                final_raw = text;
                break;
            }

            let (assistant_msg, normalized_ids) = build_assistant_tool_msg(&text, &pending_tools, round);
            messages.push(assistant_msg);

            for (tc, cid) in pending_tools.into_iter().zip(normalized_ids.into_iter()) {
                let parsed_args: Value = serde_json::from_str(&tc.arguments).unwrap_or_else(|_| json!({}));
                let (out_json, summary, ok) = execute_vault_tool(db, vault_id, file_ids, &tc.name, &parsed_args, &mut refs);
                let item = ToolTraceItem { name: tc.name.clone(), args: parsed_args, summary, ok };
                emit(StreamEventPayload::ToolCall { thread_id: stream_tid.clone(), request_id: None, tool: item.clone() });
                trace.push(item);
                messages.push(json!({ "role": "tool", "tool_call_id": cid, "name": tc.name, "content": out_json }));
            }
        }
        if final_raw.trim().is_empty() && !trace.is_empty() {
            messages.push(json!({ "role": "user", "content": "Инструменты архива выполнены. Сформулируй итоговый ответ пользователю строго по найденным фрагментам со ссылками [[S1|Файл, стр. N]]." }));
            if let Ok((text, _)) = send_completion_round(&client, &endpoint, &cfg.api_key, cfg.model.trim(), &messages, None, &stream_tid, &mut emit).await {
                if !text.trim().is_empty() {
                    final_raw = text;
                }
            }
        }
    }

    let tid = ensure_vault_thread(db, vault_id, existing_tid.as_deref(), prompt, file_ids)?;
    let resolved = resolve_short_citations(&final_raw, &refs);
    let user_msg_id = save_chat_message(db, &tid, "user", prompt, &[], None)?;
    let asst_id = save_chat_message(db, &tid, "assistant", &resolved, &trace, None)?;
    let turn = AssistantTurn {
        thread_id: tid,
        user_message_id: user_msg_id,
        assistant_message_id: asst_id,
        content: resolved,
        reasoning: String::new(),
        tool_calls: trace,
        linked_doc_id: None,
        rollback_version_id: None,
        doc_edit: None,
    };
    emit(StreamEventPayload::Done { request_id: None, turn: turn.clone() });
    Ok(turn)
}
