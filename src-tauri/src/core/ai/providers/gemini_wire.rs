use serde_json::{json, Map, Value};

use crate::core::ai::types::{
    CanonicalMessage, CanonicalPart, CanonicalRole, ProviderStreamEvent, ToolSpec,
};

pub const DEFAULT_GEMINI_ORIGIN: &str = "https://generativelanguage.googleapis.com";

pub fn normalize_gemini_v1beta_base(base_url: &str) -> String {
    let mut b = base_url.trim().trim_end_matches('/').to_string();
    if b.is_empty() {
        return format!("{DEFAULT_GEMINI_ORIGIN}/v1beta");
    }
    if let Some(stripped) = b.strip_suffix("/openai") {
        b = stripped.trim_end_matches('/').to_string();
    }
    if b.ends_with("/v1beta") || b.ends_with("/v1") {
        b
    } else {
        format!("{b}/v1beta")
    }
}

fn convert_schema_node(node: &Value) -> Value {
    let Some(obj) = node.as_object() else {
        return node.clone();
    };
    let mut out = Map::new();
    for (k, v) in obj {
        match k.as_str() {
            "type" => {
                if let Some(t) = v.as_str() {
                    out.insert(k.clone(), json!(t.to_ascii_uppercase()));
                }
            }
            "properties" => {
                if let Some(props) = v.as_object() {
                    let mut mapped = Map::new();
                    for (pk, pv) in props {
                        mapped.insert(pk.clone(), convert_schema_node(pv));
                    }
                    out.insert(k.clone(), Value::Object(mapped));
                }
            }
            "items" => {
                out.insert(k.clone(), convert_schema_node(v));
            }
            "required" => {
                if v.as_array().is_some_and(|a| !a.is_empty()) {
                    out.insert(k.clone(), v.clone());
                }
            }
            "description" | "enum" => {
                out.insert(k.clone(), v.clone());
            }
            _ => {}
        }
    }
    Value::Object(out)
}

pub fn convert_tools_to_gemini(tools: &[ToolSpec]) -> Value {
    let decls: Vec<Value> = tools
        .iter()
        .map(|t| {
            json!({
                "name": t.name,
                "description": t.description,
                "parameters": convert_schema_node(&t.parameters)
            })
        })
        .collect();
    json!([{ "functionDeclarations": decls }])
}

fn wrap_tool_response_object(raw_json_or_str: &str) -> Value {
    match serde_json::from_str::<Value>(raw_json_or_str) {
        Ok(Value::Object(map)) => Value::Object(map),
        Ok(other) => json!({ "result": other }),
        Err(_) => json!({ "result": raw_json_or_str }),
    }
}

pub fn encode_gemini_contents(messages: &[CanonicalMessage]) -> Vec<Value> {
    let mut contents: Vec<Value> = Vec::new();
    for msg in messages {
        let role = match msg.role {
            CanonicalRole::Assistant => "model",
            CanonicalRole::User | CanonicalRole::Tool => "user",
        };
        let mut parts = Vec::new();
        for p in &msg.parts {
            match p {
                CanonicalPart::Text { text } if !text.is_empty() => {
                    parts.push(json!({ "text": text }));
                }
                CanonicalPart::Thinking { text, signature } if !text.is_empty() || signature.is_some() => {
                    let mut obj = Map::new();
                    obj.insert("thought".into(), json!(true));
                    if !text.is_empty() { obj.insert("text".into(), json!(text)); }
                    if let Some(sig) = signature { obj.insert("thoughtSignature".into(), json!(sig)); }
                    parts.push(Value::Object(obj));
                }
                CanonicalPart::ImageBase64 { mime, data } => {
                    parts.push(json!({ "inlineData": { "mimeType": mime, "data": data } }));
                }
                CanonicalPart::ToolCall { name, arguments, provider_meta, .. } => {
                    let mut obj = Map::new();
                    obj.insert("functionCall".into(), json!({ "name": name, "args": arguments }));
                    if let Some(sig) = provider_meta.as_ref().and_then(|m| m.get("thoughtSignature")).and_then(Value::as_str) {
                        obj.insert("thoughtSignature".into(), json!(sig));
                    }
                    parts.push(Value::Object(obj));
                }
                CanonicalPart::ToolResult { name, content, .. } => {
                    parts.push(json!({
                        "functionResponse": { "name": name, "response": wrap_tool_response_object(content) }
                    }));
                }
                _ => {}
            }
        }
        if parts.is_empty() {
            continue;
        }
        if let Some(last) = contents.last_mut() {
            if last.get("role").and_then(Value::as_str) == Some(role) {
                if let Some(arr) = last.get_mut("parts").and_then(Value::as_array_mut) {
                    arr.extend(parts);
                    continue;
                }
            }
        }
        contents.push(json!({ "role": role, "parts": parts }));
    }
    contents
}

