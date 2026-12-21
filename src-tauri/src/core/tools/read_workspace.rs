use rusqlite::{params, OptionalExtension, Row};
use serde_json::{json, Value};

use crate::core::{stem_russian, AppError};
use crate::db::Database;

fn map_client(r: &Row<'_>) -> rusqlite::Result<Value> {
    Ok(json!({
        "id": r.get::<_, String>(0)?, "kind": r.get::<_, String>(1)?,
        "name": r.get::<_, String>(2)?, "short_name": r.get::<_, String>(3)?,
        "inn": r.get::<_, String>(4)?, "ogrn": r.get::<_, String>(5)?,
        "kpp": r.get::<_, String>(6)?, "address": r.get::<_, String>(7)?,
        "phone": r.get::<_, String>(8)?, "email": r.get::<_, String>(9)?,
        "contact_person": r.get::<_, String>(10)?, "matter_summary": r.get::<_, String>(11)?
    }))
}

fn map_client_file(r: &Row<'_>) -> rusqlite::Result<Value> {
    Ok(json!({
        "id": r.get::<_, String>(0)?, "client_id": r.get::<_, Option<String>>(1)?,
        "filename": r.get::<_, String>(2)?, "ext": r.get::<_, String>(3)?,
        "extracted_text": r.get::<_, String>(4)?, "size_bytes": r.get::<_, i64>(5)?,
        "created_at": r.get::<_, String>(6)?
    }))
}

pub fn tool_list_clients(db: &Database, args: &Value) -> Result<Value, AppError> {
    let pat = args.get("query").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(|q| format!("%{q}%"));
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, kind, name, short_name, inn, ogrn, kpp, address, phone, email, contact_person, matter_summary
             FROM clients WHERE (?1 IS NULL OR name LIKE ?1 OR short_name LIKE ?1 OR inn LIKE ?1 OR matter_summary LIKE ?1)
             ORDER BY updated_at DESC",
        )?;
        Ok(json!({ "items": stmt.query_map(params![pat], map_client)?.collect::<Result<Vec<_>, _>>()? }))
    })
}

pub fn tool_get_client(db: &Database, args: &Value) -> Result<Value, AppError> {
    let client_id = args.get("client_id").and_then(Value::as_str).unwrap_or("").trim();
    if client_id.is_empty() {
        return Err(AppError::Validation("Требуется параметр client_id".into()));
    }
    db.with_conn(|conn| {
        conn.query_row(
            "SELECT id, kind, name, short_name, inn, ogrn, kpp, address, phone, email, contact_person, matter_summary
             FROM clients WHERE id = ?1",
            [client_id],
            map_client,
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Доверитель '{client_id}' не найден")))
    })
}

pub fn tool_list_documents(db: &Database, args: &Value) -> Result<Value, AppError> {
    let client_id = args.get("client_id").and_then(Value::as_str).filter(|s| !s.trim().is_empty());
    let pat = args.get("query").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(|q| format!("%{q}%"));
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, title, doc_type, client_id, template_id, claim_amount_kopecks,
                    state_duty_kopecks, court_type, created_at, updated_at
             FROM documents WHERE (?1 IS NULL OR client_id = ?1)
               AND (?2 IS NULL OR title LIKE ?2 OR plain_text LIKE ?2)
             ORDER BY updated_at DESC LIMIT 50",
        )?;
        let rows = stmt.query_map(params![client_id, pat], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?, "title": r.get::<_, String>(1)?,
                "doc_type": r.get::<_, String>(2)?, "client_id": r.get::<_, Option<String>>(3)?,
                "template_id": r.get::<_, Option<String>>(4)?, "claim_amount_kopecks": r.get::<_, Option<i64>>(5)?,
                "state_duty_kopecks": r.get::<_, Option<i64>>(6)?, "court_type": r.get::<_, Option<String>>(7)?,
                "created_at": r.get::<_, String>(8)?, "updated_at": r.get::<_, String>(9)?
            }))
        })?;
        Ok(json!({ "items": rows.collect::<Result<Vec<_>, _>>()? }))
    })
}

pub fn tool_read_document(db: &Database, args: &Value) -> Result<Value, AppError> {
    let doc_id = args.get("doc_id").and_then(Value::as_str).unwrap_or("").trim();
    if doc_id.is_empty() {
        return Err(AppError::Validation("Требуется параметр doc_id".into()));
    }
    db.with_conn(|conn| {
        conn.query_row(
            "SELECT id, title, doc_type, client_id, template_id, content_json, plain_text,
                    claim_amount_kopecks, state_duty_kopecks, court_type, created_at, updated_at
             FROM documents WHERE id = ?1",
            [doc_id],
            |r| {
                Ok(json!({
                    "id": r.get::<_, String>(0)?, "title": r.get::<_, String>(1)?,
                    "doc_type": r.get::<_, String>(2)?, "client_id": r.get::<_, Option<String>>(3)?,
                    "template_id": r.get::<_, Option<String>>(4)?, "content_json": r.get::<_, String>(5)?,
                    "plain_text": r.get::<_, String>(6)?, "claim_amount_kopecks": r.get::<_, Option<i64>>(7)?,
                    "state_duty_kopecks": r.get::<_, Option<i64>>(8)?, "court_type": r.get::<_, Option<String>>(9)?,
                    "created_at": r.get::<_, String>(10)?, "updated_at": r.get::<_, String>(11)?
                }))
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Документ '{doc_id}' не найден")))
    })
}

pub fn tool_search_client_files(db: &Database, args: &Value) -> Result<Value, AppError> {
    let client_id = args.get("client_id").and_then(Value::as_str).filter(|s| !s.trim().is_empty());
    let query = args.get("query").and_then(Value::as_str).unwrap_or("").trim();
    let stemmed = stem_russian(query);
    let pat = if query.is_empty() { None } else { Some(format!("%{query}%")) };

    db.with_conn(|conn| {
        let mut items = Vec::new();
        if !stemmed.is_empty() {
            let mut stmt = conn.prepare(
                "SELECT cf.id, cf.client_id, cf.filename, cf.ext, cf.extracted_text, cf.size_bytes, cf.created_at
                 FROM client_files cf JOIN client_files_fts f ON f.rowid = cf.rowid
                 WHERE client_files_fts MATCH ?1 AND (?2 IS NULL OR cf.client_id = ?2)
                 ORDER BY bm25(client_files_fts) LIMIT 20",
            )?;
            for row in stmt.query_map(params![stemmed, client_id], map_client_file)? { items.push(row?); }
        }
        if items.is_empty() {
            let mut stmt = conn.prepare(
                "SELECT id, client_id, filename, ext, extracted_text, size_bytes, created_at
                 FROM client_files WHERE (?1 IS NULL OR client_id = ?1)
                   AND (?2 IS NULL OR filename LIKE ?2 OR extracted_text LIKE ?2)
                 ORDER BY created_at DESC LIMIT 20",
            )?;
            for row in stmt.query_map(params![client_id, pat], map_client_file)? { items.push(row?); }
        }
        Ok(json!({ "items": items }))
    })
}
