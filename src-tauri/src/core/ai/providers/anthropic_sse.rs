use std::collections::BTreeMap;

use serde_json::{json, Value};

use crate::core::ai::types::{CanonicalPart, ProviderResponse, ProviderStreamEvent};

enum BlockAcc {
    Text(String),
    Thinking { text: String, signature: String },
    ToolUse { id: String, name: String, json_buf: String, initial_input: Option<Value> },
}

#[derive(Default)]
pub struct AnthropicSseAccumulator {
    buffer: Vec<u8>,
    blocks: BTreeMap<usize, BlockAcc>,
    finish_reason: Option<String>,
    pub stream_error: Option<String>,
}

impl AnthropicSseAccumulator {
    pub fn push_bytes<F>(&mut self, chunk: &[u8], emit: &mut F)
    where
        F: FnMut(ProviderStreamEvent),
    {
        self.buffer.extend_from_slice(chunk);
        while let Some(pos) = self.buffer.iter().position(|&b| b == b'\n') {
            let mut raw: Vec<u8> = self.buffer.drain(..=pos).collect();
            raw.pop();
            if raw.last() == Some(&b'\r') {
                raw.pop();
            }
            self.process_line(&raw, emit);
        }
    }

    pub fn finish<F>(&mut self, emit: &mut F)
    where
        F: FnMut(ProviderStreamEvent),
    {
        if !self.buffer.is_empty() {
            let raw = std::mem::take(&mut self.buffer);
            self.process_line(&raw, emit);
        }
    }

    fn process_line<F>(&mut self, raw: &[u8], emit: &mut F)
    where
        F: FnMut(ProviderStreamEvent),
    {
        let decoded = String::from_utf8_lossy(raw);
        let line = decoded.trim();
        let Some(data) = line.strip_prefix("data:").map(str::trim) else {
            return;
        };
        if data.is_empty() || data == "[DONE]" {
            return;
        }
        let Ok(val) = serde_json::from_str::<Value>(data) else {
            return;
        };
        let ev_type = val.get("type").and_then(Value::as_str).unwrap_or("");
        match ev_type {
            "content_block_start" => {
                let idx = val.get("index").and_then(Value::as_u64).unwrap_or(0) as usize;
                let Some(cb) = val.get("content_block") else { return };
                match cb.get("type").and_then(Value::as_str).unwrap_or("") {
                    "text" => {
                        let initial = cb.get("text").and_then(Value::as_str).unwrap_or("").to_string();
                        if !initial.is_empty() {
                            emit(ProviderStreamEvent::TextDelta(initial.clone()));
                        }
                        self.blocks.insert(idx, BlockAcc::Text(initial));
                    }
                    "thinking" => {
                        let initial = cb.get("thinking").and_then(Value::as_str).unwrap_or("").to_string();
                        let sig = cb.get("signature").and_then(Value::as_str).unwrap_or("").to_string();
                        if !initial.is_empty() {
                            emit(ProviderStreamEvent::ThinkingDelta(initial.clone()));
                        }
                        self.blocks.insert(idx, BlockAcc::Thinking { text: initial, signature: sig });
                    }
                    "tool_use" => {
                        let id = cb.get("id").and_then(Value::as_str).unwrap_or("").to_string();
                        let name = cb.get("name").and_then(Value::as_str).unwrap_or("").to_string();
                        let initial_input = cb.get("input").filter(|v| v.as_object().is_some_and(|m| !m.is_empty())).cloned();
                        self.blocks.insert(idx, BlockAcc::ToolUse { id, name, json_buf: String::new(), initial_input });
                    }
                    _ => {}
                }
            }
            "content_block_delta" => {
                let idx = val.get("index").and_then(Value::as_u64).unwrap_or(0) as usize;
                let Some(delta) = val.get("delta") else { return };
                let dtype = delta.get("type").and_then(Value::as_str).unwrap_or("");
                if let Some(block) = self.blocks.get_mut(&idx) {
                    match (dtype, block) {
                        ("text_delta", BlockAcc::Text(buf)) => {
                            if let Some(t) = delta.get("text").and_then(Value::as_str) {
                                if !t.is_empty() {
                                    buf.push_str(t);
                                    emit(ProviderStreamEvent::TextDelta(t.to_string()));
                                }
                            }
                        }
                        ("thinking_delta", BlockAcc::Thinking { text, .. }) => {
                            if let Some(t) = delta.get("thinking").and_then(Value::as_str) {
                                if !t.is_empty() {
                                    text.push_str(t);
                                    emit(ProviderStreamEvent::ThinkingDelta(t.to_string()));
                                }
                            }
                        }
                        ("signature_delta", BlockAcc::Thinking { signature, .. }) => {
                            if let Some(s) = delta.get("signature").and_then(Value::as_str) {
                                signature.push_str(s);
                            }
                        }
                        ("input_json_delta", BlockAcc::ToolUse { json_buf, .. }) => {
                            if let Some(pj) = delta.get("partial_json").and_then(Value::as_str) {
                                json_buf.push_str(pj);
                            }
                        }
                        _ => {}
                    }
                }
            }
            "message_delta" => {
                if let Some(sr) = val.pointer("/delta/stop_reason").and_then(Value::as_str) {
                    self.finish_reason = Some(sr.to_string());
                }
            }
            "error" => {
                let msg = val
                    .pointer("/error/message")
                    .or_else(|| val.get("message"))
                    .and_then(Value::as_str)
                    .unwrap_or("Ошибка потока Anthropic SSE");
                self.stream_error = Some(msg.to_string());
            }
            _ => {}
        }
    }

