use std::time::Duration;

use futures_util::StreamExt;
use serde_json::{json, Value};

use crate::core::ai::cancel::CancelRx;
use crate::core::ai::config::AiConfig;
use crate::core::ai::providers::gemini_wire::{
    apply_gemini_candidate_parts, convert_tools_to_gemini, encode_gemini_contents,
    normalize_gemini_v1beta_base, ThinkStreamSplitter,
};
use crate::core::ai::providers::http::{
    build_provider_http_client, is_permanent_zero_quota, map_provider_http_error,
    parse_retry_after_secs, run_or_cancel, sleep_or_cancel, AI_PING_TIMEOUT_SECS,
};
use crate::core::ai::types::{
    CanonicalPart, ProviderRequest, ProviderResponse, ProviderStreamEvent,
};
use crate::core::AppError;

fn merge_adjacent_text_parts(parts: Vec<CanonicalPart>) -> Vec<CanonicalPart> {
    let mut out: Vec<CanonicalPart> = Vec::with_capacity(parts.len());
    for p in parts {
        match (out.last_mut(), p) {
            (Some(CanonicalPart::Text { text: prev }), CanonicalPart::Text { text }) => {
                prev.push_str(&text);
            }
            (
                Some(CanonicalPart::Thinking { text: prev, signature: prev_sig }),
                CanonicalPart::Thinking { text, signature },
            ) if prev_sig.is_none() && signature.is_none() => {
                prev.push_str(&text);
            }
            (_, other) => out.push(other),
        }
    }
    out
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
    let clean_model = cfg.model.trim().strip_prefix("models/").unwrap_or(cfg.model.trim());
    if clean_model.is_empty() {
        return Err(AppError::Validation("Укажите модель Google Gemini (например, gemini-2.5-flash)".into()));
    }
    let v1beta = normalize_gemini_v1beta_base(&cfg.base_url);
    let url = if req.stream {
        format!("{v1beta}/models/{clean_model}:streamGenerateContent?alt=sse")
    } else {
        format!("{v1beta}/models/{clean_model}:generateContent")
    };

    let mut body = json!({
        "contents": encode_gemini_contents(&req.messages)
    });
    if !req.system.trim().is_empty() {
        body["systemInstruction"] = json!({ "parts": [{ "text": req.system.trim() }] });
    }
    if !req.tools.is_empty() {
        body["tools"] = convert_tools_to_gemini(&req.tools);
    }
    if req.temperature.is_some() || req.max_tokens.is_some() {
        let mut gcfg = serde_json::Map::new();
        if let Some(t) = req.temperature { gcfg.insert("temperature".into(), json!(t)); }
        if let Some(m) = req.max_tokens { gcfg.insert("maxOutputTokens".into(), json!(m)); }
        body["generationConfig"] = Value::Object(gcfg);
    }

    let client = build_provider_http_client(cfg.allow_insecure_tls, None)?;
    for attempt in 0..3usize {
        let http_req = client
            .post(&url)
            .header("x-goog-api-key", cfg.api_key.trim())
            .json(&body);
        let resp = run_or_cancel(async {
            http_req.send().await.map_err(|e| AppError::Network(format!("Сбой соединения с Gemini API: {e}")))
        }, &mut cancel_rx).await?;

        if resp.status().as_u16() == 429 {
            let hdr = resp.headers().get("retry-after").and_then(|v| v.to_str().ok()).map(str::to_string);
            let err_body = resp.text().await.unwrap_or_default();
            if attempt < 2 && !is_permanent_zero_quota(&err_body) {
                let wait = parse_retry_after_secs(hdr.as_deref(), attempt);
                emit(ProviderStreamEvent::ThinkingDelta(format!("Лимит Gemini (HTTP 429), повтор через {wait} с...\n")));
                sleep_or_cancel(Duration::from_secs(wait), &mut cancel_rx).await?;
                continue;
            }
            return Err(map_provider_http_error(reqwest::StatusCode::TOO_MANY_REQUESTS, &err_body, &url, clean_model));
        }
        if !resp.status().is_success() {
            let st = resp.status();
            return Err(map_provider_http_error(st, &resp.text().await.unwrap_or_default(), &url, clean_model));
        }

        let mut parts = Vec::new();
        let mut call_counter = 0usize;
        let mut finish_reason = None;
        let mut splitter = ThinkStreamSplitter::default();

        if !req.stream {
            let parsed: Value = resp.json().await.map_err(|e| AppError::Network(format!("Некорректный JSON Gemini: {e}")))?;
            if let Some(fr) = parsed.pointer("/candidates/0/finishReason").and_then(Value::as_str) {
                finish_reason = Some(fr.to_string());
            }
            let content = parsed.pointer("/candidates/0/content")
                .ok_or_else(|| AppError::Network("Gemini вернул пустой ответ без candidates[0].content".into()))?;
            apply_gemini_candidate_parts(content, &mut parts, &mut call_counter, &mut splitter, &mut emit);
            splitter.finish(&mut parts, &mut emit);
            return Ok(ProviderResponse { parts: merge_adjacent_text_parts(parts), finish_reason });
        }

        let mut buf: Vec<u8> = Vec::new();
        let mut stream = resp.bytes_stream();
        while let Some(chunk) = run_or_cancel(async { Ok(stream.next().await) }, &mut cancel_rx).await? {
            let bytes = chunk.map_err(|e| AppError::Network(format!("Обрыв SSE-потока Gemini: {e}")))?;
            buf.extend_from_slice(&bytes);
            while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
                let mut raw: Vec<u8> = buf.drain(..=pos).collect();
                raw.pop();
                if raw.last() == Some(&b'\r') { raw.pop(); }
                process_gemini_sse_line(&raw, &mut parts, &mut call_counter, &mut finish_reason, &mut splitter, &mut emit);
            }
        }
        if !buf.is_empty() {
            process_gemini_sse_line(&buf, &mut parts, &mut call_counter, &mut finish_reason, &mut splitter, &mut emit);
        }
        splitter.finish(&mut parts, &mut emit);
        return Ok(ProviderResponse { parts: merge_adjacent_text_parts(parts), finish_reason });
    }
    Err(AppError::Network("Превышен лимит повторных попыток к Gemini API (HTTP 429)".into()))
}

