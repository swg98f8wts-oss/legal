use std::time::Duration;

use regex::Regex;
use serde_json::{json, Value};

use crate::core::AppError;

fn strip_html_tags(raw: &str) -> String {
    let without_tags = Regex::new(r"<[^>]+>")
        .map(|re| re.replace_all(raw, " ").into_owned())
        .unwrap_or_else(|_| raw.to_string());
    without_tags
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Ok(s), Some(v)) = (std::str::from_utf8(&bytes[i + 1..i + 3]), None::<u8>) {
                let _ = (s, v);
            }
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(if bytes[i] == b'+' { b' ' } else { bytes[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn decode_ddg_url(href: &str) -> String {
    if let Some(pos) = href.find("uddg=") {
        let encoded = &href[pos + 5..];
        let end = encoded.find('&').unwrap_or(encoded.len());
        let decoded = percent_decode(&encoded[..end]);
        if !decoded.is_empty() {
            return decoded;
        }
    }
    if href.starts_with("//") {
        format!("https:{href}")
    } else {
        href.to_string()
    }
}

/// Searches the live web via DuckDuckGo HTML endpoint (zero API key required)
/// and returns clean title/url/snippet items for the AI Agent.
pub async fn run_web_search(query: &str, limit: usize) -> Result<Value, AppError> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(json!({ "query": q, "items": [] }));
    }
    let lim = limit.clamp(1, 8);
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(15))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
        .build()
        .map_err(|e| AppError::Network(format!("Ошибка HTTP-клиента поиска: {e}")))?;

    let resp = client
        .get("https://html.duckduckgo.com/html/")
        .query(&[("q", q), ("kl", "ru-ru")])
        .send()
        .await
        .map_err(|e| AppError::Network(format!("Не удалось выполнить поиск в интернете: {e}")))?;

    let html = resp
        .text()
        .await
        .map_err(|e| AppError::Network(format!("Ошибка чтения результатов поиска: {e}")))?;

    let link_re = Regex::new(r#"(?s)<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)</a>"#)
        .map_err(|e| AppError::Internal(e.to_string()))?;
    let snip_re = Regex::new(r#"(?s)<a[^>]*class="result__snippet"[^>]*>(.*?)</a>|<div[^>]*class="result__snippet"[^>]*>(.*?)</div>"#)
        .map_err(|e| AppError::Internal(e.to_string()))?;

    let snippets: Vec<String> = snip_re
        .captures_iter(&html)
        .map(|c| {
            let s = c.get(1).or_else(|| c.get(2)).map(|m| m.as_str()).unwrap_or("");
            strip_html_tags(s)
        })
        .collect();

    let mut items = Vec::new();
    for (idx, cap) in link_re.captures_iter(&html).take(lim).enumerate() {
        let raw_href = cap.get(1).map(|m| m.as_str()).unwrap_or("");
        let title = strip_html_tags(cap.get(2).map(|m| m.as_str()).unwrap_or(""));
        let url = decode_ddg_url(raw_href);
        if title.is_empty() || url.is_empty() {
            continue;
        }
        let snippet = snippets.get(idx).cloned().unwrap_or_default();
        items.push(json!({ "title": title, "url": url, "snippet": snippet }));
    }

    Ok(json!({ "query": q, "items": items }))
}