    pub fn into_response(self) -> ProviderResponse {
        let mut parts = Vec::new();
        for (_, block) in self.blocks {
            match block {
                BlockAcc::Text(text) => {
                    if !text.is_empty() {
                        parts.push(CanonicalPart::Text { text });
                    }
                }
                BlockAcc::Thinking { text, signature } => {
                    let sig = if signature.is_empty() { None } else { Some(signature) };
                    parts.push(CanonicalPart::Thinking { text, signature: sig });
                }
                BlockAcc::ToolUse { id, name, json_buf, initial_input } => {
                    let arguments = if !json_buf.trim().is_empty() {
                        serde_json::from_str::<Value>(json_buf.trim()).unwrap_or_else(|_| json!({}))
                    } else {
                        initial_input.unwrap_or_else(|| json!({}))
                    };
                    parts.push(CanonicalPart::ToolCall { id, name, arguments, provider_meta: None });
                }
            }
        }
        ProviderResponse { parts, finish_reason: self.finish_reason }
    }
}

pub fn parse_non_stream_anthropic<F>(val: &Value, emit: &mut F) -> ProviderResponse
where
    F: FnMut(ProviderStreamEvent),
{
    let mut parts = Vec::new();
    if let Some(arr) = val.get("content").and_then(Value::as_array) {
        for block in arr {
            match block.get("type").and_then(Value::as_str).unwrap_or("") {
                "text" => {
                    let t = block.get("text").and_then(Value::as_str).unwrap_or("").to_string();
                    if !t.is_empty() {
                        emit(ProviderStreamEvent::TextDelta(t.clone()));
                        parts.push(CanonicalPart::Text { text: t });
                    }
                }
                "thinking" => {
                    let t = block.get("thinking").and_then(Value::as_str).unwrap_or("").to_string();
                    let sig = block.get("signature").and_then(Value::as_str).map(str::to_string);
                    if !t.is_empty() {
                        emit(ProviderStreamEvent::ThinkingDelta(t.clone()));
                    }
                    parts.push(CanonicalPart::Thinking { text: t, signature: sig });
                }
                "tool_use" => {
                    let id = block.get("id").and_then(Value::as_str).unwrap_or("").to_string();
                    let name = block.get("name").and_then(Value::as_str).unwrap_or("").to_string();
                    let arguments = block.get("input").cloned().unwrap_or_else(|| json!({}));
                    parts.push(CanonicalPart::ToolCall { id, name, arguments, provider_meta: None });
                }
                _ => {}
            }
        }
    }
    let finish_reason = val.get("stop_reason").and_then(Value::as_str).map(str::to_string);
    ProviderResponse { parts, finish_reason }
}
