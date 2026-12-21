use std::path::Path;

use chrono::Utc;
use rusqlite::{params, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;
use uuid::Uuid;

use crate::commands::AppState;
use crate::core::docx_parse::extract_plain_text_from_tiptap;
use crate::core::tools::restore_document_version as core_restore_version;
use crate::core::{
    calculate_penalty as core_calc_penalty, calculate_state_duty as core_calc_duty,
    export_tiptap_to_docx, import_docx_to_tiptap, AppError, PenaltyRequest, PenaltyResult,
    StateDutyRequest, StateDutyResult,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocumentRecord {
    pub id: String, pub title: String, pub doc_type: String,
    pub client_id: Option<String>, pub template_id: Option<String>,
    pub content_json: String, pub plain_text: String,
    pub claim_amount_kopecks: Option<i64>, pub state_duty_kopecks: Option<i64>,
    pub court_type: Option<String>, pub created_at: String, pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SaveDocumentInput {
    pub id: Option<String>, pub title: String, pub doc_type: String,
    pub client_id: Option<String>, pub template_id: Option<String>,
    pub content_json: String, pub claim_amount_kopecks: Option<i64>,
    pub state_duty_kopecks: Option<i64>, pub court_type: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DocumentVersionRecord {
    pub id: String, pub document_id: String, pub content_json: String,
    pub source: String, pub created_at: String,
}

pub(crate) fn map_document(r: &Row<'_>) -> rusqlite::Result<DocumentRecord> {
    Ok(DocumentRecord {
        id: r.get(0)?, title: r.get(1)?, doc_type: r.get(2)?, client_id: r.get(3)?,
        template_id: r.get(4)?, content_json: r.get(5)?, plain_text: r.get(6)?,
        claim_amount_kopecks: r.get(7)?, state_duty_kopecks: r.get(8)?,
        court_type: r.get(9)?, created_at: r.get(10)?, updated_at: r.get(11)?,
    })
}

#[tauri::command]
pub fn list_documents(state: State<'_, AppState>, client_id: Option<String>, query: Option<String>) -> Result<Vec<DocumentRecord>, AppError> {
    let pat = query.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(|q| format!("%{q}%"));
    state.db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, title, doc_type, client_id, template_id, content_json, plain_text,
                    claim_amount_kopecks, state_duty_kopecks, court_type, created_at, updated_at
             FROM documents WHERE (?1 IS NULL OR client_id = ?1)
               AND (?2 IS NULL OR title LIKE ?2 OR plain_text LIKE ?2) ORDER BY updated_at DESC LIMIT 200",
        )?;
        let res = stmt.query_map(params![client_id, pat], map_document)?.collect::<Result<Vec<_>, _>>().map_err(AppError::from);
        res
    })
}

#[tauri::command]
pub fn get_document(state: State<'_, AppState>, id: String) -> Result<DocumentRecord, AppError> {
    state.db.with_conn(|conn| {
        conn.query_row(
            "SELECT id, title, doc_type, client_id, template_id, content_json, plain_text,
                    claim_amount_kopecks, state_duty_kopecks, court_type, created_at, updated_at
             FROM documents WHERE id = ?1",
            [&id], map_document,
        ).optional()?.ok_or_else(|| AppError::NotFound(format!("Документ '{id}' не найден")))
    })
}

#[tauri::command]
pub fn save_document(state: State<'_, AppState>, payload: SaveDocumentInput) -> Result<DocumentRecord, AppError> {
    if payload.title.trim().is_empty() { return Err(AppError::Validation("Название документа не может быть пустым".into())); }
    let parsed: Value = serde_json::from_str(&payload.content_json).map_err(|e| AppError::Validation(format!("Некорректный JSON документа: {e}")))?;
    let plain_text = extract_plain_text_from_tiptap(&parsed);
    let id = payload.id.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| Uuid::new_v4().to_string());
    let now = Utc::now().to_rfc3339();
    state.db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO documents (id, title, doc_type, client_id, template_id, content_json, plain_text, claim_amount_kopecks, state_duty_kopecks, court_type, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)
             ON CONFLICT(id) DO UPDATE SET title = excluded.title, doc_type = excluded.doc_type, client_id = excluded.client_id,
                content_json = excluded.content_json, plain_text = excluded.plain_text, claim_amount_kopecks = excluded.claim_amount_kopecks,
                state_duty_kopecks = excluded.state_duty_kopecks, court_type = excluded.court_type, updated_at = excluded.updated_at",
            params![id, payload.title.trim(), payload.doc_type, payload.client_id, payload.template_id,
                    payload.content_json, plain_text, payload.claim_amount_kopecks, payload.state_duty_kopecks, payload.court_type, now],
        )?;
        Ok(())
    })?;
    get_document(state, id)
}

#[tauri::command]
pub fn delete_document(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    state.db.with_conn(|conn| { conn.execute("DELETE FROM documents WHERE id = ?1", [&id])?; Ok(()) })
}

#[tauri::command]
pub fn assign_document_client(state: State<'_, AppState>, doc_id: String, client_id: Option<String>) -> Result<DocumentRecord, AppError> {
    let now = Utc::now().to_rfc3339();
    state.db.with_conn(|conn| {
        if conn.execute("UPDATE documents SET client_id = ?1, updated_at = ?2 WHERE id = ?3", params![client_id, now, doc_id])? == 0 {
            return Err(AppError::NotFound(format!("Документ '{doc_id}' не найден")));
        }
        Ok(())
    })?;
    get_document(state, doc_id)
}

#[tauri::command]
pub fn list_document_versions(state: State<'_, AppState>, doc_id: String) -> Result<Vec<DocumentVersionRecord>, AppError> {
    state.db.with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT id, document_id, content_json, source, created_at FROM document_versions WHERE document_id = ?1 ORDER BY created_at DESC LIMIT 30")?;
        let rows = stmt.query_map([&doc_id], |r| Ok(DocumentVersionRecord { id: r.get(0)?, document_id: r.get(1)?, content_json: r.get(2)?, source: r.get(3)?, created_at: r.get(4)? }))?;
        rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
    })
}

#[tauri::command]
pub fn restore_document_version(state: State<'_, AppState>, doc_id: String, version_id: String) -> Result<DocumentRecord, AppError> {
    core_restore_version(&state.db, &doc_id, &version_id)?;
    get_document(state, doc_id)
}

#[tauri::command]
pub fn export_docx(state: State<'_, AppState>, doc_id: String, output_path: String) -> Result<(), AppError> {
    let doc = get_document(state, doc_id)?;
    export_tiptap_to_docx(&serde_json::from_str::<Value>(&doc.content_json)?, Path::new(&output_path))
}

#[tauri::command]
pub fn import_docx(path: String) -> Result<Value, AppError> { import_docx_to_tiptap(Path::new(&path)) }

#[tauri::command]
pub fn calculate_state_duty(request: StateDutyRequest) -> Result<StateDutyResult, AppError> { core_calc_duty(request) }

#[tauri::command]
pub fn calculate_penalty(state: State<'_, AppState>, request: PenaltyRequest) -> Result<PenaltyResult, AppError> { core_calc_penalty(&state.db, request) }
