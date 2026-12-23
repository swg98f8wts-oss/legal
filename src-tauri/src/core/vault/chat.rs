use std::time::Duration;

use futures_util::StreamExt;
use serde_json::{json, Value};

use crate::core::ai::history::{create_vault_thread, load_thread_messages, save_chat_message};
use crate::core::ai::sse_parser::SseAccumulator;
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
    let mut system_content = VAULT_SYSTEM_PROMPT.to_string();
    if !use_tools {
        system_content.push_str("\n\nМатериалы архива (используй номера S1, S2... для ссылок):\n");
        for (ch, fname) in &scoped_chunks {
            let sid = register_source_ref(&mut refs, &ch.file_id, &ch.id, fname, &ch.location_label);
            system_content.push_str(&format!("\n[{sid} | {fname}, {}]\n{}\n", ch.location_label, ch.content));
        }
    } else if let Ok(contents) = list_vault_contents(db, vault_id) {
        system_content.push_str("\n\nФайлы в области анализа (вызывай search_vault_chunks и read_vault_file_chunks):\n");
        for f in contents.files.into_iter().filter(|f| file_ids.is_empty() || file_ids.iter().any(|id| id == &f.id)) {
            system_content.push_str(&format!("- file_id={} | {} ({}, {} стр.)\n", f.id, f.filename, f.doc_category, f.page_count));
        }
    }

    let existing_tid = thread_id.filter(|s| !s.trim().is_empty()).map(str::to_string);
    let stream_tid = existing_tid.clone().unwrap_or_else(|| "pending".to_string());
    let history = match &existing_tid {
        Some(id) => load_thread_messages(db, id)?,
        None => Vec::new(),
    };
    let mut messages = vec![json!({ "role": "system", "content": system_content })];
    for m in history.into_iter().rev().take(12).collect::<Vec<_>>().into_iter().rev() {
        messages.push(json!({ "role": m.role, "content": m.content }));
    }
    messages.push(json!({ "role": "user", "content": prompt }));

    let endpoint = format!("{}/chat/completions", cfg.base_url.trim_end_matches('/'));
    let client = reqwest::Client::builder().timeout(Duration::from_secs(120)).build().map_err(|e| AppError::Network(e.to_string()))?;
    let mut trace: Vec<ToolTraceItem> = Vec::new();
    let mut final_raw = String::new();

    for _round in 0..6 {
        let mut body = json!({ "model": cfg.model, "messages": messages, "stream": true, "temperature": 0.1 });
        if use_tools {
            body["tools"] = vault_tool_schemas();
            body["tool_choice"] = json!("auto");
        }
        let resp = client.post(&endpoint).header("Authorization", format!("Bearer {}", cfg.api_key)).json(&body).send().await.map_err(|e| AppError::Network(e.to_string()))?;
        if !resp.status().is_success() {
            let status = resp.status();
            let err_txt = resp.text().await.unwrap_or_default();
            return Err(AppError::Network(format!("ИИ-провайдер вернул HTTP {status}: {err_txt}")));
        }

        let mut acc = SseAccumulator::default();
        let mut stream = resp.bytes_stream();
        while let Some(chunk_res) = stream.next().await {
            let bytes = chunk_res.map_err(|e| AppError::Network(e.to_string()))?;
            acc.push_bytes(&bytes, &stream_tid, &mut emit);
        }
        acc.finish(&stream_tid, &mut emit);

        if acc.tool_calls.is_empty() {
            final_raw = acc.content;
            break;
        }

        let assistant_tcs: Vec<Value> = acc.tool_calls.values().map(|tc| {
            let mut obj = json!({ "id": tc.id, "type": "function", "function": { "name": tc.name, "arguments": tc.arguments } });
            if let Some(extra) = &tc.extra_content { obj["extra_content"] = extra.clone(); }
            obj
        }).collect();
        messages.push(json!({ "role": "assistant", "content": if acc.content.is_empty() { Value::Null } else { json!(acc.content) }, "tool_calls": assistant_tcs }));

        for tc in acc.tool_calls.values() {
            let parsed_args: Value = serde_json::from_str(&tc.arguments).unwrap_or_else(|_| json!({}));
            let (out_json, summary, ok) = execute_vault_tool(db, vault_id, file_ids, &tc.name, &parsed_args, &mut refs);
            let item = ToolTraceItem { name: tc.name.clone(), args: parsed_args, summary, ok };
            emit(StreamEventPayload::ToolCall { thread_id: stream_tid.clone(), tool: item.clone() });
            trace.push(item);
            messages.push(json!({ "role": "tool", "tool_call_id": tc.id, "content": out_json }));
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
        tool_calls: trace,
        linked_doc_id: None,
        rollback_version_id: None,
        doc_edit: None,
    };
    emit(StreamEventPayload::Done { turn: turn.clone() });
    Ok(turn)
}
