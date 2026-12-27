use std::time::Duration;

use futures_util::StreamExt;
use serde_json::{json, Map, Value};

use crate::core::ai::cancel::CancelRx;
use crate::core::ai::config::AiConfig;
use crate::core::ai::providers::http::{
    build_provider_http_client, is_permanent_zero_quota, map_provider_http_error,
    parse_retry_after_secs, run_or_cancel, sleep_or_cancel, AI_PING_TIMEOUT_SECS,
};
use crate::core::ai::sse_parser::{parse_non_stream_message, PendingToolCall, SseAccumulator};
use crate::core::ai::types::{
    CanonicalMessage, CanonicalPart, CanonicalRole, ProviderRequest, ProviderResponse,
    ProviderStreamEvent, ToolSpec,
};
use crate::core::ai::StreamEventPayload;
use crate::core::AppError;

fn encode_messages(system: &str, messages: &[CanonicalMessage]) -> Vec<Value> {
    let mut out = Vec::new();
    if !system.trim().is_empty() {
        out.push(json!({ "role": "system", "content": system.trim() }));
    }
    for msg in messages {
        match msg.role {
            CanonicalRole::User => {
                let has_image = msg.parts.iter().any(|p| matches!(p, CanonicalPart::ImageBase64 { .. }));
                if has_image {
                    let blocks: Vec<Value> = msg.parts.iter().filter_map(|p| match p {
                        CanonicalPart::Text { text } => Some(json!({ "type": "text", "text": text })),
                        CanonicalPart::ImageBase64 { mime, data } => Some(json!({
                            "type": "image_url",
                            "image_url": { "url": format!("data:{mime};base64,{data}") }
                        })),
                        _ => None,
                    }).collect();
                    out.push(json!({ "role": "user", "content": blocks }));
                } else {
                    let text: String = msg.parts.iter().filter_map(|p| match p {
                        CanonicalPart::Text { text } => Some(text.as_str()),
                        _ => None,
                    }).collect::<Vec<_>>().join("\n");
                    if !text.trim().is_empty() {
                        out.push(json!({ "role": "user", "content": text }));
                    }
                }
            }
            CanonicalRole::Assistant => {
                let text: String = msg.parts.iter().filter_map(|p| match p {
                    CanonicalPart::Text { text } => Some(text.as_str()),
                    _ => None,
                }).collect::<Vec<_>>().join("");
                let tcs: Vec<Value> = msg.parts.iter().filter_map(|p| match p {
                    CanonicalPart::ToolCall { id, name, arguments, provider_meta } => {
                        let args_str = match arguments {
                            Value::String(s) => s.clone(),
                            other => other.to_string(),
                        };
                        let mut obj = json!({ "id": id, "type": "function", "function": { "name": name, "arguments": args_str } });
                        if let Some(meta) = provider_meta {
                            obj["extra_content"] = meta.clone();
                        }
                        Some(obj)
                    }
                    _ => None,
                }).collect();
                let mut m = Map::new();
                m.insert("role".into(), json!("assistant"));
                if !text.trim().is_empty() || tcs.is_empty() {
                    m.insert("content".into(), json!(text));
                }
                if !tcs.is_empty() {
                    m.insert("tool_calls".into(), Value::Array(tcs));
                }
                out.push(Value::Object(m));
            }
            CanonicalRole::Tool => {
                for p in &msg.parts {
                    if let CanonicalPart::ToolResult { call_id, name, content, .. } = p {
                        out.push(json!({ "role": "tool", "tool_call_id": call_id, "name": name, "content": content }));
                    }
                }
            }
        }
    }
    out
}

fn encode_tools(tools: &[ToolSpec]) -> Vec<Value> {
    tools.iter().map(|t| {
        json!({ "type": "function", "function": { "name": t.name, "description": t.description, "parameters": t.parameters } })
    }).collect()
}

fn build_response(text: String, reasoning: String, calls: Vec<PendingToolCall>) -> ProviderResponse {
    let mut parts = Vec::new();
    if !reasoning.trim().is_empty() {
        parts.push(CanonicalPart::Thinking { text: reasoning, signature: None });
    }
    if !text.is_empty() {
        parts.push(CanonicalPart::Text { text });
    }
    for (idx, tc) in calls.into_iter().enumerate() {
        let id = if tc.id.trim().is_empty() { format!("call_{idx}") } else { tc.id };
        let arguments = serde_json::from_str::<Value>(&tc.arguments).unwrap_or_else(|_| json!({}));
        parts.push(CanonicalPart::ToolCall { id, name: tc.name, arguments, provider_meta: tc.extra_content });
    }
    ProviderResponse { parts, finish_reason: None }
}

