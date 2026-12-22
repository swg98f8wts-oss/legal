use std::io::Read;

use flate2::read::GzDecoder;
use rusqlite::params;
use serde::Deserialize;
use serde_json::Value;

use crate::core::citations::parse_citations;
use crate::core::pravo_client::{build_pravo_client, default_pravo_http_config, PRAVO_API_BASE};
use crate::core::{stem_russian, AppError, SyncReport};
use crate::db::Database;

const FULL_PRACTICE_GZ: &[u8] = include_bytes!("../../../resources/rf-practice-full.json.gz");

#[derive(Debug, Deserialize)]
struct PracticeBundle {
    cases: Vec<BundledPracticeCase>,
}

#[derive(Debug, Deserialize)]
struct BundledPracticeCase {
    id: String,
    case_number: String,
    court_name: String,
    court_level: String,
    decision_date: String,
    category: String,
    title: String,
    summary: String,
    legal_position: String,
    full_text: String,
    cited_articles: Vec<String>,
    source: String,
}

/// Loads the bundled offline RF court practice corpus (VS RF Plenums + KSRF resolutions)
/// when the local SQLite database only contains the initial compact seed (< 100 cases).
pub fn ensure_full_rf_practice(db: &Database) -> Result<usize, AppError> {
    let existing: i64 = db.with_conn(|c| {
        c.query_row("SELECT COUNT(*) FROM court_cases", [], |r| r.get(0)).map_err(AppError::from)
    })?;
    if existing >= 100 {
        return Ok(0);
    }

    let mut decoder = GzDecoder::new(FULL_PRACTICE_GZ);
    let mut json_str = String::new();
    decoder
        .read_to_string(&mut json_str)
        .map_err(|e| AppError::Internal(format!("Ошибка распаковки базы судебной практики: {e}")))?;

    let bundle: PracticeBundle = serde_json::from_str(&json_str)?;
    let mut inserted = 0usize;

    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        let mut stmt = tx.prepare_cached(
            "INSERT INTO court_cases
             (id, case_number, court_name, court_level, decision_date, category, title, summary, legal_position, full_text, cited_articles_json, source, stemmed_text)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
             ON CONFLICT(id) DO UPDATE SET
               title = excluded.title, summary = excluded.summary, legal_position = excluded.legal_position,
               full_text = excluded.full_text, cited_articles_json = excluded.cited_articles_json,
               stemmed_text = excluded.stemmed_text",
        )?;

        for c in &bundle.cases {
            let cited_json = serde_json::to_string(&c.cited_articles)?;
            let stem_input = format!("{} {} {} {}", c.case_number, c.title, c.summary, c.legal_position);
            let stemmed = stem_russian(&stem_input);
            stmt.execute(params![
                c.id, c.case_number, c.court_name, c.court_level, c.decision_date,
                c.category, c.title, c.summary, c.legal_position, c.full_text,
                cited_json, c.source, stemmed,
            ])?;
            inserted += 1;
        }
        drop(stmt);
        tx.commit()?;
        Ok(())
    })?;

    Ok(inserted)
}

/// Fetches the latest Constitutional Court RF acts live from official `publication.pravo.gov.ru` (`Block=court`).
pub async fn sync_ksrf_practice_live(db: &Database) -> Result<SyncReport, AppError> {
    let client = build_pravo_client(&default_pravo_http_config())?;
    let resp = client
        .get(PRAVO_API_BASE)
        .query(&[("Block", "court"), ("PageSize", "30"), ("index", "1")])
        .send()
        .await
        .map_err(|e| AppError::Network(format!("Не удалось подключиться к pravo.gov.ru (КС РФ): {e}")))?;

    if !resp.status().is_success() {
        return Err(AppError::Network(format!("pravo.gov.ru (КС РФ) вернул HTTP {}", resp.status())));
    }
    let body = resp
        .text()
        .await
        .map_err(|e| AppError::Network(format!("Ошибка чтения ответа pravo.gov.ru: {e}")))?;
    let root: Value = serde_json::from_str(&body)
        .map_err(|e| AppError::Validation(format!("Некорректный JSON от pravo.gov.ru: {e}")))?;
    let items = root.get("items").and_then(Value::as_array).cloned().unwrap_or_default();
    let fetched = items.len();
    let mut upserted = 0usize;

    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        let mut stmt = tx.prepare_cached(
            "INSERT INTO court_cases
             (id, case_number, court_name, court_level, decision_date, category, title, summary, legal_position, full_text, cited_articles_json, source, stemmed_text)
             VALUES (?1, ?2, 'Конституционный Суд Российской Федерации', 'supreme', ?3, 'civil', ?4, ?4, ?4, ?5, ?6, 'pravo_ksrf', ?7)
             ON CONFLICT(id) DO UPDATE SET title = excluded.title, summary = excluded.summary, full_text = excluded.full_text, stemmed_text = excluded.stemmed_text",
        )?;
        for it in &items {
            let eo = it.get("eoNumber").and_then(Value::as_str).unwrap_or("").trim();
            let raw_title = it.get("complexName").or_else(|| it.get("name")).and_then(Value::as_str).unwrap_or("");
            let title = raw_title.replace("<br />", " ").replace('\n', " ").split_whitespace().collect::<Vec<_>>().join(" ");
            if eo.is_empty() || title.is_empty() {
                continue;
            }
            let pub_date: String = it.get("publishDateShort").and_then(Value::as_str).unwrap_or("").chars().take(10).collect();
            let cites: Vec<String> = parse_citations(&title).into_iter().map(|c| format!("{}:{}", c.code_id, c.article_num)).collect();
            let cited_json = serde_json::to_string(&cites)?;
            let full = format!("{title}\n\nОфициальное опубликование: http://publication.pravo.gov.ru/document/{eo}");
            let stemmed = stem_russian(&title);
            let case_num = format!("Постановление КС РФ ({eo})");
            stmt.execute(params![format!("ksrf-{eo}"), case_num, pub_date, title, full, cited_json, stemmed])?;
            upserted += 1;
        }
        drop(stmt);
        tx.commit()?;
        Ok(())
    })?;

    Ok(SyncReport { fetched, inserted_or_updated: upserted })
}
