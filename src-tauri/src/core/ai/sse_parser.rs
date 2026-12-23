use std::collections::BTreeMap;

use serde_json::Value;

use crate::core::ai::StreamEventPayload;

#[derive(Debug, Clone, Default)]
pub struct PendingToolCall {
    pub id: String,
    pub name: String,
    pub arguments: String,
    /// Preserves provider-specific metadata such as Google Gemini `extra_content.google.thought_signature`.
    pub extra_content: Option<Value>,
}

#[derive(Debug, Default)]
pub struct SseAccumulator {
    pub content: String,
    pub reasoning: String,
    pub tool_calls: BTreeMap<usize, PendingToolCall>,
    buffer: Vec<u8>,
}

impl SseAccumulator {
    /// Buffers raw bytes from an OpenAI-compatible SSE stream, splitting only on `b'\n'`
    /// so multi-byte UTF-8 Cyrillic characters are never split across network chunk boundaries.
    pub fn push_bytes<F>(&mut self, chunk: &[u8], thread_id: &str, emit: &mut F)
    where
        F: FnMut(StreamEventPayload),
    {
        self.buffer.extend_from_slice(chunk);
        while let Some(pos) = self.buffer.iter().position(|&b| b == b'\n') {
            let mut raw_line: Vec<u8> = self.buffer.drain(..=pos).collect();
            raw_line.pop();
            if raw_line.last() == Some(&b'\r') {
                raw_line.pop();
            }
            self.process_raw_line(&raw_line, thread_id, emit);
        }
    }

    /// Flushes any trailing buffered line if the stream ended without a final newline.
    pub fn finish<F>(&mut self, thread_id: &str, emit: &mut F)
    where
        F: FnMut(StreamEventPayload),
    {
        if !self.buffer.is_empty() {
            let raw_line = std::mem::take(&mut self.buffer);
            self.process_raw_line(&raw_line, thread_id, emit);
        }
    }

    fn process_raw_line<F>(&mut self, raw_line: &[u8], thread_id: &str, emit: &mut F)
    where
        F: FnMut(StreamEventPayload),
    {
        let decoded = String::from_utf8_lossy(raw_line);
        let line = decoded.trim();
        if line.is_empty() || line.starts_with(':') {
            return;
        }
        let Some(data) = line.strip_prefix("data:").map(str::trim) else {
            return;
        };
        if data == "[DONE]" {
            return;
        }
        if let Ok(val) = serde_json::from_str::<Value>(data) {
            self.apply_event(&val, thread_id, emit);
        }
    }

    fn resolve_tool_index(&self, tc: &Value, pos: usize) -> usize {
        if let Some(explicit) = tc.get("index").and_then(Value::as_u64) {
            return explicit as usize;
        }
        let incoming_id = tc.get("id").and_then(Value::as_str).unwrap_or("").trim();
        if !incoming_id.is_empty() {
            if let Some((&existing_idx, _)) = self.tool_calls.iter().find(|(_, e)| e.id == incoming_id) {
                return existing_idx;
            }
            return self.tool_calls.keys().next_back().map(|k| k + 1).unwrap_or(pos);
        }
        let incoming_name = tc
            .get("function")
            .and_then(|f| f.get("name"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim();
        if !incoming_name.is_empty() {
            if let Some((&last_idx, last_entry)) = self.tool_calls.iter().next_back() {
                if !last_entry.name.is_empty() {
                    return last_idx + 1;
                }
                return last_idx;
            }
        }
        self.tool_calls.keys().next_back().copied().unwrap_or(pos)
    }

    fn apply_event<F>(&mut self, val: &Value, thread_id: &str, emit: &mut F)
    where
        F: FnMut(StreamEventPayload),
    {
        let Some(delta) = val
            .get("choices")
            .and_then(Value::as_array)
            .and_then(|arr| arr.first())
            .and_then(|c| c.get("delta"))
        else {
            return;
        };

        if let Some(thought) = delta
            .get("reasoning_content")
            .or_else(|| delta.get("reasoning"))
            .and_then(Value::as_str)
        {
            if !thought.is_empty() {
                self.reasoning.push_str(thought);
                emit(StreamEventPayload::Reasoning {
                    thread_id: thread_id.to_string(),
                    delta: thought.to_string(),
                });
            }
        }

        if let Some(text) = delta.get("content").and_then(Value::as_str) {
            if !text.is_empty() {
                self.content.push_str(text);
                emit(StreamEventPayload::Delta {
                    thread_id: thread_id.to_string(),
                    delta: text.to_string(),
                });
            }
        }

        let delta_extra = delta.get("extra_content").filter(|v| !v.is_null());
        if let Some(tcs) = delta.get("tool_calls").and_then(Value::as_array) {
            for (pos, tc) in tcs.iter().enumerate() {
                let idx = self.resolve_tool_index(tc, pos);
                let entry = self.tool_calls.entry(idx).or_default();
                if let Some(id) = tc.get("id").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()) {
                    if entry.id.is_empty() {
                        entry.id = id.to_string();
                    }
                }
                if let Some(extra) = tc.get("extra_content").filter(|v| !v.is_null()).or(delta_extra) {
                    entry.extra_content = Some(extra.clone());
                }
                if let Some(func) = tc.get("function") {
                    if let Some(name) = func.get("name").and_then(Value::as_str).filter(|s| !s.is_empty()) {
                        if entry.name.is_empty() {
                            entry.name = name.to_string();
                        } else if entry.name != name && tc.get("id").is_none() {
                            entry.name.push_str(name);
                        }
                    }
                    if let Some(args) = func.get("arguments").and_then(Value::as_str) {
                        entry.arguments.push_str(args);
                    }
                }
            }
        }
    }

    pub fn into_parts(self) -> (String, Vec<PendingToolCall>) {
        (self.content, self.tool_calls.into_values().collect())
    }
}

/// Parses a non-streaming OpenAI/Gemini `choices[0].message` response (preserving `extra_content`).
pub fn parse_non_stream_message<F>(val: &Value, thread_id: &str, emit: &mut F) -> (String, Vec<PendingToolCall>)
where
    F: FnMut(StreamEventPayload),
{
    let Some(msg) = val
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|arr| arr.first())
        .and_then(|c| c.get("message"))
    else {
        return (String::new(), Vec::new());
    };

    if let Some(thought) = msg.get("reasoning_content").or_else(|| msg.get("reasoning")).and_then(Value::as_str) {
        if !thought.is_empty() {
            emit(StreamEventPayload::Reasoning { thread_id: thread_id.to_string(), delta: thought.to_string() });
        }
    }
    let text = msg.get("content").and_then(Value::as_str).unwrap_or("").to_string();
    if !text.is_empty() {
        emit(StreamEventPayload::Delta { thread_id: thread_id.to_string(), delta: text.clone() });
    }
    let msg_extra = msg.get("extra_content").filter(|v| !v.is_null());
    let calls = msg
        .get("tool_calls")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .map(|tc| PendingToolCall {
                    id: tc.get("id").and_then(Value::as_str).unwrap_or("").to_string(),
                    name: tc.pointer("/function/name").and_then(Value::as_str).unwrap_or("").to_string(),
                    arguments: tc.pointer("/function/arguments").and_then(Value::as_str).unwrap_or("{}").to_string(),
                    extra_content: tc.get("extra_content").filter(|v| !v.is_null()).or(msg_extra).cloned(),
                })
                .collect()
        })
        .unwrap_or_default();
    (text, calls)
}
