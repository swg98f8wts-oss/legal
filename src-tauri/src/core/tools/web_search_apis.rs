use std::time::Duration;

use base64::Engine;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::core::ai::config::{WebSearchConfig, WebSearchProvider};
use crate::core::AppError;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebSearchItem {
    pub title: String,
    pub url: String,
    pub snippet: String,
    pub source: String,
}

fn clean_xml_text(raw: &str) -> String {
    let no_tags = Regex::new(r"(?s)<[^>]+>")
        .map(|re| re.replace_all(raw, " ").into_owned())
        .unwrap_or_else(|_| raw.to_string());
    no_tags
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn parse_tavily_results(val: &Value, limit: usize) -> Vec<WebSearchItem> {
    val.get("results")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .take(limit)
        .filter_map(|r| {
            let url = r.get("url").and_then(Value::as_str)?.trim().to_string();
            let title = r.get("title").and_then(Value::as_str).unwrap_or(&url).trim().to_string();
            let snippet = r.get("content").and_then(Value::as_str).unwrap_or("").trim().to_string();
            if url.is_empty() { return None; }
            Some(WebSearchItem { title, url, snippet, source: "tavily".into() })
        })
        .collect()
}

pub fn parse_serper_results(val: &Value, limit: usize) -> Vec<WebSearchItem> {
    val.get("organic")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .take(limit)
        .filter_map(|r| {
            let url = r.get("link").and_then(Value::as_str)?.trim().to_string();
            let title = r.get("title").and_then(Value::as_str).unwrap_or(&url).trim().to_string();
            let snippet = r.get("snippet").and_then(Value::as_str).unwrap_or("").trim().to_string();
            if url.is_empty() { return None; }
            Some(WebSearchItem { title, url, snippet, source: "serper".into() })
        })
        .collect()
}

pub fn parse_brave_results(val: &Value, limit: usize) -> Vec<WebSearchItem> {
    val.pointer("/web/results")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .take(limit)
        .filter_map(|r| {
            let url = r.get("url").and_then(Value::as_str)?.trim().to_string();
            let title = r.get("title").and_then(Value::as_str).unwrap_or(&url).trim().to_string();
            let snippet = r.get("description").and_then(Value::as_str).unwrap_or("").trim().to_string();
            if url.is_empty() { return None; }
            Some(WebSearchItem { title, url, snippet, source: "brave".into() })
        })
        .collect()
}

pub fn parse_yandex_results(val: &Value, limit: usize) -> Vec<WebSearchItem> {
    let Some(raw_b64) = val.get("rawData").and_then(Value::as_str) else {
        return Vec::new();
    };
    let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(raw_b64.trim()) else {
        return Vec::new();
    };
    let xml = String::from_utf8_lossy(&bytes);
    let Ok(doc_re) = Regex::new(r"(?is)<doc[^>]*>(.*?)</doc>") else { return Vec::new() };
    let Ok(url_re) = Regex::new(r"(?is)<url>(.*?)</url>") else { return Vec::new() };
    let Ok(title_re) = Regex::new(r"(?is)<title>(.*?)</title>") else { return Vec::new() };
    let Ok(pass_re) = Regex::new(r"(?is)<passage>(.*?)</passage>") else { return Vec::new() };

    let mut items = Vec::new();
    for cap in doc_re.captures_iter(&xml).take(limit) {
        let block = cap.get(1).map(|m| m.as_str()).unwrap_or("");
        let url = url_re.captures(block).and_then(|c| c.get(1)).map(|m| clean_xml_text(m.as_str())).unwrap_or_default();
        if url.is_empty() { continue; }
        let title = title_re.captures(block).and_then(|c| c.get(1)).map(|m| clean_xml_text(m.as_str())).filter(|s| !s.is_empty()).unwrap_or_else(|| url.clone());
        let snippet: String = pass_re.captures_iter(block).filter_map(|c| c.get(1)).map(|m| clean_xml_text(m.as_str())).collect::<Vec<_>>().join(" ");
        items.push(WebSearchItem { title, url, snippet, source: "yandex".into() });
    }
    items
}

pub async fn run_configured_search_api(
    cfg: &WebSearchConfig,
    query: &str,
    limit: usize,
    deep: bool,
) -> Result<(String, Vec<WebSearchItem>), AppError> {
    let key = cfg.api_key.trim();
    if key.is_empty() {
        return Err(AppError::Validation("Не указан API-ключ поискового сервиса в Настройках".into()));
    }
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| AppError::Network(format!("HTTP-клиент поиска: {e}")))?;

    match cfg.mode {
        WebSearchProvider::Tavily => {
            let depth = if deep { "advanced" } else { "basic" };
            let resp = client
                .post("https://api.tavily.com/search")
                .bearer_auth(key)
                .json(&json!({ "query": query, "search_depth": depth, "max_results": limit }))
                .send()
                .await
                .map_err(|e| AppError::Network(format!("Ошибка Tavily Search: {e}")))?;
            if !resp.status().is_success() {
                return Err(AppError::Network(format!("Tavily вернул HTTP {}", resp.status().as_u16())));
            }
            let val: Value = resp.json().await.map_err(|e| AppError::Network(format!("JSON Tavily: {e}")))?;
            Ok(("tavily".into(), parse_tavily_results(&val, limit)))
        }
        WebSearchProvider::Serper => {
            let resp = client
                .post("https://google.serper.dev/search")
                .header("X-API-KEY", key)
                .json(&json!({ "q": query, "gl": "ru", "hl": "ru", "num": limit }))
                .send()
                .await
                .map_err(|e| AppError::Network(format!("Ошибка Serper Search: {e}")))?;
            if !resp.status().is_success() {
                return Err(AppError::Network(format!("Serper вернул HTTP {}", resp.status().as_u16())));
            }
            let val: Value = resp.json().await.map_err(|e| AppError::Network(format!("JSON Serper: {e}")))?;
            Ok(("serper".into(), parse_serper_results(&val, limit)))
        }
        WebSearchProvider::Brave => {
            let resp = client
                .get("https://api.search.brave.com/res/v1/web/search")
                .header("X-Subscription-Token", key)
                .header("Accept", "application/json")
                .query(&[("q", query), ("count", &limit.to_string()), ("search_lang", "ru")])
                .send()
                .await
                .map_err(|e| AppError::Network(format!("Ошибка Brave Search: {e}")))?;
            if !resp.status().is_success() {
                return Err(AppError::Network(format!("Brave Search вернул HTTP {}", resp.status().as_u16())));
            }
            let val: Value = resp.json().await.map_err(|e| AppError::Network(format!("JSON Brave: {e}")))?;
            Ok(("brave".into(), parse_brave_results(&val, limit)))
        }
        WebSearchProvider::Yandex => {
            let folder = cfg.yandex_folder_id.trim();
            if folder.is_empty() {
                return Err(AppError::Validation("Для Yandex Search API укажите Folder ID в Настройках".into()));
            }
            let auth = if key.to_ascii_lowercase().starts_with("api-key ") || key.to_ascii_lowercase().starts_with("bearer ") {
                key.to_string()
            } else {
                format!("Api-Key {key}")
            };
            let resp = client
                .post("https://searchapi.api.cloud.yandex.net/v2/web/search")
                .header("Authorization", auth)
                .json(&json!({
                    "query": { "searchType": "SEARCH_TYPE_RU", "queryText": query },
                    "folderId": folder,
                    "responseFormat": "FORMAT_XML"
                }))
                .send()
                .await
                .map_err(|e| AppError::Network(format!("Ошибка Yandex Search API: {e}")))?;
            if !resp.status().is_success() {
                return Err(AppError::Network(format!("Yandex Search вернул HTTP {}", resp.status().as_u16())));
            }
            let val: Value = resp.json().await.map_err(|e| AppError::Network(format!("JSON Yandex: {e}")))?;
            Ok(("yandex".into(), parse_yandex_results(&val, limit)))
        }
        WebSearchProvider::Builtin => Err(AppError::Validation("Выбран встроенный режим поиска".into())),
    }
}
