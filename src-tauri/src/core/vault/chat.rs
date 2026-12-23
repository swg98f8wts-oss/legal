use serde_json::json;

use crate::core::ai::cancel::{never_cancel_rx, CancelRx};
use crate::core::ai::history::{create_vault_thread, save_chat_message};
use crate::core::ai::orchestrator::run_vault_agent_chat;
use crate::core::ai::{AiConfig, AssistantTurn, StreamEventPayload, ToolTraceItem};
use crate::core::vault::chat_tools::register_source_ref;
use crate::core::vault::citations::resolve_short_citations;
use crate::core::vault::storage::search_vault_chunks;
use crate::core::AppError;
use crate::db::Database;

fn ensure_vault_thread(
    db: &Database,
    vault_id: &str,
    thread_id: Option<&str>,
    prompt: &str,
    file_ids: &[String],
) -> Result<String, AppError> {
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

/// Multi-provider Vault chat delegating to the unified `AgentOrchestrator`.
#[allow(clippy::too_many_arguments)]
pub async fn stream_vault_chat_cancellable<F>(
    db: &Database,
    cfg: &AiConfig,
    vault_id: &str,
    thread_id: Option<&str>,
    file_ids: &[String],
    prompt: &str,
    request_id: Option<String>,
    cancel_rx: CancelRx,
    emit: F,
) -> Result<AssistantTurn, AppError>
where
    F: FnMut(StreamEventPayload),
{
    run_vault_agent_chat(db, cfg, vault_id, thread_id, file_ids, prompt, request_id, cancel_rx, emit).await
}

pub async fn stream_vault_chat<F>(
    db: &Database,
    cfg: &AiConfig,
    vault_id: &str,
    thread_id: Option<&str>,
    file_ids: &[String],
    prompt: &str,
    emit: F,
) -> Result<AssistantTurn, AppError>
where
    F: FnMut(StreamEventPayload),
{
    run_vault_agent_chat(db, cfg, vault_id, thread_id, file_ids, prompt, None, never_cancel_rx(), emit).await
}
