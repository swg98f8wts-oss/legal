use std::path::Path;

use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::core::{stem_russian, AppError};
use crate::db::Database;

/// Result of importing a structured local JSON legal act into `codes` / `articles`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportLawReport {
    pub code_id: String,
    pub articles_imported: usize,
}

#[derive(Debug, Deserialize)]
struct LocalLawFile {
    code: LocalLawCode,
    articles: Vec<LocalLawArticle>,
}

#[derive(Debug, Deserialize)]
struct LocalLawCode {
    id: String,
    short_code: String,
    title: String,
    #[serde(default)]
    full_title: String,
    #[serde(default = "default_category")]
    category: String,
    #[serde(default)]
    edition_date: String,
    #[serde(default = "default_source")]
    source: String,
}

#[derive(Debug, Deserialize)]
struct LocalLawArticle {
    id: Option<String>,
    #[serde(default)]
    section_title: String,
    #[serde(default)]
    chapter_title: String,
    article_num: String,
    title: String,
    #[serde(default = "default_status")]
    status: String,
    body_text: String,
    #[serde(default = "default_clauses")]
    clauses_json: String,
}

fn default_category() -> String {
    "federal_law".to_string()
}
fn default_source() -> String {
    "local_import".to_string()
}
fn default_status() -> String {
    "active".to_string()
}
fn default_clauses() -> String {
    "[]".to_string()
}

/// Imports a structured `.json` legal act into `codes` and `articles` (auto-indexed by FTS5 triggers).
pub fn import_local_law_file(db: &Database, path: &Path) -> Result<ImportLawReport, AppError> {
    let raw = std::fs::read_to_string(path)?;
    let parsed: LocalLawFile = serde_json::from_str(&raw)
        .map_err(|e| AppError::Validation(format!("Некорректный JSON нормативного акта: {e}")))?;

    if parsed.code.id.trim().is_empty() {
        return Err(AppError::Validation("Поле code.id не может быть пустым".into()));
    }

    let code_id = parsed.code.id.clone();
    let full_title = if parsed.code.full_title.is_empty() {
        parsed.code.title.clone()
    } else {
        parsed.code.full_title.clone()
    };

    let mut count = 0usize;
    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        tx.execute(
            "INSERT INTO codes (id, short_code, title, full_title, category, edition_date, source, is_bundled)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0)
             ON CONFLICT(id) DO UPDATE SET
               short_code = excluded.short_code,
               title = excluded.title,
               full_title = excluded.full_title,
               category = excluded.category,
               edition_date = excluded.edition_date,
               source = excluded.source",
            params![
                parsed.code.id,
                parsed.code.short_code,
                parsed.code.title,
                full_title,
                parsed.code.category,
                parsed.code.edition_date,
                parsed.code.source
            ],
        )?;

        for art in &parsed.articles {
            let art_id = art
                .id
                .clone()
                .unwrap_or_else(|| format!("{}:{}", parsed.code.id, art.article_num));
            let stemmed = stem_russian(&format!("{} {}", art.title, art.body_text));
            tx.execute(
                "INSERT INTO articles
                    (id, code_id, section_title, chapter_title, article_num, title, status, body_text, clauses_json, stemmed_text)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
                 ON CONFLICT(id) DO UPDATE SET
                   section_title = excluded.section_title,
                   chapter_title = excluded.chapter_title,
                   article_num = excluded.article_num,
                   title = excluded.title,
                   status = excluded.status,
                   body_text = excluded.body_text,
                   clauses_json = excluded.clauses_json,
                   stemmed_text = excluded.stemmed_text",
                params![
                    art_id,
                    parsed.code.id,
                    art.section_title,
                    art.chapter_title,
                    art.article_num,
                    art.title,
                    art.status,
                    art.body_text,
                    art.clauses_json,
                    stemmed
                ],
            )?;
            count += 1;
        }
        tx.commit()?;
        Ok(())
    })?;

    Ok(ImportLawReport {
        code_id,
        articles_imported: count,
    })
}
