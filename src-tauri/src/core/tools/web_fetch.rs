use std::net::IpAddr;
use std::time::Duration;

use futures_util::StreamExt;
use regex::Regex;
use serde_json::{json, Value};

use crate::core::AppError;

const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;
const MAX_REDIRECT_HOPS: usize = 5;
const DEFAULT_MAX_CHARS: usize = 10_000;
const HARD_MAX_CHARS: usize = 12_000;

fn is_forbidden_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_broadcast()
                || v4.is_documentation()
                || v4.is_unspecified()
                || (v4.octets()[0] == 100 && (v4.octets()[1] & 0xC0) == 64)
        }
        IpAddr::V6(v6) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                return is_forbidden_ip(IpAddr::V4(v4));
            }
            v6.is_loopback()
                || v6.is_unspecified()
                || (v6.segments()[0] & 0xfe00) == 0xfc00
                || (v6.segments()[0] & 0xffc0) == 0xfe80
        }
    }
}

/// Validates that `raw_url` uses `http://` or `https://` and does not target localhost / private SSRF hosts.
pub fn validate_public_url(raw_url: &str) -> Result<reqwest::Url, AppError> {
    let trimmed = raw_url.trim();
    let parsed = reqwest::Url::parse(trimmed)
        .map_err(|_| AppError::Validation("Некорректный URL страницы".into()))?;
    match parsed.scheme() {
        "http" | "https" => {}
        other => {
            return Err(AppError::Validation(format!(
                "Недопустимая схема URL «{other}» (разрешены только http/https)"
            )))
        }
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| AppError::Validation("URL не содержит имени хоста".into()))?
        .trim_matches(['[', ']'])
        .to_ascii_lowercase();
    if host.is_empty()
        || host == "localhost"
        || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal")
    {
        return Err(AppError::Validation("Доступ к локальным адресам запрещён".into()));
    }
    if let Ok(ip) = host.parse::<IpAddr>() {
        if is_forbidden_ip(ip) {
            return Err(AppError::Validation("Доступ к приватным/локальным IP-адресам запрещён".into()));
        }
    }
    Ok(parsed)
}

fn decode_html_entities(s: &str) -> String {
    let base = s
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
        .replace("&laquo;", "«")
        .replace("&raquo;", "»")
        .replace("&mdash;", "—")
        .replace("&ndash;", "–")
        .replace("&lt;", "<")
        .replace("&gt;", ">");
    if let Ok(num_re) = Regex::new(r"&#(\d+);") {
        num_re
            .replace_all(&base, |caps: &regex::Captures<'_>| {
                caps.get(1)
                    .and_then(|m| m.as_str().parse::<u32>().ok())
                    .and_then(char::from_u32)
                    .map(|c| c.to_string())
                    .unwrap_or_default()
            })
            .into_owned()
    } else {
        base
    }
}

pub fn extract_clean_html_text(html: &str) -> (String, String) {
    let title = Regex::new(r"(?is)<title[^>]*>(.*?)</title>")
        .ok()
        .and_then(|re| re.captures(html))
        .and_then(|c| c.get(1))
        .map(|m| decode_html_entities(m.as_str()).split_whitespace().collect::<Vec<_>>().join(" "))
        .unwrap_or_default();

    let mut cleaned = html.to_string();
    for pat in [
        r"(?is)<script[^>]*>.*?</script>",
        r"(?is)<style[^>]*>.*?</style>",
        r"(?is)<noscript[^>]*>.*?</noscript>",
        r"(?is)<nav[^>]*>.*?</nav>",
        r"(?is)<footer[^>]*>.*?</footer>",
        r"(?is)<svg[^>]*>.*?</svg>",
    ] {
        if let Ok(re) = Regex::new(pat) {
            cleaned = re.replace_all(&cleaned, " ").into_owned();
        }
    }
    if let Ok(tag_re) = Regex::new(r"(?s)<[^>]+>") {
        cleaned = tag_re.replace_all(&cleaned, " ").into_owned();
    }
    let text = decode_html_entities(&cleaned)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    (title, text)
}

async fn validate_url_and_dns(raw_url: &str) -> Result<reqwest::Url, AppError> {
    let parsed = validate_public_url(raw_url)?;
    if let Some(host) = parsed.host_str() {
        let port = parsed.port_or_known_default().unwrap_or(80);
        if let Ok(addrs) = tokio::net::lookup_host((host, port)).await {
            for addr in addrs {
                if is_forbidden_ip(addr.ip()) {
                    return Err(AppError::Validation("Домен разрешается в приватный/локальный IP-адрес".into()));
                }
            }
        }
    }
    Ok(parsed)
}

/// Safely fetches a public web page (validating every redirect hop & bounding memory to 2 MB)
/// and returns cleaned plain text for the AI Agent.
pub async fn run_fetch_webpage(url: &str, max_chars: usize) -> Result<Value, AppError> {
    let mut current_url = validate_url_and_dns(url).await?;
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(12))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .build()
        .map_err(|e| AppError::Network(format!("HTTP-клиент чтения страницы: {e}")))?;

    let mut final_resp = None;
    for _hop in 0..=MAX_REDIRECT_HOPS {
        let resp = client
            .get(current_url.as_str())
            .header("Accept", "text/html,application/xhtml+xml,text/plain,application/json;q=0.9")
            .header("Accept-Language", "ru-RU,ru;q=0.9,en;q=0.5")
            .send()
            .await
            .map_err(|e| AppError::Network(format!("Не удалось загрузить страницу: {e}")))?;

        if resp.status().is_redirection() {
            let Some(loc) = resp.headers().get("location").and_then(|v| v.to_str().ok()) else {
                return Err(AppError::Network("Некорректный редирект без заголовка Location".into()));
            };
            let next = current_url
                .join(loc)
                .map_err(|_| AppError::Validation("Некорректный URL редиректа".into()))?;
            current_url = validate_url_and_dns(next.as_str()).await?;
            continue;
        }
        final_resp = Some(resp);
        break;
    }

    let resp = final_resp.ok_or_else(|| AppError::Network("Слишком много редиректов при загрузке страницы".into()))?;
    let final_url = current_url.to_string();
    if !resp.status().is_success() {
        return Err(AppError::Network(format!("Страница вернула HTTP {}", resp.status().as_u16())));
    }
    let content_type = resp
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("text/html")
        .to_ascii_lowercase();
    if !(content_type.contains("text/") || content_type.contains("json") || content_type.contains("xml")) {
        return Err(AppError::Validation(format!("Неподдерживаемый тип контента страницы: {content_type}")));
    }

    let mut raw_bytes = Vec::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let piece = chunk.map_err(|e| AppError::Network(format!("Ошибка чтения тела страницы: {e}")))?;
        let remaining = MAX_BODY_BYTES.saturating_sub(raw_bytes.len());
        if remaining == 0 {
            break;
        }
        let take = piece.len().min(remaining);
        raw_bytes.extend_from_slice(&piece[..take]);
        if raw_bytes.len() >= MAX_BODY_BYTES {
            break;
        }
    }
    let body = String::from_utf8_lossy(&raw_bytes);

    let (title, full_text) = if content_type.contains("html") {
        extract_clean_html_text(&body)
    } else {
        (String::new(), body.trim().to_string())
    };
    let limit = if max_chars == 0 { DEFAULT_MAX_CHARS } else { max_chars.clamp(500, HARD_MAX_CHARS) };
    let truncated = full_text.chars().count() > limit;
    let text: String = full_text.chars().take(limit).collect();

    Ok(json!({ "url": final_url, "title": title, "text": text, "truncated": truncated }))
}
