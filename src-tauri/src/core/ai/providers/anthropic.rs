use std::time::Duration;

use futures_util::StreamExt;
use serde_json::{json, Map, Value};

use crate::core::ai::cancel::CancelRx;
use crate::core::ai::config::AiConfig;
use crate::core::ai::providers::anthropic_sse::{parse_non_stream_anthropic, AnthropicSseAccumulator};
use crate::core::ai::providers::http::{
    build_provider_http_client, is_permanent_zero_quota, map_provider_http_error,
    parse_retry_after_secs, run_or_cancel, sleep_or_cancel, AI_PING_TIMEOUT_SECS,
};
use crate::core::ai::types::{
    CanonicalMessage, CanonicalPart, CanonicalRole, ProviderRequest, ProviderResponse,
    ProviderStreamEvent, ToolSpec,
};
use crate::core::AppError;

pub const ANTHROPIC_VERSION: &str = "2023-06-01";
const DEFAULT_ANTHROPIC_BASE: &str = "https://api.anthropic.com/v1";
const DEFAULT_MAX_TOKENS: u32 = 4096;
const THINKING_BUDGET_TOKENS: u32 = 4096;
const THINKING_MAX_TOKENS: u32 = 12288;

pub fn is_thinking_capable_claude(model: &str) -> bool {
    let m = model.trim().to_ascii_lowercase();
    m.contains("claude-3-7")
        || m.contains("claude-3.7")
        || m.contains("claude-sonnet-4")
        || m.contains("claude-opus-4")
        || m.contains("claude-haiku-4")
        || m.contains("claude-4")
}

fn encode_messages(messages: &[CanonicalMessage]) -> Vec<Value> {
    let mut out: Vec<Value> = Vec::new();
    for msg in messages {
        let role = match msg.role {
            CanonicalRole::Assistant => "assistant",
            CanonicalRole::User | CanonicalRole::Tool => "user",
        };
        let mut blocks = Vec::new();
        for p in &msg.parts {
            match p {
                CanonicalPart::Text { text } if !text.is_empty() => {
                    blocks.push(json!({ "type": "text", "text": text }));
                }
                CanonicalPart::Thinking { text, signature: Some(sig) } if !sig.is_empty() => {
                    blocks.push(json!({ "type": "thinking", "thinking": text, "signature": sig }));
                }
                CanonicalPart::ImageBase64 { mime, data } => {
                    blocks.push(json!({
                        "type": "image",
                        "source": { "type": "base64", "media_type": mime, "data": data }
                    }));
                }
                CanonicalPart::ToolCall { id, name, arguments, .. } => {
                    let input = if arguments.is_object() { arguments.clone() } else { json!({}) };
                    blocks.push(json!({ "type": "tool_use", "id": id, "name": name, "input": input }));
                }
                CanonicalPart::ToolResult { call_id, content, is_error, .. } => {
                    let mut obj = json!({ "type": "tool_result", "tool_use_id": call_id, "content": content });
                    if *is_error {
                        obj["is_error"] = json!(true);
                    }
                    blocks.push(obj);
                }
                _ => {}
            }
        }
        if blocks.is_empty() {
            continue;
        }
        if let Some(last) = out.last_mut() {
            if last.get("role").and_then(Value::as_str) == Some(role) {
                if let Some(arr) = last.get_mut("content").and_then(Value::as_array_mut) {
                    arr.extend(blocks);
                    continue;
                }
            }
        }
        out.push(json!({ "role": role, "content": blocks }));
    }
    out
}

fn encode_tools(tools: &[ToolSpec]) -> Vec<Value> {
    tools.iter().map(|t| {
        json!({ "name": t.name, "description": t.description, "input_schema": t.parameters })
    }).collect()
}

