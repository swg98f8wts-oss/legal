use std::path::Path;

use rusqlite::params;
use serde::Serialize;
use serde_json::{json, Value};
use tauri::State;

use crate::commands::settings::load_app_settings;
use crate::commands::AppState;
use crate::core::tools::execute_tool;
use crate::core::{
    check_citations, import_local_law_file, sync_pravo_publications, AppError, CheckedCitation,
    ImportLawReport, LocalPracticeProvider, PracticeCase, PracticeProvider, PracticeQuery,
    RemoteRestPracticeProvider, SyncReport,
};

#[derive(Debug, Clone, Serialize)]
pub struct CodeRecord {
    pub id: String,
    pub short_code: String,
    pub title: String,
    pub full_title: String,
    pub category: String,
    pub edition_date: String,
    pub source: String,
    pub is_bundled: bool,
    pub article_count: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ArticleSummary {
    pub id: String,
    pub code_id: String,
    pub section_title: String,
    pub chapter_title: String,
    pub article_num: String,
    pub title: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct PravoPublicationRecord {
    pub id: String,
    pub eo_number: String,
    pub title: String,
    pub publish_date: String,
    pub authority: String,
    pub block_code: String,
    pub summary: String,
    pub source_url: String,
    pub imported_at: String,
}

#[tauri::command]
pub fn list_codes(state: State<'_, AppState>) -> Result<Vec<CodeRecord>, AppError> {
    state.db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT c.id, c.short_code, c.title, c.full_title, c.category, c.edition_date,
                    c.source, c.is_bundled, (SELECT COUNT(*) FROM articles a WHERE a.code_id = c.id)
             FROM codes c ORDER BY c.is_bundled DESC, c.title ASC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(CodeRecord {
                id: r.get(0)?, short_code: r.get(1)?, title: r.get(2)?, full_title: r.get(3)?,
                category: r.get(4)?, edition_date: r.get(5)?, source: r.get(6)?,
                is_bundled: r.get::<_, i64>(7)? != 0, article_count: r.get(8)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
    })
}

#[tauri::command]
pub fn list_code_articles(state: State<'_, AppState>, code_id: String) -> Result<Vec<ArticleSummary>, AppError> {
    state.db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, code_id, section_title, chapter_title, article_num, title, status
             FROM articles WHERE code_id = ?1 ORDER BY CAST(article_num AS REAL), article_num",
        )?;
        let rows = stmt.query_map([&code_id], |r| {
            Ok(ArticleSummary {
                id: r.get(0)?, code_id: r.get(1)?, section_title: r.get(2)?, chapter_title: r.get(3)?,
                article_num: r.get(4)?, title: r.get(5)?, status: r.get(6)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
    })
}

#[tauri::command]
pub fn search_laws(state: State<'_, AppState>, query: String, code_id: Option<String>, limit: Option<i64>) -> Result<Value, AppError> {
    execute_tool(&state.db, "search_laws", json!({ "query": query, "code_id": code_id, "limit": limit }))
}

#[tauri::command]
pub fn get_article(state: State<'_, AppState>, code_id: String, article_num: String, clause_num: Option<String>) -> Result<Value, AppError> {
    execute_tool(&state.db, "get_article", json!({ "code_id": code_id, "article_num": article_num, "clause_num": clause_num }))
}

#[tauri::command]
pub fn check_document_citations(state: State<'_, AppState>, text: String) -> Result<Vec<CheckedCitation>, AppError> {
    check_citations(&state.db, &text)
}

#[tauri::command]
pub async fn sync_pravo(state: State<'_, AppState>, query: Option<String>) -> Result<SyncReport, AppError> {
    sync_pravo_publications(&state.db, query.as_deref()).await
}

#[tauri::command]
pub fn list_pravo_publications(state: State<'_, AppState>, query: Option<String>, limit: Option<i64>) -> Result<Vec<PravoPublicationRecord>, AppError> {
    let lim = limit.unwrap_or(50).clamp(1, 200);
    let pat = query.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(|q| format!("%{q}%"));
    state.db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, eo_number, title, publish_date, authority, block_code, summary, source_url, imported_at
             FROM pravo_publications
             WHERE (?1 IS NULL OR title LIKE ?1 OR eo_number LIKE ?1 OR authority LIKE ?1)
             ORDER BY publish_date DESC, imported_at DESC LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![pat, lim], |r| {
            Ok(PravoPublicationRecord {
                id: r.get(0)?, eo_number: r.get(1)?, title: r.get(2)?, publish_date: r.get(3)?,
                authority: r.get(4)?, block_code: r.get(5)?, summary: r.get(6)?,
                source_url: r.get(7)?, imported_at: r.get(8)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
    })
}

#[tauri::command]
pub fn import_local_law(state: State<'_, AppState>, path: String) -> Result<ImportLawReport, AppError> {
    import_local_law_file(&state.db, Path::new(&path))
}

#[tauri::command]
pub async fn search_practice(state: State<'_, AppState>, query: PracticeQuery) -> Result<Vec<PracticeCase>, AppError> {
    let settings = load_app_settings(&state.db)?;
    if settings.practice_provider.mode == "remote_rest" && !settings.practice_provider.base_url.trim().is_empty() {
        let token = (!settings.practice_provider.bearer_token.trim().is_empty())
            .then_some(settings.practice_provider.bearer_token);
        let remote = RemoteRestPracticeProvider::new(settings.practice_provider.base_url, token);
        remote.search(&query).await
    } else {
        LocalPracticeProvider::new(&state.db).search(&query).await
    }
}

#[tauri::command]
pub async fn sync_ksrf_practice(state: State<'_, AppState>) -> Result<SyncReport, AppError> {
    crate::db::seed::full_practice::sync_ksrf_practice_live(&state.db).await
}
