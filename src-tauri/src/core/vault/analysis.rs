use std::collections::HashSet;
use std::sync::OnceLock;

use chrono::Utc;
use regex::Regex;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::core::vault::storage::{get_vault_file_detail, list_vault_contents, load_scoped_chunks, search_vault_chunks};
use crate::core::vault::types::VaultAnalysisRecord;
use crate::core::AppError;
use crate::db::Database;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReviewColumnInput {
    pub id: String,
    pub name: String,
    pub prompt: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct AnalysisProgressEvent {
    pub vault_id: String,
    pub current: usize,
    pub total: usize,
    pub filename: String,
}

/// Robustly extracts JSON object/array from raw or markdown-fenced LLM output.
pub fn extract_json_value(raw: &str) -> Option<Value> {
    let trimmed = raw.trim();
    if let Ok(v) = serde_json::from_str::<Value>(trimmed) {
        return Some(v);
    }
    if let Some(start) = trimmed.find("```") {
        let after = &trimmed[start + 3..];
        let body = after.strip_prefix("json").or_else(|| after.strip_prefix("JSON")).unwrap_or(after);
        if let Some(end) = body.find("```") {
            if let Ok(v) = serde_json::from_str::<Value>(body[..end].trim()) {
                return Some(v);
            }
        }
    }
    for (open, close) in [('{', '}'), ('[', ']')] {
        if let (Some(a), Some(b)) = (trimmed.find(open), trimmed.rfind(close)) {
            if b > a {
                if let Ok(v) = serde_json::from_str::<Value>(&trimmed[a..=b]) {
                    return Some(v);
                }
            }
        }
    }
    None
}

pub fn list_vault_analyses(db: &Database, vault_id: &str) -> Result<Vec<VaultAnalysisRecord>, AppError> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, vault_id, kind, title, scope_file_ids_json, payload_json, created_at, updated_at
             FROM vault_analyses WHERE vault_id = ?1 ORDER BY updated_at DESC",
        )?;
        let rows = stmt
            .query_map([vault_id], |r| {
                let scope_raw: String = r.get(4)?;
                let payload_raw: String = r.get(5)?;
                Ok(VaultAnalysisRecord {
                    id: r.get(0)?,
                    vault_id: r.get(1)?,
                    kind: r.get(2)?,
                    title: r.get(3)?,
                    scope_file_ids: serde_json::from_str(&scope_raw).unwrap_or_default(),
                    payload: serde_json::from_str(&payload_raw).unwrap_or_else(|_| json!({})),
                    created_at: r.get(6)?,
                    updated_at: r.get(7)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
}

pub fn save_vault_analysis(
    db: &Database,
    analysis_id: Option<&str>,
    vault_id: &str,
    kind: &str,
    title: &str,
    scope_file_ids: &[String],
    payload: &Value,
) -> Result<VaultAnalysisRecord, AppError> {
    let id = analysis_id.filter(|s| !s.trim().is_empty()).map(str::to_string).unwrap_or_else(|| Uuid::new_v4().to_string());
    let now = Utc::now().to_rfc3339();
    let scope_json = serde_json::to_string(scope_file_ids)?;
    let payload_json = serde_json::to_string(payload)?;

    db.with_conn(|conn| {
        let exists: Option<String> = conn.query_row("SELECT id FROM vault_analyses WHERE id = ?1", [&id], |r| r.get(0)).optional()?;
        if exists.is_some() {
            conn.execute(
                "UPDATE vault_analyses SET title = ?1, scope_file_ids_json = ?2, payload_json = ?3, updated_at = ?4 WHERE id = ?5",
                params![title, scope_json, payload_json, now, id],
            )?;
        } else {
            conn.execute(
                "INSERT INTO vault_analyses (id, vault_id, kind, title, scope_file_ids_json, payload_json, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![id, vault_id, kind, title, scope_json, payload_json, now, now],
            )?;
        }
        conn.execute("UPDATE vaults SET updated_at = ?1 WHERE id = ?2", params![now, vault_id])?;
        Ok(())
    })?;

    Ok(VaultAnalysisRecord {
        id,
        vault_id: vault_id.to_string(),
        kind: kind.to_string(),
        title: title.to_string(),
        scope_file_ids: scope_file_ids.to_vec(),
        payload: payload.clone(),
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn update_vault_analysis_payload(db: &Database, analysis_id: &str, payload: &Value) -> Result<(), AppError> {
    let now = Utc::now().to_rfc3339();
    let payload_json = serde_json::to_string(payload)?;
    db.with_conn(|conn| {
        conn.execute("UPDATE vault_analyses SET payload_json = ?1, updated_at = ?2 WHERE id = ?3", params![payload_json, now, analysis_id])?;
        Ok(())
    })
}

pub fn delete_vault_analysis(db: &Database, analysis_id: &str) -> Result<(), AppError> {
    db.with_conn(|conn| {
        conn.execute("DELETE FROM vault_analyses WHERE id = ?1", [analysis_id])?;
        Ok(())
    })
}

/// Offline `local_demo` Review Table generator using FTS5 per-file search and excerpt extraction.
pub fn run_local_review_table(
    db: &Database,
    vault_id: &str,
    analysis_id: Option<&str>,
    title: &str,
    file_ids: &[String],
    columns: &[ReviewColumnInput],
) -> Result<VaultAnalysisRecord, AppError> {
    let contents = list_vault_contents(db, vault_id)?;
    let filter: HashSet<&str> = file_ids.iter().map(String::as_str).collect();
    let files: Vec<_> = contents.files.into_iter().filter(|f| filter.is_empty() || filter.contains(f.id.as_str())).collect();

    let mut rows = Vec::new();
    for f in &files {
        let detail = get_vault_file_detail(db, &f.id)?;
        let mut cells_map = serde_json::Map::new();
        for col in columns {
            let query = format!("{} {}", col.name, col.prompt);
            let hits = search_vault_chunks(db, vault_id, &query, &[f.id.clone()], 1)?;
            if let Some(hit) = hits.first() {
                let snippet: String = hit.content.chars().take(180).collect();
                cells_map.insert(col.id.clone(), json!({
                    "value": snippet,
                    "file_id": f.id,
                    "chunk_id": hit.chunk_id,
                    "location_label": hit.location_label,
                    "quote": hit.content.chars().take(100).collect::<String>(),
                    "needs_review": false
                }));
            } else if let Some(first) = detail.chunks.first() {
                let snippet: String = first.content.chars().take(120).collect();
                cells_map.insert(col.id.clone(), json!({
                    "value": if f.ocr_status == "needs_ocr" { "Требуется OCR скана".to_string() } else { snippet },
                    "file_id": f.id,
                    "chunk_id": first.id,
                    "location_label": first.location_label,
                    "quote": first.content.chars().take(80).collect::<String>(),
                    "needs_review": false
                }));
            } else {
                cells_map.insert(col.id.clone(), json!({
                    "value": if f.ocr_status == "needs_ocr" { "Требуется OCR скана" } else { "Сведений не найдено" },
                    "file_id": f.id,
                    "chunk_id": null,
                    "location_label": "",
                    "quote": "",
                    "needs_review": f.ocr_status == "needs_ocr"
                }));
            }
        }
        rows.push(json!({
            "file_id": f.id,
            "filename": f.filename,
            "doc_category": f.doc_category,
            "needs_review": f.needs_review,
            "cells": cells_map
        }));
    }

    let payload = json!({ "columns": columns, "rows": rows, "mode": "local_demo" });
    save_vault_analysis(db, analysis_id, vault_id, "review_table", title, file_ids, &payload)
}

fn ru_date_re() -> Option<&'static Regex> {
    static RE: OnceLock<Option<Regex>> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\b(\d{2})\.(\d{2})\.(20\d{2}|19\d{2})\b").ok()).as_ref()
}

/// Offline chronological procedural timeline extractor scanning DD.MM.YYYY dates across scoped chunks.
pub fn run_local_timeline(
    db: &Database,
    vault_id: &str,
    title: &str,
    file_ids: &[String],
) -> Result<VaultAnalysisRecord, AppError> {
    let chunks = load_scoped_chunks(db, vault_id, file_ids)?;
    let mut events: Vec<Value> = Vec::new();
    if let Some(re) = ru_date_re() {
        for (ch, fname) in &chunks {
            for line in ch.content.split('\n').map(str::trim).filter(|s| !s.is_empty()) {
                if let Some(cap) = re.captures(line) {
                    let (dd, mm, yyyy) = (&cap[1], &cap[2], &cap[3]);
                    let iso = format!("{yyyy}-{mm}-{dd}");
                    let display = format!("{dd}.{mm}.{yyyy}");
                    let summary: String = line.chars().take(220).collect();
                    events.push(json!({
                        "date": iso,
                        "display_date": display,
                        "event": summary.chars().take(72).collect::<String>(),
                        "summary": summary,
                        "file_id": ch.file_id,
                        "filename": fname,
                        "chunk_id": ch.id,
                        "location_label": ch.location_label,
                        "quote": line.chars().take(100).collect::<String>()
                    }));
                }
            }
        }
    }
    events.sort_by(|a, b| {
        let da = a.get("date").and_then(Value::as_str).unwrap_or("");
        let db = b.get("date").and_then(Value::as_str).unwrap_or("");
        da.cmp(db)
    });
    events.truncate(80);
    let payload = json!({ "events": events, "mode": "local_demo" });
    save_vault_analysis(db, None, vault_id, "timeline", title, file_ids, &payload)
}
