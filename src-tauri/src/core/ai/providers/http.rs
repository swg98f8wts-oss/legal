use std::time::Duration;

use serde_json::Value;

use crate::core::ai::cancel::{is_cancelled, CancelRx};
use crate::core::AppError;

pub const AI_CONNECT_TIMEOUT_SECS: u64 = 12;
pub const AI_READ_TIMEOUT_SECS: u64 = 90;
pub const AI_PING_TIMEOUT_SECS: u64 = 20;

/// Builds a streaming HTTP client using rustls + OS native root certificates (incl. Mintsifra CA on Windows).
pub fn build_provider_http_client(allow_insecure_tls: bool, total_timeout: Option<Duration>) -> Result<reqwest::Client, AppError> {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(AI_CONNECT_TIMEOUT_SECS))
        .read_timeout(Duration::from_secs(AI_READ_TIMEOUT_SECS));
    if let Some(t) = total_timeout {
        builder = builder.timeout(t);
    }
    if allow_insecure_tls {
        builder = builder.danger_accept_invalid_certs(true);
    }
    builder
        .build()
        .map_err(|e| AppError::Network(format!("Не удалось создать HTTP-клиент ИИ: {e}")))
}

pub fn extract_host(url: &str) -> String {
    let stripped = url.trim().trim_start_matches("https://").trim_start_matches("http://");
    stripped.split('/').next().unwrap_or("").to_string()
}

pub fn extract_provider_error_detail(body: &str) -> String {
    if let Ok(v) = serde_json::from_str::<Value>(body.trim()) {
        let msg = v
            .pointer("/error/message")
            .or_else(|| v.pointer("/0/error/message"))
            .or_else(|| v.pointer("/message"))
            .or_else(|| v.pointer("/detail"))
            .and_then(Value::as_str);
        if let Some(m) = msg.map(str::trim).filter(|s| !s.is_empty()) {
            return m.chars().take(260).collect();
        }
    }
    body.trim().chars().take(260).collect()
}

pub fn is_permanent_zero_quota(body: &str) -> bool {
    let lower = body.to_ascii_lowercase();
    lower.contains("limit: 0") || lower.contains("insufficient_quota") || lower.contains("billing")
}

pub fn parse_retry_after_secs(header_val: Option<&str>, attempt: usize) -> u64 {
    if let Some(raw) = header_val.map(str::trim) {
        if let Ok(sec) = raw.parse::<u64>() {
            return sec.clamp(1, 10);
        }
    }
    if attempt == 0 { 2 } else { 5 }
}

pub fn map_provider_http_error(
    status: reqwest::StatusCode,
    body: &str,
    url: &str,
    model: &str,
) -> AppError {
    let code = status.as_u16();
    let host = extract_host(url);
    let ctx = if !host.is_empty() && !model.trim().is_empty() {
        format!(" [{host} / {}]", model.trim())
    } else if !host.is_empty() {
        format!(" [{host}]")
    } else {
        String::new()
    };
    let detail = extract_provider_error_detail(body);
    let suffix = if detail.is_empty() { String::new() } else { format!(" — {detail}") };
    match code {
        401 | 403 => AppError::Network(format!(
            "Ошибка авторизации ИИ-провайдера (HTTP {code}){ctx}: проверьте API-ключ в Настройках{suffix}"
        )),
        429 => AppError::Network(format!(
            "Превышен лимит запросов к ИИ-провайдеру (HTTP 429){ctx}{suffix}"
        )),
        500..=599 => AppError::Network(format!(
            "Сервер ИИ-провайдера временно недоступен (HTTP {code}){ctx}{suffix}"
        )),
        _ => AppError::Network(format!(
            "ИИ-провайдер вернул HTTP {code}{ctx}: {}",
            body.trim().chars().take(420).collect::<String>()
        )),
    }
}

async fn wait_cancelled(cancel_rx: &mut CancelRx) {
    if is_cancelled(cancel_rx) {
        return;
    }
    while cancel_rx.changed().await.is_ok() {
        if is_cancelled(cancel_rx) {
            return;
        }
    }
    std::future::pending::<()>().await;
}

/// Awaits `duration`, immediately returning `AppError::Cancelled` if `cancel_rx` triggers.
pub async fn sleep_or_cancel(duration: Duration, cancel_rx: &mut CancelRx) -> Result<(), AppError> {
    tokio::select! {
        biased;
        _ = wait_cancelled(cancel_rx) => Err(AppError::Cancelled("Генерация остановлена пользователем".into())),
        _ = tokio::time::sleep(duration) => Ok(()),
    }
}

/// Runs an async future and aborts immediately if `cancel_rx` signals cancellation.
pub async fn run_or_cancel<T, Fut>(fut: Fut, cancel_rx: &mut CancelRx) -> Result<T, AppError>
where
    Fut: std::future::Future<Output = Result<T, AppError>>,
{
    tokio::select! {
        biased;
        _ = wait_cancelled(cancel_rx) => Err(AppError::Cancelled("Генерация остановлена пользователем".into())),
        res = fut => res,
    }
}
