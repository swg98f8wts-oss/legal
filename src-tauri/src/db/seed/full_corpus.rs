use std::io::Read;

use flate2::read::GzDecoder;
use rusqlite::params;
use serde::Deserialize;

use crate::core::{stem_russian, AppError};
use crate::db::seed::ArticleClause;
use crate::db::Database;

const FULL_CORPUS_GZ: &[u8] = include_bytes!("../../../resources/rf-codes-full.json.gz");

#[derive(Debug, Deserialize)]
struct BundledCode {
    id: String,
    short_code: String,
    title: String,
    full_title: String,
    category: String,
    edition_date: String,
    articles: Vec<BundledArticle>,
}

#[derive(Debug, Deserialize)]
struct BundledArticle {
    num: String,
    title: String,
    sec: String,
    chap: String,
    status: String,
    body: String,
    clauses: Vec<ArticleClause>,
}

/// Loads all 12 complete official RF codes (~6 000+ articles from `pravo.gov.ru`)
/// from the gzipped bundled corpus if the local DB only has the compact seed (< 500 articles).
pub fn ensure_full_rf_corpus(db: &Database) -> Result<usize, AppError> {
    let existing: i64 = db.with_conn(|c| {
        c.query_row("SELECT COUNT(*) FROM articles", [], |r| r.get(0)).map_err(AppError::from)
    })?;
    if existing >= 500 {
        return Ok(0);
    }

    let mut decoder = GzDecoder::new(FULL_CORPUS_GZ);
    let mut json_str = String::new();
    decoder
        .read_to_string(&mut json_str)
        .map_err(|e| AppError::Internal(format!("Ошибка распаковки базы кодексов: {e}")))?;

    let codes: Vec<BundledCode> = serde_json::from_str(&json_str)?;
    let mut inserted = 0usize;

    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        for code in &codes {
            tx.execute(
                "INSERT INTO codes (id, short_code, title, full_title, category, edition_date, source, is_bundled)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'pravo.gov.ru', 1)
                 ON CONFLICT(id) DO UPDATE SET
                   title = excluded.title, full_title = excluded.full_title,
                   edition_date = excluded.edition_date, source = 'pravo.gov.ru'",
                params![code.id, code.short_code, code.title, code.full_title, code.category, code.edition_date],
            )?;

            let mut stmt = tx.prepare_cached(
                "INSERT INTO articles
                 (id, code_id, section_title, chapter_title, article_num, title, status, body_text, clauses_json, stemmed_text)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
                 ON CONFLICT(id) DO UPDATE SET
                   section_title = excluded.section_title, chapter_title = excluded.chapter_title,
                   title = excluded.title, status = excluded.status,
                   body_text = excluded.body_text, clauses_json = excluded.clauses_json,
                   stemmed_text = excluded.stemmed_text",
            )?;

            for art in &code.articles {
                let id = format!("{}:{}", code.id, art.num);
                let clauses_json = serde_json::to_string(&art.clauses)?;
                let stemmed = stem_russian(&format!("{} {} {}", art.num, art.title, art.body));
                stmt.execute(params![
                    id, code.id, art.sec, art.chap, art.num, art.title,
                    art.status, art.body, clauses_json, stemmed,
                ])?;
                inserted += 1;
            }
        }
        tx.commit()?;
        Ok(())
    })?;

    Ok(inserted)
}
