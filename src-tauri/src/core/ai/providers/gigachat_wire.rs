use std::collections::{BTreeMap, HashSet};

use serde_json::{json, Map, Value};

use crate::core::ai::sse_parser::split_think_tags;
use crate::core::ai::types::{
    CanonicalMessage, CanonicalPart, CanonicalRole, ProviderResponse, ProviderStreamEvent, ToolSpec,
};

fn collect_function_call_ids(messages: &[CanonicalMessage]) -> HashSet<String> {
    let mut ids = HashSet::new();
    for m in messages {
        for p in &m.parts {
            if let CanonicalPart::ToolCall { id, provider_meta: Some(meta), .. } = p {
                if meta.get("gigachat_kind").and_then(Value::as_str) == Some("function_call") {
                    ids.insert(id.clone());
                }
            }
        }
    }
    ids
}

pub fn encode_gigachat_messages(
    system: &str,
    messages: &[CanonicalMessage],
    uploaded_attachments: &[(usize, Vec<String>)],
) -> Vec<Value> {
    let fn_call_ids = collect_function_call_ids(messages);
    let mut out = Vec::new();
    if !system.trim().is_empty() {
        out.push(json!({ "role": "system", "content": system.trim() }));
    }
    for (msg_idx, msg) in messages.iter().enumerate() {
        match msg.role {
            CanonicalRole::User => {
                let text = msg.parts.iter().filter_map(|p| match p {
                    CanonicalPart::Text { text } => Some(text.as_str()),
                    _ => None,
                }).collect::<Vec<_>>().join("\n");
                let attachments: Option<&Vec<String>> = uploaded_attachments
                    .iter()
                    .find(|(idx, _)| *idx == msg_idx)
                    .map(|(_, list)| list);
                if text.trim().is_empty() && attachments.is_none_or(Vec::is_empty) {
                    continue;
                }
                let mut m = Map::new();
                m.insert("role".into(), json!("user"));
                m.insert("content".into(), json!(text));
                if let Some(att) = attachments.filter(|a| !a.is_empty()) {
                    m.insert("attachments".into(), json!(att));
                }
                out.push(Value::Object(m));
            }
            CanonicalRole::Assistant => {
                let text = msg.parts.iter().filter_map(|p| match p {
                    CanonicalPart::Text { text } => Some(text.as_str()),
                    _ => None,
                }).collect::<Vec<_>>().join("");
                let mut m = Map::new();
                m.insert("role".into(), json!("assistant"));
                m.insert("content".into(), json!(text));
                let mut tool_calls_arr = Vec::new();
                for p in &msg.parts {
                    if let CanonicalPart::ToolCall { id, name, arguments, provider_meta } = p {
                        let is_legacy_fn = provider_meta
                            .as_ref()
                            .and_then(|v| v.get("gigachat_kind"))
                            .and_then(Value::as_str)
                            == Some("function_call");
                        if is_legacy_fn {
                            m.insert("function_call".into(), json!({ "name": name, "arguments": arguments }));
                        } else {
                            let args_str = match arguments {
                                Value::String(s) => s.clone(),
                                other => other.to_string(),
                            };
                            tool_calls_arr.push(json!({
                                "id": id,
                                "type": "function",
                                "function": { "name": name, "arguments": args_str }
                            }));
                        }
                    }
                }
                if !tool_calls_arr.is_empty() {
                    m.insert("tool_calls".into(), Value::Array(tool_calls_arr));
                }
                out.push(Value::Object(m));
            }
            CanonicalRole::Tool => {
                for p in &msg.parts {
                    if let CanonicalPart::ToolResult { call_id, name, content, .. } = p {
                        if fn_call_ids.contains(call_id) {
                            out.push(json!({ "role": "function", "name": name, "content": content }));
                        } else {
                            out.push(json!({ "role": "tool", "tool_call_id": call_id, "name": name, "content": content }));
                        }
                    }
                }
            }
        }
    }
    out
}

pub fn encode_gigachat_functions(tools: &[ToolSpec]) -> Vec<Value> {
    tools.iter().map(|t| {
        json!({ "name": t.name, "description": t.description, "parameters": t.parameters })
    }).collect()
}

fn parse_flexible_args(val: &Value) -> Value {
    match val {
        Value::Object(map) => Value::Object(map.clone()),
        Value::String(s) => serde_json::from_str::<Value>(s.trim()).unwrap_or_else(|_| json!({})),
        _ => json!({}),
    }
}

#[derive(Default)]
pub struct GigaSseAccumulator {
    buffer: Vec<u8>,
    content: String,
    fn_name: String,
    fn_args_val: Option<Value>,
    fn_args_str: String,
    tool_calls: BTreeMap<usize, (String, String, String)>,
}

