use std::time::Duration;

use chrono::Utc;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::AppError;
use crate::db::Database;

pub const PRAVO_CONNECT_TIMEOUT_SECS: u64 = 10;
pub const PRAVO_READ_TIMEOUT_SECS: u64 = 20;
pub const PRAVO_API_BASE: &str = "http://publication.pravo.gov.ru/api/Documents";

/// Explicit HTTP timeout settings for external legal sources.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PravoHttpConfig {
    pub connect_timeout: Duration,
    pub timeout: Duration,
}

/// Default timeout configuration: 10s connect / 20s read timeout.
pub fn default_pravo_http_config() -> PravoHttpConfig {
    PravoHttpConfig {
        connect_timeout: Duration::from_secs(PRAVO_CONNECT_TIMEOUT_SECS),
        timeout: Duration::from_secs(PRAVO_READ_TIMEOUT_SECS),
    }
}

/// Builds a `reqwest::Client` configured with explicit connect & read timeouts.
pub fn build_pravo_client(cfg: &PravoHttpConfig) -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder()
        .connect_timeout(cfg.connect_timeout)
        .timeout(cfg.timeout)
        .build()
        .map_err(|e| AppError::Network(format!("Не удалось создать HTTP-клиент: {e}")))
}

/// Normalized `pravo.gov.ru` publication record ready for DB persistence.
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

/// Result of syncing `pravo.gov.ru` publications into SQLite.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncReport {
    pub fetched: usize,
    pub inserted_or_updated: usize,
}

#[derive(Debug, Deserialize)]
struct PravoApiEnvelope {
    #[serde(alias = "Items", default)]
    items: Vec<PravoApiItem>,
}

#[derive(Debug, Deserialize)]
struct PravoApiItem {
    #[serde(alias = "eoNumber", alias = "EoNumber", default)]
    eo_number: String,
    #[serde(alias = "complexName", alias = "ComplexName", alias = "name", default)]
    title: String,
    #[serde(alias = "publishDateShort", alias = "publishDate", alias = "PublishDate", default)]
    publish_date: String,
    #[serde(alias = "authorityName", alias = "AuthorityName", default)]
    authority: String,
    #[serde(alias = "blockCode", alias = "BlockCode", default)]
    block_code: String,
    #[serde(alias = "description", default)]
    summary: String,
    #[serde(alias = "documentUrl", alias = "url", default)]
    source_url: String,
}

/// Deserializes official `publication.pravo.gov.ru/api/Documents` JSON into normalized inputs.
pub fn parse_pravo_response(json_str: &str) -> Result<Vec<PravoPublicationInput>, AppError> {
    let env: PravoApiEnvelope = serde_json::from_str(json_str)
        .map_err(|e| AppError::Validation(format!("Некорректный ответ pravo.gov.ru: {e}")))?;

    Ok(env
        .items
        .into_iter()
        .filter(|i| !i.eo_number.trim().is_empty())
        .map(|i| {
            let source_url = if i.source_url.is_empty() {
                format!("http://publication.pravo.gov.ru/document/{}", i.eo_number)
            } else {
                i.source_url
            };
            PravoPublicationInput {
                eo_number: i.eo_number, title: i.title, publish_date: i.publish_date,
                authority: i.authority, block_code: i.block_code, summary: i.summary, source_url,
            }
        })
        .collect())
}

/// Upserts `pravo_publications` safely via `ON CONFLICT(eo_number) DO UPDATE` (FTS5-safe).
pub fn upsert_pravo_publications(
    db: &Database,
    items: &[PravoPublicationInput],
) -> Result<SyncReport, AppError> {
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
                params![
                    Uuid::new_v4().to_string(), item.eo_number, item.title, item.publish_date,
                    item.authority, item.block_code, item.summary, item.source_url, now
                ],
            )?;
            count += 1;
        }
        tx.commit()?;
        Ok(())
    })?;
    Ok(SyncReport { fetched: items.len(), inserted_or_updated: count })
}

/// Fetches recent publications from `publication.pravo.gov.ru/api/Documents` and syncs to SQLite.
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
