use std::path::Path;

use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

use crate::core::vault::chunker::{chunk_plain_text, classify_document, extract_file_chunks, DraftChunk};
pub use crate::core::vault::search::{get_vault_file_detail, load_scoped_chunks, search_vault_chunks, FILE_SELECT_COLS, map_file_row};
use crate::core::vault::types::{
    UpdateVaultFilePayload, UpsertVaultPayload, VaultContents, VaultFileRecord, VaultFolderRecord, VaultRecord,
};
use crate::core::{stem_russian, AppError};
use crate::db::Database;

fn map_vault_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<VaultRecord> {
    Ok(VaultRecord {
        id: r.get(0)?,
        name: r.get(1)?,
        code: r.get(2)?,
        description: r.get(3)?,
        client_id: r.get(4)?,
        created_at: r.get(5)?,
        updated_at: r.get(6)?,
        file_count: r.get(7)?,
        total_size_bytes: r.get(8)?,
        needs_review_count: r.get(9)?,
    })
}

const VAULT_SELECT: &str = "SELECT v.id, v.name, v.code, v.description, v.client_id, v.created_at, v.updated_at,
    (SELECT COUNT(*) FROM vault_files f WHERE f.vault_id = v.id),
    COALESCE((SELECT SUM(size_bytes) FROM vault_files f WHERE f.vault_id = v.id), 0),
    (SELECT COUNT(*) FROM vault_files f WHERE f.vault_id = v.id AND f.needs_review = 1)
    FROM vaults v";

pub fn list_vaults(db: &Database) -> Result<Vec<VaultRecord>, AppError> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(&format!("{VAULT_SELECT} ORDER BY v.updated_at DESC"))?;
        let res = stmt.query_map([], map_vault_row)?.collect::<Result<Vec<_>, _>>().map_err(AppError::from);
        res
    })
}

pub fn get_vault(db: &Database, vault_id: &str) -> Result<VaultRecord, AppError> {
    db.with_conn(|conn| {
        conn.query_row(&format!("{VAULT_SELECT} WHERE v.id = ?1"), [vault_id], map_vault_row)
            .optional()?
            .ok_or_else(|| AppError::NotFound(format!("Архив не найден: {vault_id}")))
    })
}

pub fn upsert_vault(db: &Database, payload: UpsertVaultPayload) -> Result<VaultRecord, AppError> {
    let name = payload.name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("Введите название архива".into()));
    }
    let now = Utc::now().to_rfc3339();
    let id = payload.id.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| Uuid::new_v4().to_string());
    let client_id = payload.client_id.filter(|s| !s.trim().is_empty());
    db.with_conn(|conn| {
        let exists: Option<String> = conn.query_row("SELECT id FROM vaults WHERE id = ?1", [&id], |r| r.get(0)).optional()?;
        if exists.is_some() {
            conn.execute(
                "UPDATE vaults SET name = ?1, code = ?2, description = ?3, client_id = ?4, updated_at = ?5 WHERE id = ?6",
                params![name, payload.code.trim(), payload.description.trim(), client_id, now, id],
            )?;
        } else {
            conn.execute(
                "INSERT INTO vaults (id, name, code, description, client_id, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![id, name, payload.code.trim(), payload.description.trim(), client_id, now, now],
            )?;
        }
        Ok(())
    })?;
    get_vault(db, &id)
}

pub fn delete_vault(db: &Database, vault_storage_root: &Path, vault_id: &str) -> Result<(), AppError> {
    db.with_conn(|conn| {
        conn.execute("DELETE FROM vaults WHERE id = ?1", [vault_id])?;
        Ok(())
    })?;
    let dir = vault_storage_root.join(vault_id);
    if dir.exists() {
        let _ = std::fs::remove_dir_all(dir);
    }
    Ok(())
}

