pub mod history;
pub mod local_agent;
pub mod local_review;
pub mod openai_sse;
pub mod sse_parser;

use serde::{Deserialize, Serialize};
use serde_json::Value;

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
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolTraceItem {
    pub name: String,
    pub args: Value,
    pub summary: String,
    pub ok: bool,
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
    ToolCall { thread_id: String, tool: ToolTraceItem },
    Done { turn: AssistantTurn },
}
