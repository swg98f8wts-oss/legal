use std::path::Path;

use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

use crate::commands::AppState;
use crate::core::{save_client_file, AppError, ClientFileRecord};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClientRecord {
    pub id: String,
    pub kind: String,
    pub name: String,
    #[serde(default)] pub short_name: String,
    #[serde(default)] pub inn: String,
    #[serde(default)] pub ogrn: String,
    #[serde(default)] pub kpp: String,
    #[serde(default)] pub address: String,
    #[serde(default)] pub phone: String,
    #[serde(default)] pub email: String,
    #[serde(default)] pub contact_person: String,
    #[serde(default)] pub matter_summary: String,
    #[serde(default)] pub created_at: String,
    #[serde(default)] pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpsertClientInput {
    pub id: Option<String>,
    pub kind: String,
    pub name: String,
    #[serde(default)] pub short_name: String,
    #[serde(default)] pub inn: String,
    #[serde(default)] pub ogrn: String,
    #[serde(default)] pub kpp: String,
    #[serde(default)] pub address: String,
    #[serde(default)] pub phone: String,
    #[serde(default)] pub email: String,
    #[serde(default)] pub contact_person: String,
    #[serde(default)] pub matter_summary: String,
}

fn map_client(r: &rusqlite::Row<'_>) -> rusqlite::Result<ClientRecord> {
    Ok(ClientRecord {
        id: r.get(0)?, kind: r.get(1)?, name: r.get(2)?, short_name: r.get(3)?,
        inn: r.get(4)?, ogrn: r.get(5)?, kpp: r.get(6)?, address: r.get(7)?,
        phone: r.get(8)?, email: r.get(9)?, contact_person: r.get(10)?,
        matter_summary: r.get(11)?, created_at: r.get(12)?, updated_at: r.get(13)?,
    })
}

#[tauri::command]
pub fn list_clients(state: State<'_, AppState>, query: Option<String>) -> Result<Vec<ClientRecord>, AppError> {
    let pat = query.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(|q| format!("%{q}%"));
    state.db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, kind, name, short_name, inn, ogrn, kpp, address, phone, email,
                    contact_person, matter_summary, created_at, updated_at
             FROM clients WHERE (?1 IS NULL OR name LIKE ?1 OR short_name LIKE ?1 OR inn LIKE ?1 OR matter_summary LIKE ?1)
             ORDER BY updated_at DESC",
        )?;
        let res = stmt.query_map(params![pat], map_client)?.collect::<Result<Vec<_>, _>>().map_err(AppError::from);
        res
    })
}

#[tauri::command]
pub fn get_client(state: State<'_, AppState>, id: String) -> Result<ClientRecord, AppError> {
    state.db.with_conn(|conn| {
        conn.query_row(
            "SELECT id, kind, name, short_name, inn, ogrn, kpp, address, phone, email,
                    contact_person, matter_summary, created_at, updated_at FROM clients WHERE id = ?1",
            [&id], map_client,
        ).optional()?.ok_or_else(|| AppError::NotFound(format!("Доверитель '{id}' не найден")))
    })
}

#[tauri::command]
pub fn upsert_client(state: State<'_, AppState>, payload: UpsertClientInput) -> Result<ClientRecord, AppError> {
    if payload.name.trim().is_empty() {
        return Err(AppError::Validation("Наименование / ФИО доверителя обязательно".into()));
    }
    let id = payload.id.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| Uuid::new_v4().to_string());
    let now = Utc::now().to_rfc3339();
    state.db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO clients
                (id, kind, name, short_name, inn, ogrn, kpp, address, phone, email, contact_person, matter_summary, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13)
             ON CONFLICT(id) DO UPDATE SET
                kind = excluded.kind, name = excluded.name, short_name = excluded.short_name,
                inn = excluded.inn, ogrn = excluded.ogrn, kpp = excluded.kpp, address = excluded.address,
                phone = excluded.phone, email = excluded.email, contact_person = excluded.contact_person,
                matter_summary = excluded.matter_summary, updated_at = excluded.updated_at",
            params![id, payload.kind, payload.name.trim(), payload.short_name, payload.inn, payload.ogrn,
                    payload.kpp, payload.address, payload.phone, payload.email, payload.contact_person, payload.matter_summary, now],
        )?;
        Ok(())
    })?;
    get_client(state, id)
}

#[tauri::command]
pub fn delete_client(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    state.db.with_conn(|conn| { conn.execute("DELETE FROM clients WHERE id = ?1", [&id])?; Ok(()) })
}

#[tauri::command]
pub fn attach_client_file(state: State<'_, AppState>, client_id: Option<String>, path: String) -> Result<ClientFileRecord, AppError> {
    save_client_file(&state.db, &state.files_dir, client_id.as_deref(), Path::new(&path))
}

#[tauri::command]
pub fn list_client_files(state: State<'_, AppState>, client_id: Option<String>) -> Result<Vec<ClientFileRecord>, AppError> {
    state.db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, client_id, filename, ext, disk_path, extracted_text, size_bytes, created_at
             FROM client_files WHERE (?1 IS NULL OR client_id = ?1) ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map(params![client_id], |r| {
            Ok(ClientFileRecord {
                id: r.get(0)?, client_id: r.get(1)?, filename: r.get(2)?, ext: r.get(3)?,
                disk_path: r.get(4)?, extracted_text: r.get(5)?, size_bytes: r.get(6)?, created_at: r.get(7)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
    })
}

#[tauri::command]
pub fn delete_client_file(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    let disk_path: Option<String> = state.db.with_conn(|conn| {
        let path = conn.query_row("SELECT disk_path FROM client_files WHERE id = ?1", [&id], |r| r.get(0)).optional()?;
        conn.execute("DELETE FROM client_files WHERE id = ?1", [&id])?;
        Ok(path)
    })?;
    if let Some(p) = disk_path { let _ = std::fs::remove_file(p); }
    Ok(())
}
