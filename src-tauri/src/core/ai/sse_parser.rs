use std::collections::BTreeMap;

use serde_json::Value;

use crate::core::ai::StreamEventPayload;

#[derive(Debug, Clone, Default)]
pub struct PendingToolCall {
    pub id: String,
    pub name: String,
    pub arguments: String,
}

#[derive(Debug, Default)]
pub struct SseAccumulator {
    pub content: String,
    pub tool_calls: BTreeMap<usize, PendingToolCall>,
    buffer: String,
}

impl SseAccumulator {
    /// Feeds raw UTF-8 chunk bytes from an OpenAI-compatible SSE stream and emits text deltas.
    pub fn push_chunk<F>(&mut self, chunk: &str, thread_id: &str, emit: &mut F)
    where
        F: FnMut(StreamEventPayload),
    {
        self.buffer.push_str(chunk);
        while let Some(pos) = self.buffer.find('\n') {
            let line = self.buffer[..pos].trim_end_matches('\r').trim().to_string();
            self.buffer.drain(..=pos);
            if line.is_empty() || line.starts_with(':') {
                continue;
            }
            let Some(data) = line.strip_prefix("data:").map(str::trim) else {
                continue;
            };
            if data == "[DONE]" {
                continue;
            }
            let Ok(val) = serde_json::from_str::<Value>(data) else {
                continue;
            };
            self.apply_event(&val, thread_id, emit);
        }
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

        if let Some(text) = delta.get("content").and_then(Value::as_str) {
            if !text.is_empty() {
                self.content.push_str(text);
                emit(StreamEventPayload::Delta {
                    thread_id: thread_id.to_string(),
                    delta: text.to_string(),
                });
            }
        }

        if let Some(tcs) = delta.get("tool_calls").and_then(Value::as_array) {
            for tc in tcs {
                let idx = tc.get("index").and_then(Value::as_u64).unwrap_or(0) as usize;
                let entry = self.tool_calls.entry(idx).or_default();
                if let Some(id) = tc.get("id").and_then(Value::as_str) {
                    entry.id.push_str(id);
                }
                if let Some(func) = tc.get("function") {
                    if let Some(name) = func.get("name").and_then(Value::as_str) {
                        entry.name.push_str(name);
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
