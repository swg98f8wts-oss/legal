use serde_json::{json, Value};

use crate::core::ai::providers::gemini_wire::convert_tools_to_gemini;
use crate::core::ai::types::ToolSpec;

pub fn is_google_gemini_endpoint(base_url: &str) -> bool {
    base_url.to_ascii_lowercase().contains("generativelanguage.googleapis.com")
}

pub fn convert_openai_tools_to_gemini(openai_tools: &[Value]) -> Value {
    let specs: Vec<ToolSpec> = openai_tools
        .iter()
        .filter_map(|t| t.get("function"))
        .map(|f| ToolSpec {
            name: f.get("name").and_then(Value::as_str).unwrap_or("").to_string(),
            description: f.get("description").and_then(Value::as_str).unwrap_or("").to_string(),
            parameters: f.get("parameters").cloned().unwrap_or_else(|| json!({"type":"object","properties":{}})),
        })
        .collect();
    convert_tools_to_gemini(&specs)
}

#[derive(Debug, Clone)]
pub struct GeminiCall {
    pub name: String,
    pub args: Value,
}

pub fn extract_gemini_parts(candidate_content: &Value) -> (String, String, Vec<GeminiCall>) {
    let mut thoughts = String::new();
    let mut text = String::new();
    let mut calls = Vec::new();
    if let Some(parts) = candidate_content.get("parts").and_then(Value::as_array) {
        for p in parts {
            let is_thought = p.get("thought").and_then(Value::as_bool).unwrap_or(false);
            if let Some(t) = p.get("text").and_then(Value::as_str) {
                if is_thought { thoughts.push_str(t); } else { text.push_str(t); }
            }
            if let Some(fc) = p.get("functionCall") {
                let name = fc.get("name").and_then(Value::as_str).unwrap_or("").to_string();
                let args = fc.get("args").cloned().unwrap_or_else(|| json!({}));
                if !name.is_empty() { calls.push(GeminiCall { name, args }); }
            }
        }
    }
    (thoughts, text, calls)
}
