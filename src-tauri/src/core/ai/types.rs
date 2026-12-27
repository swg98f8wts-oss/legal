use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CanonicalRole {
    User,
    Assistant,
    Tool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum CanonicalPart {
    Text {
        text: String,
    },
    Thinking {
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        signature: Option<String>,
    },
    ImageBase64 {
        mime: String,
        data: String,
    },
    ToolCall {
        id: String,
        name: String,
        arguments: Value,
        /// Opaque provider metadata (e.g., Gemini `thoughtSignature`, OpenAI `extra_content`, GigaChat mode flag).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        provider_meta: Option<Value>,
    },
    ToolResult {
        call_id: String,
        name: String,
        content: String,
        #[serde(default)]
        is_error: bool,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CanonicalMessage {
    pub role: CanonicalRole,
    pub parts: Vec<CanonicalPart>,
}

impl CanonicalMessage {
    pub fn user_text(text: impl Into<String>) -> Self {
        Self {
            role: CanonicalRole::User,
            parts: vec![CanonicalPart::Text { text: text.into() }],
        }
    }

    pub fn assistant_text(text: impl Into<String>) -> Self {
        Self {
            role: CanonicalRole::Assistant,
            parts: vec![CanonicalPart::Text { text: text.into() }],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolSpec {
    pub name: String,
    pub description: String,
    pub parameters: Value,
}

#[derive(Debug, Clone, Default)]
pub struct ProviderRequest {
    pub system: String,
    pub messages: Vec<CanonicalMessage>,
    pub tools: Vec<ToolSpec>,
    pub temperature: Option<f32>,
    /// GigaChat / Cloud.ru penalty (1.0 preserves legal terms without forced synonyms).
    pub repetition_penalty: Option<f32>,
    pub max_tokens: Option<u32>,
    pub stream: bool,
    /// Signals providers like Anthropic to activate Extended Thinking when supported.
    pub enable_thinking: bool,
}

#[derive(Debug, Clone, Default)]
pub struct ProviderResponse {
    pub parts: Vec<CanonicalPart>,
    pub finish_reason: Option<String>,
}

impl ProviderResponse {
    pub fn joined_text(&self) -> String {
        let mut out = String::new();
        for p in &self.parts {
            if let CanonicalPart::Text { text } = p {
                out.push_str(text);
            }
        }
        out
    }

    pub fn joined_thinking(&self) -> String {
        let mut pieces = Vec::new();
        for p in &self.parts {
            if let CanonicalPart::Thinking { text, .. } = p {
                let t = text.trim();
                if !t.is_empty() {
                    pieces.push(t);
                }
            }
        }
        pieces.join("\n")
    }

    pub fn tool_calls(&self) -> Vec<(String, String, Value, Option<Value>)> {
        self.parts
            .iter()
            .filter_map(|p| match p {
                CanonicalPart::ToolCall { id, name, arguments, provider_meta } => {
                    Some((id.clone(), name.clone(), arguments.clone(), provider_meta.clone()))
                }
                _ => None,
            })
            .collect()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProviderStreamEvent {
    TextDelta(String),
    ThinkingDelta(String),
}
