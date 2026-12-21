use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::core::docx_parse::extract_plain_text_from_tiptap;
use crate::core::{calculate_state_duty, AppError, ClaimKind, CourtType, PartyKind, StateDutyRequest};
use crate::db::Database;

fn make_text_block(kind: &str, level: Option<u64>, text: &str) -> Value {
    let mut obj = serde_json::Map::new();
    obj.insert("type".into(), json!(kind));
    if let Some(lvl) = level {
        obj.insert("attrs".into(), json!({ "level": lvl }));
    }
    if !text.is_empty() {
        obj.insert("content".into(), json!([{ "type": "text", "text": text }]));
    }
    Value::Object(obj)
}

/// Converts flexible `content_blocks` (TipTap doc, array of `{type,text,level}`, or strings) to valid TipTap JSON.
/// Never emits illegal empty ProseMirror text nodes (`{"type":"text","text":""}`) or empty root docs.
pub fn blocks_to_tiptap(blocks: &Value) -> Value {
    if blocks.get("type").and_then(Value::as_str) == Some("doc") {
        let non_empty = blocks.get("content").and_then(Value::as_array).is_some_and(|a| !a.is_empty());
        return if non_empty { blocks.clone() } else { json!({ "type": "doc", "content": [{ "type": "paragraph" }] }) };
    }
    let mut nodes: Vec<Value> = blocks.as_array().map(|arr| {
        arr.iter().map(|b| match b {
            Value::String(s) => make_text_block("paragraph", None, s),
            Value::Object(obj) if obj.contains_key("content") => b.clone(),
            Value::Object(obj) => {
                let text = obj.get("text").and_then(Value::as_str).unwrap_or("");
                if obj.get("type").and_then(Value::as_str) == Some("heading") {
                    make_text_block("heading", Some(obj.get("level").and_then(Value::as_u64).unwrap_or(1)), text)
                } else {
                    make_text_block("paragraph", None, text)
                }
            }
            _ => json!({ "type": "paragraph" }),
        }).collect()
    }).unwrap_or_default();
    if nodes.is_empty() {
        nodes.push(json!({ "type": "paragraph" }));
    }
    json!({ "type": "doc", "content": nodes })
}

fn parse_claim_kopecks(args: &Value) -> Option<i64> {
    args.get("claim_amount_kopecks").and_then(Value::as_i64)
        .or_else(|| args.get("claim_amount").and_then(Value::as_f64).map(|r| (r * 100.0).round() as i64))
}

pub fn tool_create_document(db: &Database, args: &Value) -> Result<Value, AppError> {
    let title = args.get("title").and_then(Value::as_str).unwrap_or("").trim();
    if title.is_empty() { return Err(AppError::Validation("Параметр title обязателен".into())); }
    let doc_type = args.get("doc_type").and_then(Value::as_str).unwrap_or("other");
    let client_id = args.get("client_id").and_then(Value::as_str).filter(|s| !s.trim().is_empty());
    let template_id = args.get("template_id").and_then(Value::as_str).filter(|s| !s.trim().is_empty());
    let court_type = args.get("court_type").and_then(Value::as_str).filter(|s| !s.trim().is_empty());
    let claim_amount_kopecks = parse_claim_kopecks(args);

    let state_duty_kopecks = match (claim_amount_kopecks, court_type) {
        (Some(amt), Some(ct)) if amt > 0 => {
            let court = if ct == "arbitrazh" { CourtType::Arbitrazh } else { CourtType::Soyu };
            calculate_state_duty(StateDutyRequest {
                court_type: court, claim_kind: ClaimKind::Property, party_kind: PartyKind::Organization,
                claim_amount_kopecks: Some(amt), is_consumer_zozpp: false,
            }).ok().map(|r| r.duty_kopecks)
        }
        _ => None,
    };

    let tiptap = blocks_to_tiptap(args.get("content_blocks").unwrap_or(&json!([])));
    let (content_json, plain_text) = (serde_json::to_string(&tiptap)?, extract_plain_text_from_tiptap(&tiptap));
    let (id, now) = (Uuid::new_v4().to_string(), Utc::now().to_rfc3339());

    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO documents
                (id, title, doc_type, client_id, template_id, content_json, plain_text,
                 claim_amount_kopecks, state_duty_kopecks, court_type, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![id, title, doc_type, client_id, template_id, content_json, plain_text,
                    claim_amount_kopecks, state_duty_kopecks, court_type, now, now],
        )?;
        Ok(())
    })?;
    Ok(json!({
        "id": id, "title": title, "doc_type": doc_type, "client_id": client_id,
        "claim_amount_kopecks": claim_amount_kopecks, "state_duty_kopecks": state_duty_kopecks,
        "court_type": court_type, "created_at": now
    }))
}

