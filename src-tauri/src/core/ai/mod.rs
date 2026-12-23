pub mod gemini_native;
pub mod history;
pub mod local_agent;
pub mod local_deep;
pub mod local_review;
pub mod openai_sse;
pub mod sse_parser;

use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::db::Database;

pub use history::{
    delete_chat_thread, ensure_thread, list_chat_threads, load_thread_messages, save_chat_message,
    ChatMessageRecord, ChatThreadRecord,
};
pub use local_agent::run_local_agent;
pub use openai_sse::{stream_openai_with_emitter, test_ai_connection};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ChatContext {
    pub client_id: Option<String>,
    #[serde(default)]
    pub attached_file_ids: Vec<String>,
    pub active_doc_id: Option<String>,
    #[serde(default)]
    pub deep_research: bool,
    #[serde(default)]
    pub document_text: Option<String>,
    #[serde(default)]
    pub selected_text: Option<String>,
    #[serde(default)]
    pub allow_web_search: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolTraceItem {
    pub name: String,
    pub args: Value,
    pub summary: String,
    pub ok: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocEditAction {
    pub mode: String,
    pub target: Option<String>,
    pub content: String,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssistantTurn {
    pub thread_id: String,
    pub user_message_id: String,
    pub assistant_message_id: String,
    pub content: String,
    pub tool_calls: Vec<ToolTraceItem>,
    pub linked_doc_id: Option<String>,
    pub rollback_version_id: Option<String>,
    #[serde(default)]
    pub doc_edit: Option<DocEditAction>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiConfig {
    pub mode: String,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
}

impl Default for AiConfig {
    fn default() -> Self {
        Self {
            mode: "local_demo".to_string(),
            base_url: "https://api.openai.com/v1".to_string(),
            api_key: String::new(),
            model: "gpt-4o-mini".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum StreamEventPayload {
    Delta { thread_id: String, delta: String },
    Reasoning { thread_id: String, delta: String },
    ToolCall { thread_id: String, tool: ToolTraceItem },
    Done { turn: AssistantTurn },
}

/// Builds a concise Russian context note from `ChatContext` (active client, doc, attached files) for OpenAI prompts.
pub fn build_context_note(db: &Database, ctx: &ChatContext) -> Option<String> {
    let mut parts = Vec::new();
    let _ = db.with_conn(|conn| {
        if let Some(cid) = ctx.client_id.as_deref().filter(|s| !s.trim().is_empty()) {
            if let Ok(Some((name, inn, ogrn, addr, matter))) = conn
                .query_row(
                    "SELECT name, inn, ogrn, address, matter_summary FROM clients WHERE id = ?1",
                    [cid],
                    |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?)),
                )
                .optional()
            {
                parts.push(format!("Активный доверитель (id={cid}): {name}, ИНН {inn}, ОГРН {ogrn}, адрес: {addr}. Фабула: {matter}"));
            }
        }
        if let Some(doc_id) = ctx.active_doc_id.as_deref().filter(|s| !s.trim().is_empty()) {
            if let Ok(Some((title, doc_type))) = conn
                .query_row("SELECT title, doc_type FROM documents WHERE id = ?1", [doc_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                .optional()
            {
                parts.push(format!("Активный открытый документ (doc_id={doc_id}, тип={doc_type}): «{title}»."));
            }
        }
        if let Some(sel) = ctx.selected_text.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let snip: String = sel.chars().take(1500).collect();
            parts.push(format!("Выделенный фрагмент документа:\n{snip}"));
        }
        if let Some(body) = ctx.document_text.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let snip: String = body.chars().take(4000).collect();
            parts.push(format!("Текущий текст открытого документа:\n{snip}"));
        }
        if ctx.deep_research {
            parts.push("Режим: Глубокое правовое исследование. Обязательно проверь релевантные статьи кодексов РФ, судебную практику Пленумов ВС РФ и сформируй структурированное правовое заключение.".to_string());
        }
        for fid in ctx.attached_file_ids.iter().take(4) {
            if let Ok(Some((fname, text))) = conn
                .query_row("SELECT filename, extracted_text FROM client_files WHERE id = ?1", [fid], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                .optional()
            {
                let snippet: String = text.chars().take(1500).collect();
                parts.push(format!("Прикреплённый файл «{fname}» (id={fid}):\n{snippet}"));
            }
        }
        Ok(())
    });
    if parts.is_empty() { None } else { Some(format!("Контекст рабочего пространства:\n{}", parts.join("\n\n"))) }
}