pub fn create_vault_folder(db: &Database, vault_id: &str, name: &str) -> Result<VaultFolderRecord, AppError> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Введите название папки".into()));
    }
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    db.with_conn(|conn| {
        conn.execute("INSERT INTO vault_folders (id, vault_id, name, created_at) VALUES (?1, ?2, ?3, ?4)", params![id, vault_id, trimmed, now])?;
        conn.execute("UPDATE vaults SET updated_at = ?1 WHERE id = ?2", params![now, vault_id])?;
        Ok(())
    })?;
    Ok(VaultFolderRecord { id, vault_id: vault_id.to_string(), name: trimmed.to_string(), created_at: now })
}

pub fn delete_vault_folder(db: &Database, folder_id: &str) -> Result<(), AppError> {
    db.with_conn(|conn| {
        conn.execute("DELETE FROM vault_folders WHERE id = ?1", [folder_id])?;
        Ok(())
    })
}

pub fn list_vault_contents(db: &Database, vault_id: &str) -> Result<VaultContents, AppError> {
    let vault = get_vault(db, vault_id)?;
    let (folders, files) = db.with_conn(|conn| {
        let mut f_stmt = conn.prepare("SELECT id, vault_id, name, created_at FROM vault_folders WHERE vault_id = ?1 ORDER BY name ASC")?;
        let folders = f_stmt.query_map([vault_id], |r| Ok(VaultFolderRecord {
            id: r.get(0)?, vault_id: r.get(1)?, name: r.get(2)?, created_at: r.get(3)?,
        }))?.collect::<Result<Vec<_>, _>>()?;

        let mut file_stmt = conn.prepare(&format!("SELECT {FILE_SELECT_COLS} FROM vault_files WHERE vault_id = ?1 ORDER BY updated_at DESC"))?;
        let files = file_stmt.query_map([vault_id], map_file_row)?.collect::<Result<Vec<_>, _>>()?;
        Ok((folders, files))
    })?;
    Ok(VaultContents { vault, folders, files })
}

pub fn insert_chunks_tx(conn: &rusqlite::Connection, vault_id: &str, file_id: &str, chunks: &[DraftChunk]) -> Result<(), AppError> {
    let mut stmt = conn.prepare(
        "INSERT INTO vault_chunks (id, vault_id, file_id, chunk_index, page_number, location_label, content, stemmed_text)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
    )?;
    for ch in chunks {
        let cid = Uuid::new_v4().to_string();
        let stemmed = stem_russian(&ch.content);
        stmt.execute(params![cid, vault_id, file_id, ch.chunk_index, ch.page_number, ch.location_label, ch.content, stemmed])?;
    }
    Ok(())
}

pub fn import_vault_file(
    db: &Database,
    vault_storage_root: &Path,
    vault_id: &str,
    folder_id: Option<&str>,
    source_path: &Path,
) -> Result<VaultFileRecord, AppError> {
    let extracted = extract_file_chunks(source_path)?;
    let vault_dir = vault_storage_root.join(vault_id);
    std::fs::create_dir_all(&vault_dir)?;

    let file_id = Uuid::new_v4().to_string();
    let dest_name = if extracted.ext.is_empty() { file_id.clone() } else { format!("{file_id}.{}", extracted.ext) };
    let dest_path = vault_dir.join(dest_name);
    std::fs::copy(source_path, &dest_path)?;
    let disk_path = dest_path.to_string_lossy().to_string();
    let now = Utc::now().to_rfc3339();

    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        tx.execute(
            "INSERT INTO vault_files (id, vault_id, folder_id, source_doc_id, filename, ext, disk_path, size_bytes, doc_category, ocr_status, page_count, needs_review, review_note, created_at, updated_at)
             VALUES (?1, ?2, ?3, NULL, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 0, '', ?11, ?11)",
            params![file_id, vault_id, folder_id, extracted.filename, extracted.ext, disk_path, extracted.size_bytes, extracted.doc_category, extracted.ocr_status, extracted.page_count, now],
        )?;
        insert_chunks_tx(&tx, vault_id, &file_id, &extracted.chunks)?;
        tx.execute("UPDATE vaults SET updated_at = ?1 WHERE id = ?2", params![now, vault_id])?;
        tx.commit()?;
        Ok(())
    })?;
    Ok(get_vault_file_detail(db, &file_id)?.file)
}

