use std::time::Duration;

use chrono::Utc;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::core::AppError;
use crate::db::Database;

pub const PRAVO_CONNECT_TIMEOUT_SECS: u64 = 10;
pub const PRAVO_READ_TIMEOUT_SECS: u64 = 20;
pub const PRAVO_API_BASE: &str = "http://publication.pravo.gov.ru/api/Documents";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PravoHttpConfig {
    pub connect_timeout: Duration,
    pub timeout: Duration,
}

pub fn default_pravo_http_config() -> PravoHttpConfig {
    PravoHttpConfig {
        connect_timeout: Duration::from_secs(PRAVO_CONNECT_TIMEOUT_SECS),
        timeout: Duration::from_secs(PRAVO_READ_TIMEOUT_SECS),
    }
}

pub fn build_pravo_client(cfg: &PravoHttpConfig) -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder()
        .connect_timeout(cfg.connect_timeout)
        .timeout(cfg.timeout)
        .user_agent("LegalDesktop/0.2")
        .build()
        .map_err(|e| AppError::Network(format!("Не удалось создать HTTP-клиент: {e}")))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PravoPublicationInput {
    pub eo_number: String,
    pub title: String,
    pub publish_date: String,
    pub authority: String,
    pub block_code: String,
    pub summary: String,
    pub source_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncReport {
    pub fetched: usize,
    pub inserted_or_updated: usize,
}

fn pick_str(obj: &serde_json::Map<String, Value>, keys: &[&str]) -> String {
    for k in keys {
        if let Some(s) = obj.get(*k).and_then(Value::as_str) {
            let trimmed = s.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    String::new()
}

fn clean_html_text(raw: &str) -> String {
    raw.replace("<br />", " ")
        .replace("<br/>", " ")
        .replace("<br>", " ")
        .replace('\n', " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn infer_authority(title: &str) -> String {
    let lower = title.to_lowercase();
    if lower.contains("президента") { "Президент РФ".into() }
    else if lower.contains("правительства") { "Правительство РФ".into() }
    else if lower.contains("федеральный закон") { "Государственная Дума / Президент РФ".into() }
    else if lower.contains("конституционного суда") { "Конституционный Суд РФ".into() }
    else if lower.contains("министерств") || lower.contains("приказ ") { "ФОИВ РФ".into() }
    else { "Официальное опубликование РФ".into() }
}

/// Deserializes official `publication.pravo.gov.ru/api/Documents` JSON safely even when
/// multiple synonymous fields (`complexName`, `name`, `title`) coexist in one object.
pub fn parse_pravo_response(json_str: &str) -> Result<Vec<PravoPublicationInput>, AppError> {
    let root: Value = serde_json::from_str(json_str)
        .map_err(|e| AppError::Validation(format!("Некорректный ответ pravo.gov.ru: {e}")))?;
    let items = root.get("items").or_else(|| root.get("Items")).and_then(Value::as_array)
        .or_else(|| root.as_array())
        .ok_or_else(|| AppError::Validation("Некорректный ответ pravo.gov.ru: отсутствует список items".into()))?;

    let mut out = Vec::with_capacity(items.len());
    for entry in items {
        let Some(obj) = entry.as_object() else { continue };
        let eo_number = pick_str(obj, &["eoNumber", "EoNumber", "eo_number"]);
        if eo_number.is_empty() { continue; }
        let title = clean_html_text(&pick_str(obj, &["complexName", "ComplexName", "title", "Title", "name", "Name"]));
        let raw_date = pick_str(obj, &["publishDateShort", "publishDate", "PublishDate", "viewDate"]);
        let publish_date = raw_date.split('T').next().unwrap_or(&raw_date).to_string();
        let authority_raw = pick_str(obj, &["authorityName", "AuthorityName", "authority"]);
        let authority = if authority_raw.is_empty() { infer_authority(&title) } else { authority_raw };
        let block_code = pick_str(obj, &["blockCode", "BlockCode", "documentTypeId"]);
        let summary = clean_html_text(&pick_str(obj, &["description", "summary", "name"]));
        let url_raw = pick_str(obj, &["documentUrl", "url", "source_url"]);
        let source_url = if url_raw.is_empty() {
            format!("http://publication.pravo.gov.ru/document/{eo_number}")
        } else { url_raw };
        out.push(PravoPublicationInput { eo_number, title, publish_date, authority, block_code, summary, source_url });
    }
    Ok(out)
}

pub fn upsert_pravo_publications(db: &Database, items: &[PravoPublicationInput]) -> Result<SyncReport, AppError> {
    let now = Utc::now().to_rfc3339();
    let mut count = 0usize;
    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        for item in items {
            tx.execute(
                "INSERT INTO pravo_publications
                    (id, eo_number, title, publish_date, authority, block_code, summary, source_url, imported_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                 ON CONFLICT(eo_number) DO UPDATE SET
                   title = excluded.title, publish_date = excluded.publish_date,
                   authority = excluded.authority, block_code = excluded.block_code,
                   summary = excluded.summary, source_url = excluded.source_url,
                   imported_at = excluded.imported_at",
                params![Uuid::new_v4().to_string(), item.eo_number, item.title, item.publish_date,
                    item.authority, item.block_code, item.summary, item.source_url, now],
            )?;
            count += 1;
        }
        tx.commit()?;
        Ok(())
    })?;
    Ok(SyncReport { fetched: items.len(), inserted_or_updated: count })
}

pub async fn sync_pravo_publications(db: &Database, query: Option<&str>) -> Result<SyncReport, AppError> {
    let client = build_pravo_client(&default_pravo_http_config())?;
    let mut req = client.get(PRAVO_API_BASE);
    if let Some(q) = query.filter(|s| !s.trim().is_empty()) {
        req = req.query(&[("Name", q)]);
    }
    let resp = req.send().await.map_err(|e| AppError::Network(format!("Ошибка pravo.gov.ru: {e}")))?;
    if !resp.status().is_success() {
        return Err(AppError::Network(format!("pravo.gov.ru вернул HTTP {}", resp.status())));
    }
    let body = resp.text().await.map_err(|e| AppError::Network(format!("Ошибка чтения ответа: {e}")))?;
    upsert_pravo_publications(db, &parse_pravo_response(&body)?)
}