fn build_body(cfg: &AiConfig, req: &ProviderRequest, with_thinking: bool) -> Value {
    let mut body = Map::new();
    body.insert("model".into(), json!(cfg.model.trim()));
    let max_tokens = if with_thinking {
        req.max_tokens.unwrap_or(THINKING_MAX_TOKENS).max(THINKING_BUDGET_TOKENS + 1024)
    } else {
        req.max_tokens.unwrap_or(DEFAULT_MAX_TOKENS)
    };
    body.insert("max_tokens".into(), json!(max_tokens));
    body.insert("stream".into(), json!(req.stream));
    if !req.system.trim().is_empty() {
        body.insert("system".into(), json!(req.system.trim()));
    }
    body.insert("messages".into(), Value::Array(encode_messages(&req.messages)));
    if !req.tools.is_empty() {
        body.insert("tools".into(), Value::Array(encode_tools(&req.tools)));
    }
    if with_thinking {
        body.insert("thinking".into(), json!({ "type": "enabled", "budget_tokens": THINKING_BUDGET_TOKENS }));
    } else if let Some(temp) = req.temperature {
        body.insert("temperature".into(), json!(temp));
    }
    Value::Object(body)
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
    let base = if base.is_empty() { DEFAULT_ANTHROPIC_BASE } else { base };
    if cfg.model.trim().is_empty() {
        return Err(AppError::Validation("Укажите модель Anthropic (например, claude-sonnet-4-20250514)".into()));
    }
    let endpoint = format!("{base}/messages");
    let client = build_provider_http_client(cfg.allow_insecure_tls, None)?;
    let mut use_thinking = req.enable_thinking && is_thinking_capable_claude(&cfg.model);

    for attempt in 0..4usize {
        let body = build_body(cfg, req, use_thinking);
        let http_req = client
            .post(&endpoint)
            .header("x-api-key", cfg.api_key.trim())
            .header("anthropic-version", ANTHROPIC_VERSION)
            .json(&body);

        let resp = run_or_cancel(async {
            http_req.send().await.map_err(|e| AppError::Network(format!("Сбой соединения с Anthropic API: {e}")))
        }, &mut cancel_rx).await?;

        if resp.status().as_u16() == 429 {
            let hdr = resp.headers().get("retry-after").and_then(|v| v.to_str().ok()).map(str::to_string);
            let err_body = resp.text().await.unwrap_or_default();
            if attempt < 2 && !is_permanent_zero_quota(&err_body) {
                let wait = parse_retry_after_secs(hdr.as_deref(), attempt);
                emit(ProviderStreamEvent::ThinkingDelta(format!("Лимит Anthropic (HTTP 429), повтор через {wait} с...\n")));
                sleep_or_cancel(Duration::from_secs(wait), &mut cancel_rx).await?;
                continue;
            }
            return Err(map_provider_http_error(reqwest::StatusCode::TOO_MANY_REQUESTS, &err_body, &endpoint, &cfg.model));
        }

        if resp.status().as_u16() == 400 && use_thinking {
            let err_body = resp.text().await.unwrap_or_default();
            if err_body.to_ascii_lowercase().contains("thinking") {
                use_thinking = false;
                continue;
            }
            return Err(map_provider_http_error(reqwest::StatusCode::BAD_REQUEST, &err_body, &endpoint, &cfg.model));
        }

        if !resp.status().is_success() {
            let st = resp.status();
            return Err(map_provider_http_error(st, &resp.text().await.unwrap_or_default(), &endpoint, &cfg.model));
        }

        if !req.stream {
            let parsed: Value = resp.json().await.map_err(|e| AppError::Network(format!("Некорректный JSON Anthropic: {e}")))?;
            return Ok(parse_non_stream_anthropic(&parsed, &mut emit));
        }

        let (mut acc, mut stream) = (AnthropicSseAccumulator::default(), resp.bytes_stream());
        while let Some(chunk) = run_or_cancel(async { Ok(stream.next().await) }, &mut cancel_rx).await? {
            let bytes = chunk.map_err(|e| AppError::Network(format!("Обрыв SSE-потока Anthropic: {e}")))?;
            acc.push_bytes(&bytes, &mut emit);
        }
        acc.finish(&mut emit);
        if let Some(err_msg) = acc.stream_error {
            return Err(AppError::Network(format!("Ошибка Anthropic API: {err_msg}")));
        }
        return Ok(acc.into_response());
    }
    Err(AppError::Network("Превышен лимит повторных попыток к Anthropic API".into()))
}

pub async fn test_connection(cfg: &AiConfig) -> Result<String, AppError> {
    let base = cfg.base_url.trim().trim_end_matches('/');
    let base = if base.is_empty() { DEFAULT_ANTHROPIC_BASE } else { base };
    if cfg.api_key.trim().is_empty() {
        return Err(AppError::Validation("Укажите API-ключ Anthropic".into()));
    }
    let client = build_provider_http_client(cfg.allow_insecure_tls, Some(Duration::from_secs(AI_PING_TIMEOUT_SECS)))?;
    let url = format!("{base}/models");
    let resp = client
        .get(&url)
        .header("x-api-key", cfg.api_key.trim())
        .header("anthropic-version", ANTHROPIC_VERSION)
        .send()
        .await
        .map_err(|e| AppError::Network(format!("Не удалось подключиться к Anthropic: {e}")))?;
    if !resp.status().is_success() {
        let st = resp.status();
        return Err(map_provider_http_error(st, &resp.text().await.unwrap_or_default(), &url, &cfg.model));
    }
    let body: Value = resp.json().await.unwrap_or_else(|_| json!({}));
    let count = body.get("data").and_then(Value::as_array).map(Vec::len).unwrap_or(0);
    if count > 0 {
        Ok(format!("Подключение к Anthropic успешно проверено (доступно моделей: {count})"))
    } else {
        Ok(format!("Подключение к Anthropic ({base}) успешно проверено"))
    }
}
