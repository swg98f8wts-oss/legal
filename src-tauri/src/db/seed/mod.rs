mod codes_civil;
mod codes_consumer;
mod codes_other;
mod codes_proc;
mod codes_proc_extra;
mod codes_public;
mod codes_social;
pub mod full_corpus;
pub mod full_practice;
mod practice;
mod rates_and_demo;
mod templates;

#[cfg(test)]
mod tests;

use rusqlite::{params, Transaction};
use serde::{Deserialize, Serialize};

use crate::core::{stem_russian, AppError};
use crate::db::Database;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ArticleSubclause {
    pub num: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ArticleClause {
    pub num: String,
    pub kind: String,
    pub text: String,
    pub subclauses: Vec<ArticleSubclause>,
}

pub(crate) struct SeedCode {
    pub id: &'static str,
    pub short_code: &'static str,
    pub title: &'static str,
    pub full_title: &'static str,
    pub category: &'static str,
    pub edition_date: &'static str,
}

pub(crate) struct SeedArticle {
    pub code_id: &'static str,
    pub section_title: &'static str,
    pub chapter_title: &'static str,
    pub article_num: &'static str,
    pub title: &'static str,
    pub status: &'static str,
    pub clauses: Vec<ArticleClause>,
}

pub(crate) fn clause_p(num: &str, text: &str) -> ArticleClause {
    ArticleClause {
        num: num.to_string(),
        kind: "p".to_string(),
        text: text.to_string(),
        subclauses: Vec::new(),
    }
}

pub(crate) fn clause_ch(num: &str, text: &str) -> ArticleClause {
    ArticleClause {
        num: num.to_string(),
        kind: "ch".to_string(),
        text: text.to_string(),
        subclauses: Vec::new(),
    }
}

pub(crate) fn insert_code(tx: &Transaction<'_>, code: &SeedCode) -> Result<(), AppError> {
    tx.execute(
        "INSERT OR IGNORE INTO codes (id, short_code, title, full_title, category, edition_date, source, is_bundled)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'bundled_seed', 1)",
        params![code.id, code.short_code, code.title, code.full_title, code.category, code.edition_date],
    )?;
    Ok(())
}

pub(crate) fn insert_article(tx: &Transaction<'_>, art: &SeedArticle) -> Result<(), AppError> {
    let id = format!("{}:{}", art.code_id, art.article_num);
    let body_text = art
        .clauses
        .iter()
        .map(|c| format!("{}. {}", c.num, c.text))
        .collect::<Vec<_>>()
        .join("\n");
    let clauses_json = serde_json::to_string(&art.clauses)?;
    let stemmed_text = stem_russian(&format!("{} {} {}", art.article_num, art.title, body_text));

    tx.execute(
        "INSERT OR IGNORE INTO articles
         (id, code_id, section_title, chapter_title, article_num, title, status, body_text, clauses_json, stemmed_text)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id, art.code_id, art.section_title, art.chapter_title,
            art.article_num, art.title, art.status, body_text, clauses_json, stemmed_text,
        ],
    )?;
    Ok(())
}

/// Seeds the local SQLite database with the bundled offline RF legal corpus,
/// court practice, Bank of Russia key rates, built-in templates, and demo CRM clients
/// inside a single atomic transaction if not yet seeded.
pub fn seed_if_empty(db: &Database) -> Result<(), AppError> {
    db.with_conn_mut(|conn| {
        let existing_codes: i64 =
            conn.query_row("SELECT COUNT(*) FROM codes", [], |row| row.get(0))?;
        let existing_templates: i64 = conn.query_row(
            "SELECT COUNT(*) FROM templates WHERE is_builtin = 1",
            [],
            |row| row.get(0),
        )?;
        if existing_codes >= 12 && existing_templates >= 4 {
            return Ok(());
        }

        let tx = conn.transaction()?;
        codes_civil::seed(&tx)?;
        codes_proc::seed(&tx)?;
        codes_proc_extra::seed(&tx)?;
        codes_other::seed(&tx)?;
        codes_public::seed(&tx)?;
        codes_social::seed(&tx)?;
        codes_consumer::seed(&tx)?;
        practice::seed(&tx)?;
        templates::seed(&tx)?;
        rates_and_demo::seed(&tx)?;
        tx.commit()?;
        Ok(())
    })
}
