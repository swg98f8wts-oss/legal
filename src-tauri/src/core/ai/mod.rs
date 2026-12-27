pub mod cancel;
pub mod config;
pub mod gemini_native;
pub mod history;
pub mod local_agent;
pub mod local_deep;
pub mod local_review;
pub mod openai_sse;
pub mod orchestrator;
pub mod orchestrator_vault;
pub mod prompt_modules;
pub mod prompts;
pub mod providers;
pub mod sse_parser;
pub mod types;

#[cfg(test)]
mod tests_config;
#[cfg(test)]
mod tests_gigachat;
#[cfg(test)]
mod tests_orchestrator;
#[cfg(test)]
mod tests_providers;

use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::db::Database;

pub use cancel::{CancelGuard, CancelRx, CancellationRegistry};
pub use config::{AiConfig, ProviderKind, SavedProviderProfile, WebSearchConfig, WebSearchProvider};
pub use history::{
    delete_chat_thread, ensure_thread, list_chat_threads, load_thread_messages, save_chat_message,
    save_chat_message_with_reasoning, ChatMessageRecord, ChatThreadRecord,
};
pub use local_agent::{run_local_agent, run_local_agent_async};
pub use openai_sse::{stream_openai_with_emitter, test_ai_connection};
pub use orchestrator::{complete_text, complete_vision, run_agent_chat, run_vault_agent_chat};
pub use types::{
    CanonicalMessage, CanonicalPart, CanonicalRole, ProviderRequest, ProviderResponse,
    ProviderStreamEvent, ToolSpec,
};

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
struct ChatContextWire {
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
    #[serde(default = "default_true")]
    pub use_codes: bool,
    #[serde(default = "default_true")]
    pub use_practice: bool,
    #[serde(default = "default_true")]
    pub use_files: bool,
    #[serde(default)]
    pub use_web: Option<bool>,
    #[serde(default)]
    pub allow_web_search: Option<bool>,
    #[serde(default)]
    pub request_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(from = "ChatContextWire")]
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
    #[serde(default = "default_true")]
    pub use_codes: bool,
    #[serde(default = "default_true")]
    pub use_practice: bool,
    #[serde(default = "default_true")]
    pub use_files: bool,
    #[serde(default)]
    pub use_web: bool,
    #[serde(default)]
    pub request_id: Option<String>,
}

impl From<ChatContextWire> for ChatContext {
    fn from(w: ChatContextWire) -> Self {
        Self {
            client_id: w.client_id,
            attached_file_ids: w.attached_file_ids,
            active_doc_id: w.active_doc_id,
            deep_research: w.deep_research,
            document_text: w.document_text,
            selected_text: w.selected_text,
            use_codes: w.use_codes,
            use_practice: w.use_practice,
            use_files: w.use_files,
            use_web: w.use_web.or(w.allow_web_search).unwrap_or(false),
            request_id: w.request_id,
        }
    }
}

impl Default for ChatContext {
    fn default() -> Self {
        Self {
            client_id: None,
            attached_file_ids: Vec::new(),
            active_doc_id: None,
            deep_research: false,
            document_text: None,
            selected_text: None,
            use_codes: true,
            use_practice: true,
            use_files: true,
            use_web: false,
            request_id: None,
        }
    }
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
    #[serde(default)]
    pub reasoning: String,
    pub tool_calls: Vec<ToolTraceItem>,
    pub linked_doc_id: Option<String>,
    pub rollback_version_id: Option<String>,
    #[serde(default)]
    pub doc_edit: Option<DocEditAction>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum StreamEventPayload {
    Delta {
        thread_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
        delta: String,
    },
    ResetDelta {
        thread_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
    },
    Reasoning {
        thread_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
        delta: String,
    },
    ToolCall {
        thread_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
        tool: ToolTraceItem,
    },
    Done {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
        turn: AssistantTurn,
    },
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