impl GigaSseAccumulator {
    pub fn push_bytes<F>(&mut self, chunk: &[u8], emit: &mut F)
    where
        F: FnMut(ProviderStreamEvent),
    {
        self.buffer.extend_from_slice(chunk);
        while let Some(pos) = self.buffer.iter().position(|&b| b == b'\n') {
            let mut raw: Vec<u8> = self.buffer.drain(..=pos).collect();
            raw.pop();
            if raw.last() == Some(&b'\r') { raw.pop(); }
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
        let line = String::from_utf8_lossy(raw);
        let Some(data) = line.trim().strip_prefix("data:").map(str::trim) else { return };
        if data.is_empty() || data == "[DONE]" { return; }
        let Ok(val) = serde_json::from_str::<Value>(data) else { return };
        let Some(delta) = val.pointer("/choices/0/delta") else { return };

        if let Some(txt) = delta.get("content").and_then(Value::as_str) {
            if !txt.is_empty() {
                self.content.push_str(txt);
                emit(ProviderStreamEvent::TextDelta(txt.to_string()));
            }
        }
        if let Some(fc) = delta.get("function_call") {
            if let Some(n) = fc.get("name").and_then(Value::as_str).filter(|s| !s.is_empty()) {
                self.fn_name = n.to_string();
            }
            if let Some(a) = fc.get("arguments") {
                match a {
                    Value::String(s) => self.fn_args_str.push_str(s),
                    Value::Object(_) => self.fn_args_val = Some(a.clone()),
                    _ => {}
                }
            }
        }
        if let Some(tcs) = delta.get("tool_calls").and_then(Value::as_array) {
            for (pos, tc) in tcs.iter().enumerate() {
                let idx = tc.get("index").and_then(Value::as_u64).map(|u| u as usize).unwrap_or(pos);
                let entry = self.tool_calls.entry(idx).or_default();
                if let Some(id) = tc.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()) {
                    if entry.0.is_empty() { entry.0 = id.to_string(); }
                }
                if let Some(f) = tc.get("function") {
                    if let Some(n) = f.get("name").and_then(Value::as_str).filter(|s| !s.is_empty()) {
                        if entry.1.is_empty() { entry.1 = n.to_string(); }
                    }
                    if let Some(a) = f.get("arguments") {
                        match a {
                            Value::String(s) => entry.2.push_str(s),
                            Value::Object(_) => entry.2 = a.to_string(),
                            _ => {}
                        }
                    }
                }
            }
        }
    }

    pub fn into_response(self) -> ProviderResponse {
        let mut parts = Vec::new();
        let (thought, clean) = split_think_tags(&self.content);
        if !thought.is_empty() { parts.push(CanonicalPart::Thinking { text: thought, signature: None }); }
        if !clean.is_empty() { parts.push(CanonicalPart::Text { text: clean }); }
        if !self.fn_name.is_empty() {
            let args = self.fn_args_val.unwrap_or_else(|| {
                serde_json::from_str::<Value>(self.fn_args_str.trim()).unwrap_or_else(|_| json!({}))
            });
            parts.push(CanonicalPart::ToolCall {
                id: format!("giga_fn_{}", self.fn_name),
                name: self.fn_name,
                arguments: args,
                provider_meta: Some(json!({ "gigachat_kind": "function_call" })),
            });
        }
        for (i, (id, name, args_str)) in self.tool_calls.into_iter().map(|(i, v)| (i, v)) {
            if name.is_empty() { continue; }
            let cid = if id.is_empty() { format!("giga_tc_{i}") } else { id };
            let arguments = serde_json::from_str::<Value>(args_str.trim()).unwrap_or_else(|_| json!({}));
            parts.push(CanonicalPart::ToolCall { id: cid, name, arguments, provider_meta: None });
        }
        ProviderResponse { parts, finish_reason: None }
    }
}

pub fn parse_non_stream_gigachat<F>(val: &Value, emit: &mut F) -> ProviderResponse
where
    F: FnMut(ProviderStreamEvent),
{
    let mut parts = Vec::new();
    let Some(msg) = val.pointer("/choices/0/message") else {
        return ProviderResponse::default();
    };
    let raw = msg.get("content").and_then(Value::as_str).unwrap_or("");
    let (thought, clean) = split_think_tags(raw);
    if !thought.is_empty() {
        emit(ProviderStreamEvent::ThinkingDelta(thought.clone()));
        parts.push(CanonicalPart::Thinking { text: thought, signature: None });
    }
    if !clean.is_empty() {
        emit(ProviderStreamEvent::TextDelta(clean.clone()));
        parts.push(CanonicalPart::Text { text: clean });
    }
    if let Some(fc) = msg.get("function_call") {
        let name = fc.get("name").and_then(Value::as_str).unwrap_or("").to_string();
        if !name.is_empty() {
            let arguments = fc.get("arguments").map(parse_flexible_args).unwrap_or_else(|| json!({}));
            parts.push(CanonicalPart::ToolCall {
                id: format!("giga_fn_{name}"),
                name,
                arguments,
                provider_meta: Some(json!({ "gigachat_kind": "function_call" })),
            });
        }
    }
    if let Some(tcs) = msg.get("tool_calls").and_then(Value::as_array) {
        for (i, tc) in tcs.iter().enumerate() {
            let name = tc.pointer("/function/name").and_then(Value::as_str).unwrap_or("").to_string();
            if name.is_empty() { continue; }
            let id = tc.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string).unwrap_or_else(|| format!("giga_tc_{i}"));
            let arguments = tc.pointer("/function/arguments").map(parse_flexible_args).unwrap_or_else(|| json!({}));
            parts.push(CanonicalPart::ToolCall { id, name, arguments, provider_meta: None });
        }
    }
    ProviderResponse { parts, finish_reason: None }
}