fn is_openai_reasoning_model(model: &str) -> bool {
    let m = model.trim().to_ascii_lowercase();
    let short = m.rsplit('/').next().unwrap_or(&m);
    short.starts_with("o1") || short.starts_with("o3") || short.starts_with("o4") || short.starts_with("gpt-5")
}

fn supports_repetition_penalty(base: &str, model: &str) -> bool {
    let b = base.to_ascii_lowercase();
    let m = model.to_ascii_lowercase();
    b.contains("cloud.ru") || b.contains("giga.chat") || m.contains("gigachat")
}

pub async fn stream_round<F>(
    cfg: &AiConfig,
    req: &ProviderRequest,
    mut cancel_rx: CancelRx,
    mut emit: F,
) -> Result<ProviderResponse, AppError>
where
    F: FnMut(ProviderStreamEvent),
{
    let base = cfg.base_url.trim().trim_end_matches('/');
    if base.is_empty() || cfg.model.trim().is_empty() {
        return Err(AppError::Validation("Не настроены Base URL или модель ИИ-провайдера".into()));
    }
    let endpoint = format!("{base}/chat/completions");
    let client = build_provider_http_client(cfg.allow_insecure_tls, None)?;
    let wire_msgs = encode_messages(&req.system, &req.messages);
    let wire_tools = if req.tools.is_empty() { None } else { Some(Value::Array(encode_tools(&req.tools))) };

    let model_trim = cfg.model.trim();
    let is_oai_reasoning = is_openai_reasoning_model(model_trim);
    let send_rep_penalty = supports_repetition_penalty(base, model_trim);

    let build_body = |stream: bool| {
        let mut b = json!({ "model": model_trim, "messages": wire_msgs, "stream": stream });
        if let Some(t) = &wire_tools { b["tools"] = t.clone(); }
        if !is_oai_reasoning {
            if let Some(temp) = req.temperature { b["temperature"] = json!(temp); }
        }
        if send_rep_penalty {
            if let Some(rp) = req.repetition_penalty { b["repetition_penalty"] = json!(rp); }
        }
        if let Some(max_t) = req.max_tokens {
            if is_oai_reasoning {
                b["max_completion_tokens"] = json!(max_t);
            } else {
                b["max_tokens"] = json!(max_t);
            }
        }
        b
    };

    for attempt in 0..3usize {
        let mut http_req = client.post(&endpoint).json(&build_body(req.stream));
        if !cfg.api_key.trim().is_empty() { http_req = http_req.bearer_auth(cfg.api_key.trim()); }
        let resp = run_or_cancel(async {
            http_req.send().await.map_err(|e| AppError::Network(format!("Сбой соединения с ИИ-провайдером: {e}")))
        }, &mut cancel_rx).await?;

        if resp.status().as_u16() == 429 {
            let hdr = resp.headers().get("retry-after").and_then(|v| v.to_str().ok()).map(str::to_string);
            let body = resp.text().await.unwrap_or_default();
            if attempt < 2 && !is_permanent_zero_quota(&body) {
                let wait = parse_retry_after_secs(hdr.as_deref(), attempt);
                emit(ProviderStreamEvent::ThinkingDelta(format!("Лимит частоты (HTTP 429), повтор через {wait} с...\n")));
                sleep_or_cancel(Duration::from_secs(wait), &mut cancel_rx).await?;
                continue;
            }
            return Err(map_provider_http_error(reqwest::StatusCode::TOO_MANY_REQUESTS, &body, &endpoint, &cfg.model));
        }

        if req.stream && resp.status().as_u16() == 400 {
            let first_err = resp.text().await.unwrap_or_default();
            let mut fb = client.post(&endpoint).json(&build_body(false));
            if !cfg.api_key.trim().is_empty() { fb = fb.bearer_auth(cfg.api_key.trim()); }
            let fb_resp = run_or_cancel(async {
                fb.send().await.map_err(|e| AppError::Network(format!("Сбой соединения с ИИ-провайдером: {e}")))
            }, &mut cancel_rx).await?;
            if !fb_resp.status().is_success() {
                let st = fb_resp.status();
                return Err(map_provider_http_error(st, &fb_resp.text().await.unwrap_or(first_err), &endpoint, &cfg.model));
            }
            let parsed: Value = fb_resp.json().await.map_err(|e| AppError::Network(format!("Некорректный JSON ответа ИИ: {e}")))?;
            let mut thought_buf = String::new();
            let (txt, calls) = parse_non_stream_message(&parsed, "", &mut |ev| match ev {
                StreamEventPayload::Delta { delta, .. } => emit(ProviderStreamEvent::TextDelta(delta)),
                StreamEventPayload::Reasoning { delta, .. } => {
                    thought_buf.push_str(&delta);
                    emit(ProviderStreamEvent::ThinkingDelta(delta));
                }
                _ => {}
            });
            return Ok(build_response(txt, thought_buf, calls));
        }

        if !resp.status().is_success() {
            let st = resp.status();
            return Err(map_provider_http_error(st, &resp.text().await.unwrap_or_default(), &endpoint, &cfg.model));
        }

        if !req.stream {
            let parsed: Value = resp.json().await.map_err(|e| AppError::Network(format!("Некорректный JSON ответа ИИ: {e}")))?;
            let mut thought_buf = String::new();
            let (txt, calls) = parse_non_stream_message(&parsed, "", &mut |ev| match ev {
                StreamEventPayload::Delta { delta, .. } => emit(ProviderStreamEvent::TextDelta(delta)),
                StreamEventPayload::Reasoning { delta, .. } => {
                    thought_buf.push_str(&delta);
                    emit(ProviderStreamEvent::ThinkingDelta(delta));
                }
                _ => {}
            });
            return Ok(build_response(txt, thought_buf, calls));
        }

        let (mut acc, mut stream) = (SseAccumulator::default(), resp.bytes_stream());
        let mut forward = |ev: StreamEventPayload| match ev {
            StreamEventPayload::Delta { delta, .. } => emit(ProviderStreamEvent::TextDelta(delta)),
            StreamEventPayload::Reasoning { delta, .. } => emit(ProviderStreamEvent::ThinkingDelta(delta)),
            _ => {}
        };
        while let Some(chunk) = run_or_cancel(async { Ok(stream.next().await) }, &mut cancel_rx).await? {
            let bytes = chunk.map_err(|e| AppError::Network(format!("Обрыв SSE-потока ИИ: {e}")))?;
            acc.push_bytes(&bytes, "", &mut forward);
        }
        acc.finish("", &mut forward);
        let reasoning = acc.reasoning.clone();
        let (txt, calls) = acc.into_parts();
        return Ok(build_response(txt, reasoning, calls));
    }
    Err(AppError::Network("Превышен лимит повторных попыток (HTTP 429)".into()))
}