fn process_gemini_sse_line<F>(
    raw: &[u8],
    parts: &mut Vec<CanonicalPart>,
    call_counter: &mut usize,
    finish_reason: &mut Option<String>,
    splitter: &mut ThinkStreamSplitter,
    emit: &mut F,
) where
    F: FnMut(ProviderStreamEvent),
{
    let line = String::from_utf8_lossy(raw);
    let Some(data) = line.trim().strip_prefix("data:").map(str::trim) else {
        return;
    };
    if data.is_empty() || data == "[DONE]" {
        return;
    }
    if let Ok(parsed) = serde_json::from_str::<Value>(data) {
        if let Some(fr) = parsed.pointer("/candidates/0/finishReason").and_then(Value::as_str) {
            *finish_reason = Some(fr.to_string());
        }
        if let Some(content) = parsed.pointer("/candidates/0/content") {
            apply_gemini_candidate_parts(content, parts, call_counter, splitter, emit);
        }
    }
}

pub async fn test_connection(cfg: &AiConfig) -> Result<String, AppError> {
    if cfg.api_key.trim().is_empty() {
        return Err(AppError::Validation("Укажите API-ключ Google Gemini".into()));
    }
    let v1beta = normalize_gemini_v1beta_base(&cfg.base_url);
    let url = format!("{v1beta}/models");
    let client = build_provider_http_client(cfg.allow_insecure_tls, Some(Duration::from_secs(AI_PING_TIMEOUT_SECS)))?;
    let resp = client
        .get(&url)
        .header("x-goog-api-key", cfg.api_key.trim())
        .send()
        .await
        .map_err(|e| AppError::Network(format!("Не удалось подключиться к Google Gemini: {e}")))?;
    if !resp.status().is_success() {
        let st = resp.status();
        return Err(map_provider_http_error(st, &resp.text().await.unwrap_or_default(), &url, &cfg.model));
    }
    let body: Value = resp.json().await.unwrap_or_else(|_| json!({}));
    let count = body.get("models").and_then(Value::as_array).map(Vec::len).unwrap_or(0);
    if count > 0 {
        Ok(format!("Подключение к Google Gemini успешно проверено (доступно моделей: {count})"))
    } else {
        Ok("Подключение к Google Gemini успешно проверено".into())
    }
}