pub fn tool_update_document(db: &Database, args: &Value) -> Result<Value, AppError> {
    let doc_id = args.get("doc_id").and_then(Value::as_str).unwrap_or("").trim();
    if doc_id.is_empty() { return Err(AppError::Validation("Требуется параметр doc_id".into())); }
    let raw_blocks = args.get("content_blocks").filter(|v| !v.is_null())
        .ok_or_else(|| AppError::Validation("Требуется параметр content_blocks".into()))?;
    let tiptap = blocks_to_tiptap(raw_blocks);
    let (new_json, new_plain) = (serde_json::to_string(&tiptap)?, extract_plain_text_from_tiptap(&tiptap));
    let (version_id, now) = (Uuid::new_v4().to_string(), Utc::now().to_rfc3339());

    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        let prev_json: String = tx.query_row("SELECT content_json FROM documents WHERE id = ?1", [doc_id], |r| r.get(0))
            .optional()?.ok_or_else(|| AppError::NotFound(format!("Документ '{doc_id}' не найден")))?;
        tx.execute("INSERT INTO document_versions (id, document_id, content_json, source, created_at) VALUES (?1, ?2, ?3, 'ai_before_edit', ?4)", params![version_id, doc_id, prev_json, now])?;
        tx.execute("UPDATE documents SET content_json = ?1, plain_text = ?2, updated_at = ?3 WHERE id = ?4", params![new_json, new_plain, now, doc_id])?;
        tx.commit()?;
        Ok(())
    })?;
    Ok(json!({ "id": doc_id, "version_id": version_id, "updated_at": now }))
}

pub fn tool_assign_document_client(db: &Database, args: &Value) -> Result<Value, AppError> {
    let doc_id = args.get("doc_id").and_then(Value::as_str).unwrap_or("").trim();
    let client_id = args.get("client_id").and_then(Value::as_str).filter(|s| !s.trim().is_empty());
    if doc_id.is_empty() { return Err(AppError::Validation("Требуется параметр doc_id".into())); }
    let now = Utc::now().to_rfc3339();
    db.with_conn(|conn| {
        if conn.execute("UPDATE documents SET client_id = ?1, updated_at = ?2 WHERE id = ?3", params![client_id, now, doc_id])? == 0 {
            return Err(AppError::NotFound(format!("Документ '{doc_id}' не найден")));
        }
        Ok(())
    })?;
    Ok(json!({ "doc_id": doc_id, "client_id": client_id }))
}

/// Atomically restores a document's `content_json` and `plain_text` from a saved `document_versions` snapshot.
pub fn restore_document_version(db: &Database, doc_id: &str, version_id: &str) -> Result<Value, AppError> {
    let now = Utc::now().to_rfc3339();
    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        let saved_json: String = tx.query_row("SELECT content_json FROM document_versions WHERE id = ?1 AND document_id = ?2", [version_id, doc_id], |r| r.get(0))
            .optional()?.ok_or_else(|| AppError::NotFound(format!("Версия '{version_id}' для документа '{doc_id}' не найдена")))?;
        let plain_text = extract_plain_text_from_tiptap(&serde_json::from_str::<Value>(&saved_json)?);
        tx.execute("UPDATE documents SET content_json = ?1, plain_text = ?2, updated_at = ?3 WHERE id = ?4", params![saved_json, plain_text, now, doc_id])?;
        tx.commit()?;
        Ok(json!({ "id": doc_id, "restored_version_id": version_id, "content_json": saved_json, "updated_at": now }))
    })
}
