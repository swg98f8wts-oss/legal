use std::time::Duration;

use regex::Regex;
use serde_json::{json, Value};

use crate::core::ai::config::{WebSearchConfig, WebSearchProvider};
use crate::core::pravo_client::{build_pravo_client, default_pravo_http_config, parse_pravo_response, PRAVO_API_BASE};
use crate::core::tools::web_search_apis::{run_configured_search_api, WebSearchItem};
use crate::core::AppError;

const BROWSER_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

fn strip_html_tags(raw: &str) -> String {
    let without_tags = Regex::new(r"(?s)<[^>]+>")
        .map(|re| re.replace_all(raw, " ").into_owned())
        .unwrap_or_else(|_| raw.to_string());
    without_tags
        .replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'")
        .replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">")
        .split_whitespace().collect::<Vec<_>>().join(" ")
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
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
        if !decoded.is_empty() { return decoded; }
    }
    if href.starts_with("//") { format!("https:{href}") } else { href.to_string() }
}

/// Strictly validates DuckDuckGo HTTP status and anti-bot markers (never silently returns empty Ok on 202/captcha).
pub fn parse_ddg_response(status: u16, html: &str, limit: usize) -> Result<Vec<WebSearchItem>, AppError> {
    if status != 200 {
        return Err(AppError::Network(format!("DuckDuckGo отклонил запрос (HTTP {status})")));
    }
    let lower = html.to_ascii_lowercase();
    if lower.contains("anomaly-modal") || lower.contains("bots use duckduckgo") || lower.contains("please complete the following challenge") {
        return Err(AppError::Network("DuckDuckGo запросил антибот-проверку".into()));
    }
    let link_re = Regex::new(r#"(?is)<a[^>]*class="[^"]*(?:result__a|result-link)[^"]*"[^>]*href="([^"]+)"[^>]*>(.*?)</a>"#)
        .map_err(|e| AppError::Internal(e.to_string()))?;
    let snip_re = Regex::new(r#"(?is)<(?:a|div|td)[^>]*class="[^"]*(?:result__snippet|result-snippet)[^"]*"[^>]*>(.*?)</(?:a|div|td)>"#)
        .map_err(|e| AppError::Internal(e.to_string()))?;

    let snippets: Vec<String> = snip_re.captures_iter(html).filter_map(|c| c.get(1)).map(|m| strip_html_tags(m.as_str())).collect();
    let mut items = Vec::new();
    for (idx, cap) in link_re.captures_iter(html).take(limit).enumerate() {
        let url = decode_ddg_url(cap.get(1).map(|m| m.as_str()).unwrap_or(""));
        let title = strip_html_tags(cap.get(2).map(|m| m.as_str()).unwrap_or(""));
        if title.is_empty() || url.is_empty() { continue; }
        items.push(WebSearchItem { title, url, snippet: snippets.get(idx).cloned().unwrap_or_default(), source: "duckduckgo".into() });
    }
    Ok(items)
}

pub async fn run_search_pravo_live(query: &str, limit: usize) -> Result<Vec<WebSearchItem>, AppError> {
    let q = query.trim();
    if q.is_empty() { return Ok(Vec::new()); }
    let client = build_pravo_client(&default_pravo_http_config())?;
    let resp = client.get(PRAVO_API_BASE).query(&[("Name", q)]).send().await
        .map_err(|e| AppError::Network(format!("Ошибка pravo.gov.ru: {e}")))?;
    if !resp.status().is_success() {
        return Err(AppError::Network(format!("pravo.gov.ru вернул HTTP {}", resp.status().as_u16())));
    }
    let body = resp.text().await.map_err(|e| AppError::Network(format!("Чтение pravo.gov.ru: {e}")))?;
    let parsed = parse_pravo_response(&body)?;
    Ok(parsed.into_iter().take(limit).map(|p| WebSearchItem {
        title: p.title,
        url: p.source_url,
        snippet: format!("{} ({}, № {}) {}", p.authority, p.publish_date, p.eo_number, p.summary).trim().to_string(),
        source: "pravo.gov.ru".into(),
    }).collect())
}

async fn run_wikipedia_ru_search(client: &reqwest::Client, query: &str, limit: usize) -> Result<Vec<WebSearchItem>, AppError> {
    let resp = client.get("https://ru.wikipedia.org/w/api.php")
        .query(&[("action", "query"), ("list", "search"), ("format", "json"), ("utf8", "1"), ("srlimit", &limit.to_string()), ("srsearch", query)])
        .send().await.map_err(|e| AppError::Network(format!("Ошибка Wikipedia API: {e}")))?;
    if !resp.status().is_success() {
        return Err(AppError::Network(format!("Wikipedia API вернул HTTP {}", resp.status().as_u16())));
    }
    let val: Value = resp.json().await.map_err(|e| AppError::Network(format!("JSON Wikipedia: {e}")))?;
    Ok(val.pointer("/query/search").and_then(Value::as_array).into_iter().flatten().take(limit).filter_map(|r| {
        let title = r.get("title").and_then(Value::as_str)?.trim().to_string();
        let pageid = r.get("pageid").and_then(Value::as_u64)?;
        let snippet = strip_html_tags(r.get("snippet").and_then(Value::as_str).unwrap_or(""));
        Some(WebSearchItem { title, url: format!("https://ru.wikipedia.org/?curid={pageid}"), snippet, source: "wikipedia".into() })
    }).collect())
}

async fn run_ddg_builtin(client: &reqwest::Client, query: &str, limit: usize) -> Result<Vec<WebSearchItem>, AppError> {
    for (url, is_post) in [("https://lite.duckduckgo.com/lite/", true), ("https://html.duckduckgo.com/html/", false)] {
        let req = if is_post {
            client.post(url).header("Accept-Language", "ru-RU,ru;q=0.9").form(&[("q", query), ("kl", "ru-ru")])
        } else {
            client.get(url).header("Accept-Language", "ru-RU,ru;q=0.9").query(&[("q", query), ("kl", "ru-ru")])
        };
        if let Ok(resp) = req.send().await {
            let status = resp.status().as_u16();
            if let Ok(html) = resp.text().await {
                if let Ok(items) = parse_ddg_response(status, &html, limit) {
                    if !items.is_empty() { return Ok(items); }
                }
            }
        }
    }
    Err(AppError::Network("DuckDuckGo временно ограничил автоматические запросы с этого IP".into()))
}

fn looks_like_legal_rf_query(q: &str) -> bool {
    let low = q.to_lowercase();
    ["фз", "закон", "кодекс", "гк ", "нк ", "ук ", "тк ", "апк", "гпк", "постановлен", "приказ", "указ", "суд", "пошлин", "ставк", "рф"]
        .iter().any(|k| low.contains(k))
}

/// Hybrid web search: uses configured Search API (Tavily/Serper/Brave/Yandex) if set,
/// and falls back cleanly to the zero-key builtin chain (`pravo.gov.ru` + DDG Lite/HTML + Wikipedia RU).
pub async fn run_hybrid_web_search(
    cfg: &WebSearchConfig,
    query: &str,
    limit: usize,
    deep: bool,
    strict_test: bool,
) -> Result<Value, AppError> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(json!({ "query": q, "provider_used": "none", "items": [], "warnings": [] }));
    }
    let lim = limit.clamp(1, 8);
    let mut warnings: Vec<String> = Vec::new();

    if cfg.mode != WebSearchProvider::Builtin {
        match run_configured_search_api(cfg, q, lim, deep).await {
            Ok((prov, items)) => {
                return Ok(json!({ "query": q, "provider_used": prov, "items": items, "warnings": warnings }));
            }
            Err(err) => {
                if strict_test || !cfg.fallback_to_builtin {
                    return Err(err);
                }
                warnings.push(format!("Внешний Search API недоступен ({err}), использован встроенный поиск."));
            }
        }
    }

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(14))
        .user_agent(BROWSER_UA)
        .build()
        .map_err(|e| AppError::Network(format!("HTTP-клиент поиска: {e}")))?;

    let mut combined: Vec<WebSearchItem> = Vec::new();
    let mut providers_used: Vec<&str> = Vec::new();

    if looks_like_legal_rf_query(q) {
        match run_search_pravo_live(q, 3).await {
            Ok(mut p_items) if !p_items.is_empty() => {
                providers_used.push("pravo.gov.ru");
                combined.append(&mut p_items);
            }
            Err(e) => warnings.push(e.to_string()),
            _ => {}
        }
    }

    match run_ddg_builtin(&client, q, lim).await {
        Ok(mut ddg) if !ddg.is_empty() => {
            providers_used.push("duckduckgo");
            combined.append(&mut ddg);
        }
        Err(e) => warnings.push(e.to_string()),
        _ => {}
    }

    if combined.len() < lim {
        match run_wikipedia_ru_search(&client, q, lim.saturating_sub(combined.len()).max(2)).await {
            Ok(mut wiki) if !wiki.is_empty() => {
                providers_used.push("wikipedia");
                combined.append(&mut wiki);
            }
            Err(e) => warnings.push(e.to_string()),
            _ => {}
        }
    }

    combined.truncate(lim);
    if combined.is_empty() {
        return Err(AppError::Network(format!(
            "Веб-поиск не смог получить результаты ({}). Для 100% стабильного поиска укажите бесплатный ключ Tavily, Brave, Serper или Yandex Search в «Настройки → ИИ-провайдер → Веб-поиск».",
            warnings.join("; ")
        )));
    }

    Ok(json!({
        "query": q,
        "provider_used": providers_used.join("+"),
        "items": combined,
        "warnings": warnings
    }))
}

pub async fn run_web_search(query: &str, limit: usize) -> Result<Value, AppError> {
    run_hybrid_web_search(&WebSearchConfig::default(), query, limit, false, false).await
}
