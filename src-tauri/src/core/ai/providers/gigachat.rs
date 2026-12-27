use std::time::Duration;

use base64::Engine;
use futures_util::StreamExt;
use reqwest::multipart::{Form, Part};
use serde_json::{json, Value};

use crate::core::ai::cancel::{never_cancel_rx, CancelRx};
use crate::core::ai::config::AiConfig;
use crate::core::ai::providers::gigachat_auth::{get_access_token, invalidate_token};
use crate::core::ai::providers::gigachat_wire::{
    encode_gigachat_functions, encode_gigachat_messages, parse_non_stream_gigachat,
    GigaSseAccumulator,
};
use crate::core::ai::providers::http::{
    build_provider_http_client, is_permanent_zero_quota, map_provider_http_error,
    parse_retry_after_secs, run_or_cancel, sleep_or_cancel, AI_PING_TIMEOUT_SECS,
};
use crate::core::ai::types::{
    CanonicalPart, ProviderRequest, ProviderResponse, ProviderStreamEvent,
};
use crate::core::AppError;

const DEFAULT_GIGACHAT_BASE: &str = "https://api.giga.chat/v1";

fn gigachat_base(cfg: &AiConfig) -> &str {
    let b = cfg.base_url.trim().trim_end_matches('/');
    if b.is_empty() { DEFAULT_GIGACHAT_BASE } else { b }
}

enum UploadResult<T> {
    Ok(T),
    Unauthorized,
}

async fn upload_image_attachment(
    client: &reqwest::Client,
    base: &str,
    token: &str,
    mime: &str,
    data_b64: &str,
    cancel_rx: &mut CancelRx,
) -> Result<UploadResult<String>, AppError> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_b64.trim())
        .map_err(|e| AppError::Validation(format!("Некорректное изображение base64: {e}")))?;
    let ext = match mime {
        "image/jpeg" | "image/jpg" => "jpg",
        "image/webp" => "webp",
        _ => "png",
    };
    let part = Part::bytes(bytes)
        .file_name(format!("scan.{ext}"))
        .mime_str(mime)
        .map_err(|e| AppError::Validation(format!("Некорректный MIME изображения: {e}")))?;
    let form = Form::new().text("purpose", "general").part("file", part);
    let url = format!("{base}/files");
    let req = client.post(&url).bearer_auth(token).multipart(form);
    let resp = run_or_cancel(async {
        req.send().await.map_err(|e| AppError::Network(format!("Ошибка загрузки изображения в GigaChat: {e}")))
    }, cancel_rx).await?;
    if resp.status().as_u16() == 401 {
        return Ok(UploadResult::Unauthorized);
    }
    if !resp.status().is_success() {
        let st = resp.status();
        return Err(map_provider_http_error(st, &resp.text().await.unwrap_or_default(), &url, "GigaChat"));
    }
    let parsed: Value = resp.json().await.map_err(|e| AppError::Network(format!("Некорректный ответ /files GigaChat: {e}")))?;
    let id = parsed
        .get("id")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| AppError::Network("GigaChat /files не вернул id загруженного изображения".into()))?;
    Ok(UploadResult::Ok(id))
}