fn partial_tag_suffix_len(s: &str, tags: &[&str]) -> usize {
    let mut max_keep = 0usize;
    for tag in tags {
        let limit = s.len().min(tag.len().saturating_sub(1));
        for k in 1..=limit {
            if s.is_char_boundary(s.len() - k) && tag.starts_with(&s[s.len() - k..]) {
                max_keep = max_keep.max(k);
            }
        }
    }
    max_keep
}

/// Stateful streaming `<think>`/`<thought>` splitter that preserves all whitespace across chunks.
#[derive(Default)]
pub struct ThinkStreamSplitter {
    buf: String,
    in_think: bool,
}

impl ThinkStreamSplitter {
    pub fn push<F>(&mut self, piece: &str, out_parts: &mut Vec<CanonicalPart>, emit: &mut F)
    where
        F: FnMut(ProviderStreamEvent),
    {
        self.buf.push_str(piece);
        self.flush_inner(out_parts, emit, false);
    }

    pub fn finish<F>(&mut self, out_parts: &mut Vec<CanonicalPart>, emit: &mut F)
    where
        F: FnMut(ProviderStreamEvent),
    {
        self.flush_inner(out_parts, emit, true);
    }

    fn flush_inner<F>(&mut self, out_parts: &mut Vec<CanonicalPart>, emit: &mut F, final_flush: bool)
    where
        F: FnMut(ProviderStreamEvent),
    {
        loop {
            if self.in_think {
                let close = ["</think>", "</thought>"]
                    .into_iter()
                    .filter_map(|t| self.buf.find(t).map(|p| (p, t.len())))
                    .min_by_key(|(p, _)| *p);
                if let Some((pos, len)) = close {
                    let chunk: String = self.buf.drain(..pos).collect();
                    self.buf.drain(..len);
                    self.in_think = false;
                    if !chunk.is_empty() {
                        emit(ProviderStreamEvent::ThinkingDelta(chunk.clone()));
                        out_parts.push(CanonicalPart::Thinking { text: chunk, signature: None });
                    }
                    continue;
                }
                let keep = if final_flush { 0 } else { partial_tag_suffix_len(&self.buf, &["</think>", "</thought>"]) };
                let emit_len = self.buf.len().saturating_sub(keep);
                if emit_len > 0 {
                    let chunk: String = self.buf.drain(..emit_len).collect();
                    emit(ProviderStreamEvent::ThinkingDelta(chunk.clone()));
                    out_parts.push(CanonicalPart::Thinking { text: chunk, signature: None });
                }
                break;
            } else {
                let open = ["<think>", "<thought>"]
                    .into_iter()
                    .filter_map(|t| self.buf.find(t).map(|p| (p, t.len())))
                    .min_by_key(|(p, _)| *p);
                if let Some((pos, len)) = open {
                    let chunk: String = self.buf.drain(..pos).collect();
                    self.buf.drain(..len);
                    self.in_think = true;
                    if !chunk.is_empty() {
                        emit(ProviderStreamEvent::TextDelta(chunk.clone()));
                        out_parts.push(CanonicalPart::Text { text: chunk });
                    }
                    continue;
                }
                let keep = if final_flush { 0 } else { partial_tag_suffix_len(&self.buf, &["<think>", "<thought>"]) };
                let emit_len = self.buf.len().saturating_sub(keep);
                if emit_len > 0 {
                    let chunk: String = self.buf.drain(..emit_len).collect();
                    emit(ProviderStreamEvent::TextDelta(chunk.clone()));
                    out_parts.push(CanonicalPart::Text { text: chunk });
                }
                break;
            }
        }
    }
}

pub fn apply_gemini_candidate_parts<F>(
    candidate_content: &Value,
    out_parts: &mut Vec<CanonicalPart>,
    call_counter: &mut usize,
    splitter: &mut ThinkStreamSplitter,
    emit: &mut F,
) where
    F: FnMut(ProviderStreamEvent),
{
    let Some(parts) = candidate_content.get("parts").and_then(Value::as_array) else {
        return;
    };
    for p in parts {
        let is_thought = p.get("thought").and_then(Value::as_bool).unwrap_or(false);
        let sig = p.get("thoughtSignature").and_then(Value::as_str).map(str::to_string);
        if let Some(t) = p.get("text").and_then(Value::as_str) {
            if is_thought {
                if !t.is_empty() {
                    emit(ProviderStreamEvent::ThinkingDelta(t.to_string()));
                }
                out_parts.push(CanonicalPart::Thinking { text: t.to_string(), signature: sig.clone() });
            } else if !t.is_empty() {
                splitter.push(t, out_parts, emit);
            }
        }
        if let Some(fc) = p.get("functionCall") {
            let name = fc.get("name").and_then(Value::as_str).unwrap_or("").to_string();
            let args = fc.get("args").cloned().unwrap_or_else(|| json!({}));
            if !name.is_empty() {
                *call_counter += 1;
                let id = format!("gem_call_{}", *call_counter);
                let provider_meta = sig.map(|s| json!({ "thoughtSignature": s }));
                out_parts.push(CanonicalPart::ToolCall { id, name, arguments: args, provider_meta });
            }
        }
    }
}