pub async fn test_connection(cfg: &AiConfig) -> Result<String, AppError> {
    let base = cfg.base_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err(AppError::Validation("Укажите Base URL ИИ-провайдера".into()));
    }
    let client = build_provider_http_client(cfg.allow_insecure_tls, Some(Duration::from_secs(AI_PING_TIMEOUT_SECS)))?;
    let models_url = format!("{base}/models");
    let mut req = client.get(&models_url);
    if !cfg.api_key.trim().is_empty() { req = req.bearer_auth(cfg.api_key.trim()); }
    let resp = req.send().await.map_err(|e| AppError::Network(format!("Не удалось подключиться к ИИ-провайдеру: {e}")))?;
    if resp.status().is_success() {
        return Ok(format!("Подключение к {base} успешно проверено (HTTP {})", resp.status().as_u16()));
    }
    if matches!(resp.status().as_u16(), 403 | 404 | 405) && !cfg.model.trim().is_empty() {
        let ping_url = format!("{base}/chat/completions");
        let mut ping_body = json!({
            "model": cfg.model.trim(),
            "messages": [{ "role": "user", "content": "ping" }],
            "stream": false
        });
        if is_openai_reasoning_model(&cfg.model) {
            ping_body["max_completion_tokens"] = json!(1);
        } else {
            ping_body["max_tokens"] = json!(1);
        }
        let mut p = client.post(&ping_url).json(&ping_body);
        if !cfg.api_key.trim().is_empty() { p = p.bearer_auth(cfg.api_key.trim()); }
        let pr = p.send().await.map_err(|e| AppError::Network(format!("Не удалось проверить модель: {e}")))?;
        if pr.status().is_success() {
            return Ok(format!("Подключение к {base} ({}) успешно проверено", cfg.model.trim()));
        }
        let st = pr.status();
        return Err(map_provider_http_error(st, &pr.text().await.unwrap_or_default(), &ping_url, &cfg.model));
    }
    let st = resp.status();
    Err(map_provider_http_error(st, &resp.text().await.unwrap_or_default(), &models_url, &cfg.model))
}