async fn upload_all_images(
    client: &reqwest::Client,
    base: &str,
    token: &str,
    req: &ProviderRequest,
    cancel_rx: &mut CancelRx,
) -> Result<UploadResult<Vec<(usize, Vec<String>)>>, AppError> {
    let mut mapped = Vec::new();
    for (idx, msg) in req.messages.iter().enumerate() {
        let mut ids = Vec::new();
        for p in &msg.parts {
            if let CanonicalPart::ImageBase64 { mime, data } = p {
                match upload_image_attachment(client, base, token, mime, data, cancel_rx).await? {
                    UploadResult::Ok(fid) => ids.push(fid),
                    UploadResult::Unauthorized => return Ok(UploadResult::Unauthorized),
                }
            }
        }
        if !ids.is_empty() {
            mapped.push((idx, ids));
        }
    }
    Ok(UploadResult::Ok(mapped))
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
    let model = cfg.model.trim();
    if model.is_empty() {
        return Err(AppError::Validation("Укажите модель Сбер GigaChat (например, GigaChat-2-Max)".into()));
    }
    let base = gigachat_base(cfg);
    let endpoint = format!("{base}/chat/completions");
    let client = build_provider_http_client(cfg.allow_insecure_tls, None)?;
    let mut refreshed_after_401 = false;

    for attempt in 0..4usize {
        let token = get_access_token(&client, cfg, &mut cancel_rx).await?;
        let attachments = match upload_all_images(&client, base, &token, req, &mut cancel_rx).await? {
            UploadResult::Ok(a) => a,
            UploadResult::Unauthorized => {
                if !refreshed_after_401 && !cfg.gigachat_oauth_url.trim().is_empty() {
                    refreshed_after_401 = true;
                    invalidate_token(cfg);
                    continue;
                }
                return Err(map_provider_http_error(reqwest::StatusCode::UNAUTHORIZED, "{}", &format!("{base}/files"), model));
            }
        };
        let wire_msgs = encode_gigachat_messages(&req.system, &req.messages, &attachments);

        let mut body = json!({
            "model": model,
            "messages": wire_msgs,
            "stream": req.stream
        });
        if !req.tools.is_empty() {
            body["functions"] = Value::Array(encode_gigachat_functions(&req.tools));
            body["function_call"] = json!("auto");
        }
        if let Some(t) = req.temperature { body["temperature"] = json!(t); }
        if let Some(rp) = req.repetition_penalty { body["repetition_penalty"] = json!(rp); }
        if let Some(m) = req.max_tokens { body["max_tokens"] = json!(m); }

        let http_req = client
            .post(&endpoint)
            .bearer_auth(&token)
            .header("Accept", if req.stream { "text/event-stream" } else { "application/json" })
            .json(&body);

        let resp = run_or_cancel(async {
            http_req.send().await.map_err(|e| AppError::Network(format!("Сбой соединения со Сбер GigaChat: {e}")))
        }, &mut cancel_rx).await?;

        if resp.status().as_u16() == 401 && !refreshed_after_401 && !cfg.gigachat_oauth_url.trim().is_empty() {
            refreshed_after_401 = true;
            invalidate_token(cfg);
            continue;
        }
        if resp.status().as_u16() == 429 {
            let hdr = resp.headers().get("retry-after").and_then(|v| v.to_str().ok()).map(str::to_string);
            let err_body = resp.text().await.unwrap_or_default();
            if attempt < 2 && !is_permanent_zero_quota(&err_body) {
                let wait = parse_retry_after_secs(hdr.as_deref(), attempt);
                emit(ProviderStreamEvent::ThinkingDelta(format!("Лимит GigaChat (HTTP 429), повтор через {wait} с...\n")));
                sleep_or_cancel(Duration::from_secs(wait), &mut cancel_rx).await?;
                continue;
            }
            return Err(map_provider_http_error(reqwest::StatusCode::TOO_MANY_REQUESTS, &err_body, &endpoint, model));
        }
        if !resp.status().is_success() {
            let st = resp.status();
            return Err(map_provider_http_error(st, &resp.text().await.unwrap_or_default(), &endpoint, model));
        }
        if !req.stream {
            let parsed: Value = resp.json().await.map_err(|e| AppError::Network(format!("Некорректный JSON GigaChat: {e}")))?;
            return Ok(parse_non_stream_gigachat(&parsed, &mut emit));
        }

        let (mut acc, mut stream) = (GigaSseAccumulator::default(), resp.bytes_stream());
        while let Some(chunk) = run_or_cancel(async { Ok(stream.next().await) }, &mut cancel_rx).await? {
            let bytes = chunk.map_err(|e| AppError::Network(format!("Обрыв SSE-потока GigaChat: {e}")))?;
            acc.push_bytes(&bytes, &mut emit);
        }
        acc.finish(&mut emit);
        return Ok(acc.into_response());
    }
    Err(AppError::Network("Превышен лимит повторных попыток к Сбер GigaChat".into()))
}

pub async fn test_connection(cfg: &AiConfig) -> Result<String, AppError> {
    let base = gigachat_base(cfg);
    let client = build_provider_http_client(cfg.allow_insecure_tls, Some(Duration::from_secs(AI_PING_TIMEOUT_SECS)))?;
    let mut rx = never_cancel_rx();
    let token = get_access_token(&client, cfg, &mut rx).await?;
    let url = format!("{base}/models");
    let resp = client
        .get(&url)
        .bearer_auth(&token)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| AppError::Network(format!("Не удалось подключиться к Сбер GigaChat: {e}")))?;
    if !resp.status().is_success() {
        let st = resp.status();
        return Err(map_provider_http_error(st, &resp.text().await.unwrap_or_default(), &url, &cfg.model));
    }
    let body: Value = resp.json().await.unwrap_or_else(|_| json!({}));
    let count = body.get("data").and_then(Value::as_array).map(Vec::len).unwrap_or(0);
    if count > 0 {
        Ok(format!("Подключение к Сбер GigaChat успешно проверено (доступно моделей: {count})"))
    } else {
        Ok(format!("Подключение к Сбер GigaChat ({base}) успешно проверено"))
    }
}