pub fn attach_legal_doc_to_vault(
    db: &Database,
    vault_id: &str,
    folder_id: Option<&str>,
    doc_id: &str,
) -> Result<VaultFileRecord, AppError> {
    let (title, plain_text): (String, String) = db.with_conn(|conn| {
        conn.query_row("SELECT title, plain_text FROM documents WHERE id = ?1", [doc_id], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?
            .ok_or_else(|| AppError::NotFound(format!("Документ не найден: {doc_id}")))
    })?;
    let chunks = chunk_plain_text(&plain_text, None, 0);
    let doc_category = classify_document(&title, &plain_text);
    let size_bytes = i64::try_from(plain_text.len()).unwrap_or(0);
    let page_count = i64::try_from((plain_text.chars().count() / 2200).max(1)).unwrap_or(1);
    let file_id = Uuid::new_v4().to_string();
    let filename = format!("{title}.legal");
    let now = Utc::now().to_rfc3339();

    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        tx.execute(
            "INSERT INTO vault_files (id, vault_id, folder_id, source_doc_id, filename, ext, disk_path, size_bytes, doc_category, ocr_status, page_count, needs_review, review_note, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 'legal', '', ?6, ?7, 'ready', ?8, 0, '', ?9, ?9)",
            params![file_id, vault_id, folder_id, doc_id, filename, size_bytes, doc_category, page_count, now],
        )?;
        insert_chunks_tx(&tx, vault_id, &file_id, &chunks)?;
        tx.execute("UPDATE vaults SET updated_at = ?1 WHERE id = ?2", params![now, vault_id])?;
        tx.commit()?;
        Ok(())
    })?;
    Ok(get_vault_file_detail(db, &file_id)?.file)
}

pub fn update_vault_file_meta(db: &Database, p: UpdateVaultFilePayload) -> Result<VaultFileRecord, AppError> {
    let now = Utc::now().to_rfc3339();
    db.with_conn(|conn| {
        if let Some(cat) = p.doc_category.as_deref() {
            conn.execute("UPDATE vault_files SET doc_category = ?1, updated_at = ?2 WHERE id = ?3", params![cat, now, p.file_id])?;
        }
        if let Some(folder_opt) = p.folder_id.as_ref() {
            conn.execute("UPDATE vault_files SET folder_id = ?1, updated_at = ?2 WHERE id = ?3", params![folder_opt, now, p.file_id])?;
        }
        if let Some(flag) = p.needs_review {
            conn.execute("UPDATE vault_files SET needs_review = ?1, updated_at = ?2 WHERE id = ?3", params![i64::from(flag), now, p.file_id])?;
        }
        if let Some(note) = p.review_note.as_deref() {
            conn.execute("UPDATE vault_files SET review_note = ?1, updated_at = ?2 WHERE id = ?3", params![note, now, p.file_id])?;
        }
        Ok(())
    })?;
    Ok(get_vault_file_detail(db, &p.file_id)?.file)
}

pub fn delete_vault_file(db: &Database, file_id: &str) -> Result<(), AppError> {
    let disk_path: Option<String> = db.with_conn(|conn| {
        let p = conn.query_row("SELECT disk_path FROM vault_files WHERE id = ?1", [file_id], |r| r.get(0)).optional()?;
        conn.execute("DELETE FROM vault_files WHERE id = ?1", [file_id])?;
        Ok(p)
    })?;
    if let Some(path) = disk_path.filter(|s| !s.is_empty()) {
        let _ = std::fs::remove_file(path);
    }
    Ok(())
}
