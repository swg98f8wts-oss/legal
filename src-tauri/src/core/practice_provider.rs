use std::future::Future;
use std::pin::Pin;

use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::core::pravo_client::{build_pravo_client, default_pravo_http_config, PravoHttpConfig};
use crate::core::{stem_russian, AppError};
use crate::db::Database;

/// Query parameters for searching court practice.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PracticeQuery {
    pub q: Option<String>,
    pub article: Option<String>,
    pub level: Option<String>,
    pub limit: usize,
}

/// Normalized court practice case returned by any `PracticeProvider`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PracticeCase {
    pub id: String,
    pub case_number: String,
    pub court_name: String,
    pub court_level: String,
    pub decision_date: String,
    pub category: String,
    pub title: String,
    pub summary: String,
    pub legal_position: String,
    pub full_text: String,
    pub cited_articles: Vec<String>,
    pub source: String,
}

pub type PracticeFuture<'a> = Pin<Box<dyn Future<Output = Result<Vec<PracticeCase>, AppError>> + Send + 'a>>;

/// Pluggable court practice provider (offline SQLite or external REST API).
pub trait PracticeProvider: Send + Sync {
    fn search<'a>(&'a self, query: &'a PracticeQuery) -> PracticeFuture<'a>;
}

/// Offline SQLite FTS5 court practice provider.
pub struct LocalPracticeProvider<'a> {
    db: &'a Database,
}

impl<'a> LocalPracticeProvider<'a> {
    pub fn new(db: &'a Database) -> Self {
        Self { db }
    }
}

impl<'a> PracticeProvider for LocalPracticeProvider<'a> {
    fn search<'b>(&'b self, query: &'b PracticeQuery) -> PracticeFuture<'b> {
        Box::pin(async move {
            let limit = if query.limit == 0 { 20 } else { query.limit.min(200) } as i64;
            let q_stem = query.q.as_deref().map(stem_russian).filter(|s| !s.is_empty());
            let level = query.level.as_deref().filter(|s| !s.trim().is_empty());
            let art_pat = query.article.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(|a| {
                if a.contains(':') { format!("%\"{a}\"%") } else { format!("%{a}%") }
            });

            self.db.with_conn(|conn| {
                let sql = if q_stem.is_some() {
                    "SELECT c.id, c.case_number, c.court_name, c.court_level, c.decision_date,
                            c.category, c.title, c.summary, c.legal_position, c.full_text,
                            c.cited_articles_json, c.source
                     FROM court_cases c JOIN court_cases_fts f ON f.rowid = c.rowid
                     WHERE court_cases_fts MATCH ?1 AND (?2 IS NULL OR c.court_level = ?2)
                       AND (?3 IS NULL OR c.cited_articles_json LIKE ?3)
                     ORDER BY bm25(court_cases_fts) LIMIT ?4"
                } else {
                    "SELECT id, case_number, court_name, court_level, decision_date,
                            category, title, summary, legal_position, full_text,
                            cited_articles_json, source
                     FROM court_cases
                     WHERE (?1 IS NULL OR 1 = 1) AND (?2 IS NULL OR court_level = ?2)
                       AND (?3 IS NULL OR cited_articles_json LIKE ?3)
                     ORDER BY (CASE WHEN LENGTH(full_text) > 600 THEN 0 ELSE 1 END), decision_date DESC LIMIT ?4"
                };
                let mut stmt = conn.prepare(sql)?;
                let rows = stmt.query_map(params![q_stem, level, art_pat, limit], |r| {
                    let cited_raw: String = r.get(10)?;
                    Ok(PracticeCase {
                        id: r.get(0)?, case_number: r.get(1)?, court_name: r.get(2)?,
                        court_level: r.get(3)?, decision_date: r.get(4)?, category: r.get(5)?,
                        title: r.get(6)?, summary: r.get(7)?, legal_position: r.get(8)?,
                        full_text: r.get(9)?, cited_articles: serde_json::from_str(&cited_raw).unwrap_or_default(),
                        source: r.get(11)?,
                    })
                })?;
                rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
            })
        })
    }
}

/// Remote REST API court practice provider (`GET {base_url}/cases?q=&article=&level=&limit=`).
pub struct RemoteRestPracticeProvider {
    base_url: String,
    bearer_token: Option<String>,
    http_config: PravoHttpConfig,
}

impl RemoteRestPracticeProvider {
    pub fn new(base_url: impl Into<String>, bearer_token: Option<String>) -> Self {
        Self {
            base_url: base_url.into().trim_end_matches('/').to_string(),
            bearer_token,
            http_config: default_pravo_http_config(),
        }
    }

    pub fn build_search_request(&self, query: &PracticeQuery) -> Result<reqwest::Request, AppError> {
        let client = build_pravo_client(&self.http_config)?;
        let limit = if query.limit == 0 { 20 } else { query.limit };
        let mut req = client.get(format!("{}/cases", self.base_url)).query(&[
            ("q", query.q.as_deref().unwrap_or("")),
            ("article", query.article.as_deref().unwrap_or("")),
            ("level", query.level.as_deref().unwrap_or("")),
            ("limit", &limit.to_string()),
        ]);
        if let Some(token) = self.bearer_token.as_deref().filter(|t| !t.trim().is_empty()) {
            req = req.bearer_auth(token);
        }
        req.build().map_err(|e| AppError::Network(format!("Некорректный URL практики: {e}")))
    }
}

impl PracticeProvider for RemoteRestPracticeProvider {
    fn search<'a>(&'a self, query: &'a PracticeQuery) -> PracticeFuture<'a> {
        Box::pin(async move {
            let client = build_pravo_client(&self.http_config)?;
            let resp = client
                .execute(self.build_search_request(query)?)
                .await
                .map_err(|e| AppError::Network(format!("Ошибка запроса к API практики: {e}")))?;
            if !resp.status().is_success() {
                return Err(AppError::Network(format!("API практики вернул HTTP {}", resp.status())));
            }
            resp.json::<Vec<PracticeCase>>()
                .await
                .map_err(|e| AppError::Validation(format!("Некорректный JSON от API практики: {e}")))
        })
    }
}
