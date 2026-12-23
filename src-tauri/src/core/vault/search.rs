use std::collections::HashSet;

use rusqlite::{params, OptionalExtension};

use crate::core::vault::types::{VaultChunkRecord, VaultFileDetail, VaultFileRecord, VaultSearchHit};
use crate::core::{stem_russian, AppError};
use crate::db::Database;

pub fn map_file_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<VaultFileRecord> {
    Ok(VaultFileRecord {
        id: r.get(0)?,
        vault_id: r.get(1)?,
        folder_id: r.get(2)?,
        source_doc_id: r.get(3)?,
        filename: r.get(4)?,
        ext: r.get(5)?,
        disk_path: r.get(6)?,
        size_bytes: r.get(7)?,
        doc_category: r.get(8)?,
        ocr_status: r.get(9)?,
        page_count: r.get(10)?,
        needs_review: r.get::<_, i64>(11)? != 0,
        review_note: r.get(12)?,
        created_at: r.get(13)?,
        updated_at: r.get(14)?,
    })
}

pub const FILE_SELECT_COLS: &str = "id, vault_id, folder_id, source_doc_id, filename, ext, disk_path,
    size_bytes, doc_category, ocr_status, page_count, needs_review, review_note, created_at, updated_at";

pub fn get_vault_file_detail(db: &Database, file_id: &str) -> Result<VaultFileDetail, AppError> {
    db.with_conn(|conn| {
        let sql = format!("SELECT {FILE_SELECT_COLS} FROM vault_files WHERE id = ?1");
        let file = conn
            .query_row(&sql, [file_id], map_file_row)
            .optional()?
            .ok_or_else(|| AppError::NotFound(format!("Файл архива не найден: {file_id}")))?;
        let mut stmt = conn.prepare(
            "SELECT id, vault_id, file_id, chunk_index, page_number, location_label, content
             FROM vault_chunks WHERE file_id = ?1 ORDER BY chunk_index ASC",
        )?;
        let chunks = stmt
            .query_map([file_id], |r| {
                Ok(VaultChunkRecord {
                    id: r.get(0)?,
                    vault_id: r.get(1)?,
                    file_id: r.get(2)?,
                    chunk_index: r.get(3)?,
                    page_number: r.get(4)?,
                    location_label: r.get(5)?,
                    content: r.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(VaultFileDetail { file, chunks })
    })
}

pub fn load_scoped_chunks(
    db: &Database,
    vault_id: &str,
    file_ids: &[String],
) -> Result<Vec<(VaultChunkRecord, String)>, AppError> {
    let filter: HashSet<&str> = file_ids.iter().map(String::as_str).collect();
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT c.id, c.vault_id, c.file_id, c.chunk_index, c.page_number, c.location_label, c.content, f.filename
             FROM vault_chunks c
             JOIN vault_files f ON f.id = c.file_id
             WHERE c.vault_id = ?1
             ORDER BY f.filename ASC, c.chunk_index ASC",
        )?;
        let rows = stmt
            .query_map([vault_id], |r| {
                Ok((
                    VaultChunkRecord {
                        id: r.get(0)?,
                        vault_id: r.get(1)?,
                        file_id: r.get(2)?,
                        chunk_index: r.get(3)?,
                        page_number: r.get(4)?,
                        location_label: r.get(5)?,
                        content: r.get(6)?,
                    },
                    r.get::<_, String>(7)?,
                ))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows
            .into_iter()
            .filter(|(c, _)| filter.is_empty() || filter.contains(c.file_id.as_str()))
            .collect())
    })
}

fn build_fts_query(raw: &str) -> String {
    let stemmed = stem_russian(raw);
    let tokens: Vec<String> = stemmed
        .split_whitespace()
        .filter(|t| t.chars().count() >= 2)
        .take(10)
        .map(|t| format!("\"{}\"*", t.replace('"', "")))
        .collect();
    tokens.join(" OR ")
}

/// Strictly isolated FTS5 search within a single `vault_id` and optional `file_ids` subset.
pub fn search_vault_chunks(
    db: &Database,
    vault_id: &str,
    query: &str,
    file_ids: &[String],
    limit: usize,
) -> Result<Vec<VaultSearchHit>, AppError> {
    let fts_q = build_fts_query(query);
    if fts_q.is_empty() {
        return Ok(Vec::new());
    }
    let filter: HashSet<&str> = file_ids.iter().map(String::as_str).collect();
    let fetch_lim = i64::try_from((limit.max(1) * 4).min(200)).unwrap_or(60);

    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT chunk_id, file_id, filename, location_label, content
             FROM vault_chunks_fts
             WHERE vault_id = ?1 AND vault_chunks_fts MATCH ?2
             ORDER BY bm25(vault_chunks_fts) ASC
             LIMIT ?3",
        )?;
        let rows = stmt
            .query_map(params![vault_id, fts_q, fetch_lim], |r| {
                Ok(VaultSearchHit {
                    chunk_id: r.get(0)?,
                    file_id: r.get(1)?,
                    filename: r.get(2)?,
                    location_label: r.get(3)?,
                    content: r.get(4)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows
            .into_iter()
            .filter(|h| filter.is_empty() || filter.contains(h.file_id.as_str()))
            .take(limit)
            .collect())
    })
}
