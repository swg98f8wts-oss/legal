use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

use chrono::Utc;
use serde_json::Value;
use uuid::Uuid;

use crate::core::ai::cancel::CancelRx;
use crate::core::ai::config::{AiConfig, DEFAULT_GIGACHAT_SCOPE};
use crate::core::ai::providers::http::{map_provider_http_error, run_or_cancel};
use crate::core::AppError;

#[derive(Clone)]
struct CachedToken {
    access_token: String,
    expires_at_ms: i64,
}

static TOKEN_CACHE: OnceLock<Mutex<HashMap<String, CachedToken>>> = OnceLock::new();

fn cache_key(cfg: &AiConfig) -> String {
    let scope = if cfg.gigachat_scope.trim().is_empty() {
        DEFAULT_GIGACHAT_SCOPE
    } else {
        cfg.gigachat_scope.trim()
    };
    format!("{}|{}|{}", cfg.gigachat_oauth_url.trim(), scope, cfg.api_key.trim())
}

fn cache() -> &'static Mutex<HashMap<String, CachedToken>> {
    TOKEN_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

pub fn invalidate_token(cfg: &AiConfig) {
    if let Ok(mut map) = cache().lock() {
        map.remove(&cache_key(cfg));
    }
}

/// Returns a valid Bearer access token for Sber GigaChat (cached with 60s expiry margin).
/// If `gigachat_oauth_url` is blank, returns `api_key` directly (for proxy / pre-issued tokens).
pub async fn get_access_token(
    client: &reqwest::Client,
    cfg: &AiConfig,
    cancel_rx: &mut CancelRx,
) -> Result<String, AppError> {
    let auth_key = cfg.api_key.trim();
    if auth_key.is_empty() {
        return Err(AppError::Validation("Укажите Authorization Key (или токен) Сбер GigaChat в Настройках".into()));
    }
    let oauth_url = cfg.gigachat_oauth_url.trim();
    if oauth_url.is_empty() {
        return Ok(auth_key.to_string());
    }

    let key = cache_key(cfg);
    let now_ms = Utc::now().timestamp_millis();
    if let Ok(map) = cache().lock() {
        if let Some(entry) = map.get(&key) {
            if entry.expires_at_ms - 60_000 > now_ms {
                return Ok(entry.access_token.clone());
            }
        }
    }

    let scope = if cfg.gigachat_scope.trim().is_empty() {
        DEFAULT_GIGACHAT_SCOPE
    } else {
        cfg.gigachat_scope.trim()
    };
    let rquid = Uuid::new_v4().to_string();
    let basic_header = if auth_key.to_ascii_lowercase().starts_with("basic ") {
        auth_key.to_string()
    } else {
        format!("Basic {auth_key}")
    };

    let req = client
        .post(oauth_url)
        .header("Authorization", basic_header)
        .header("RqUID", rquid)
        .header("Accept", "application/json")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(format!("scope={scope}"));

    let resp = run_or_cancel(async {
        req.send().await.map_err(|e| {
            AppError::Network(format!(
                "Сбой OAuth-авторизации Сбер GigaChat (проверьте сертификат Минцифры или опцию TLS в Настройках): {e}"
            ))
        })
    }, cancel_rx).await?;

    if !resp.status().is_success() {
        let st = resp.status();
        return Err(map_provider_http_error(st, &resp.text().await.unwrap_or_default(), oauth_url, &cfg.model));
    }
    let parsed: Value = resp.json().await.map_err(|e| AppError::Network(format!("Некорректный JSON ответа OAuth GigaChat: {e}")))?;
    let token = parsed
        .get("access_token")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| AppError::Network("GigaChat OAuth не вернул access_token".into()))?
        .to_string();
    let expires_at_ms = parsed
        .get("expires_at")
        .and_then(Value::as_i64)
        .unwrap_or_else(|| Utc::now().timestamp_millis() + 25 * 60 * 1000);

    if let Ok(mut map) = cache().lock() {
        map.insert(key, CachedToken { access_token: token.clone(), expires_at_ms });
    }
    Ok(token)
}
