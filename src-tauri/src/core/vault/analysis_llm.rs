use std::collections::HashSet;
use std::time::Duration;

use chrono::Utc;
use rusqlite::params;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::core::ai::AiConfig;
use crate::core::vault::analysis::{
    extract_json_value, run_local_review_table, run_local_timeline, save_vault_analysis,
    AnalysisProgressEvent, ReviewColumnInput,
};
use crate::core::vault::chat_tools::register_source_ref;
use crate::core::vault::citations::lookup_source_ref;
use crate::core::vault::storage::{get_vault, get_vault_file_detail, list_vault_contents, load_scoped_chunks};
use crate::core::vault::types::VaultAnalysisRecord;
use crate::core::AppError;
use crate::db::Database;

async fn call_llm_text(cfg: &AiConfig, system: &str, user: &str) -> Result<String, AppError> {
    let endpoint = format!("{}/chat/completions", cfg.base_url.trim_end_matches('/'));
    let client = reqwest::Client::builder().timeout(Duration::from_secs(120)).build().map_err(|e| AppError::Network(e.to_string()))?;
    let body = json!({
        "model": cfg.model,
        "temperature": 0.1,
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": user }
        ]
    });
    let resp = client.post(&endpoint).header("Authorization", format!("Bearer {}", cfg.api_key)).json(&body).send().await.map_err(|e| AppError::Network(e.to_string()))?;
    let status = resp.status();
    let raw = resp.text().await.map_err(|e| AppError::Network(e.to_string()))?;
    if !status.is_success() {
        return Err(AppError::Network(format!("ИИ-провайдер вернул HTTP {status}: {raw}")));
    }
    let parsed: Value = serde_json::from_str(&raw).map_err(|e| AppError::Network(e.to_string()))?;
    Ok(parsed.pointer("/choices/0/message/content").and_then(Value::as_str).unwrap_or("").to_string())
}

pub async fn run_review_table_analysis<F>(
    db: &Database,
    cfg: &AiConfig,
    vault_id: &str,
    analysis_id: Option<&str>,
    title: &str,
    file_ids: &[String],
    columns: &[ReviewColumnInput],
    mut on_progress: F,
) -> Result<VaultAnalysisRecord, AppError>
where
    F: FnMut(AnalysisProgressEvent),
{
    if cfg.mode != "openai" || cfg.api_key.trim().is_empty() {
        return run_local_review_table(db, vault_id, analysis_id, title, file_ids, columns);
    }

    let contents = list_vault_contents(db, vault_id)?;
    let filter: HashSet<&str> = file_ids.iter().map(String::as_str).collect();
    let files: Vec<_> = contents.files.into_iter().filter(|f| filter.is_empty() || filter.contains(f.id.as_str())).collect();
    let total = files.len();
    let cols_desc: String = columns.iter().map(|c| format!("- id=\"{}\", колонка «{}»: {}", c.id, c.name, c.prompt)).collect::<Vec<_>>().join("\n");

    let mut rows = Vec::new();
    for (idx, f) in files.iter().enumerate() {
        on_progress(AnalysisProgressEvent { vault_id: vault_id.to_string(), current: idx + 1, total, filename: f.filename.clone() });
        let detail = get_vault_file_detail(db, &f.id)?;
        let mut cells_map = serde_json::Map::new();

        if detail.chunks.is_empty() {
            for col in columns {
                cells_map.insert(col.id.clone(), json!({ "value": if f.ocr_status == "needs_ocr" { "Требуется OCR скана" } else { "Нет текста" }, "file_id": f.id, "chunk_id": null, "location_label": "", "quote": "", "needs_review": f.ocr_status == "needs_ocr" }));
            }
        } else {
            let mut refs = Vec::new();
            let mut doc_text = String::new();
            for ch in detail.chunks.iter().take(18) {
                let sid = register_source_ref(&mut refs, &f.id, &ch.id, &f.filename, &ch.location_label);
                doc_text.push_str(&format!("\n[{sid} | {}]\n{}\n", ch.location_label, ch.content));
            }
            let system = "Ты — юридический аналитик Review Table. Извлеки ответы строго из фрагментов документа и верни ТОЛЬКО JSON: {\"cells\": [{\"column_id\": \"...\", \"value\": \"краткий ответ\", \"source_ref\": \"S1\", \"quote\": \"дословная цитата до 90 знаков\", \"needs_review\": false}]}. Если данных нет, пиши \"Не указано\" и source_ref: \"\".";
            let user = format!("Файл: {}\n\nКолонки:\n{cols_desc}\n\nФрагменты:\n{doc_text}", f.filename);
            let parsed_cells = call_llm_text(cfg, system, &user).await.ok().and_then(|s| extract_json_value(&s));
            let cell_arr = parsed_cells.as_ref().and_then(|v| v.get("cells")).and_then(Value::as_array);

            for col in columns {
                let found = cell_arr.and_then(|arr| arr.iter().find(|c| c.get("column_id").and_then(Value::as_str) == Some(col.id.as_str())));
                if let Some(c) = found {
                    let sref = c.get("source_ref").and_then(Value::as_str).unwrap_or("");
                    let resolved = lookup_source_ref(&refs, sref);
                    cells_map.insert(col.id.clone(), json!({
                        "value": c.get("value").and_then(Value::as_str).unwrap_or("Не указано"),
                        "file_id": f.id,
                        "chunk_id": resolved.map(|r| r.chunk_id.clone()),
                        "location_label": resolved.map(|r| r.location_label.clone()).unwrap_or_default(),
                        "quote": c.get("quote").and_then(Value::as_str).unwrap_or(""),
                        "needs_review": c.get("needs_review").and_then(Value::as_bool).unwrap_or(false)
                    }));
                } else {
                    cells_map.insert(col.id.clone(), json!({ "value": "Не указано", "file_id": f.id, "chunk_id": null, "location_label": "", "quote": "", "needs_review": false }));
                }
            }
        }
        rows.push(json!({ "file_id": f.id, "filename": f.filename, "doc_category": f.doc_category, "needs_review": f.needs_review, "cells": cells_map }));
    }

    let payload = json!({ "columns": columns, "rows": rows, "mode": "openai" });
    save_vault_analysis(db, analysis_id, vault_id, "review_table", title, file_ids, &payload)
}

pub async fn run_timeline_analysis(
    db: &Database,
    cfg: &AiConfig,
    vault_id: &str,
    title: &str,
    file_ids: &[String],
) -> Result<VaultAnalysisRecord, AppError> {
    if cfg.mode != "openai" || cfg.api_key.trim().is_empty() {
        return run_local_timeline(db, vault_id, title, file_ids);
    }
    let chunks = load_scoped_chunks(db, vault_id, file_ids)?;
    let mut refs = Vec::new();
    let mut corpus = String::new();
    for (ch, fname) in chunks.iter().take(30) {
        let sid = register_source_ref(&mut refs, &ch.file_id, &ch.id, fname, &ch.location_label);
        corpus.push_str(&format!("\n[{sid} | {fname}, {}]\n{}\n", ch.location_label, ch.content));
        if corpus.chars().count() > 26_000 { break; }
    }
    let system = "Составь процессуальную хронологию дела строго по фрагментам. Верни ТОЛЬКО JSON: {\"events\": [{\"date\": \"YYYY-MM-DD\", \"display_date\": \"DD.MM.YYYY\", \"event\": \"краткий заголовок\", \"summary\": \"суть события\", \"source_ref\": \"S1\", \"quote\": \"цитата до 90 знаков\"}]}. Сортируй по дате.";
    let raw = call_llm_text(cfg, system, &corpus).await?;
    let mut events = Vec::new();
    if let Some(arr) = extract_json_value(&raw).and_then(|v| v.get("events").cloned()).and_then(|v| v.as_array().cloned()) {
        for ev in arr {
            let sref = ev.get("source_ref").and_then(Value::as_str).unwrap_or("");
            let resolved = lookup_source_ref(&refs, sref);
            events.push(json!({
                "date": ev.get("date").and_then(Value::as_str).unwrap_or(""),
                "display_date": ev.get("display_date").and_then(Value::as_str).unwrap_or(""),
                "event": ev.get("event").and_then(Value::as_str).unwrap_or(""),
                "summary": ev.get("summary").and_then(Value::as_str).unwrap_or(""),
                "file_id": resolved.map(|r| r.file_id.clone()),
                "filename": resolved.map(|r| r.filename.clone()).unwrap_or_default(),
                "chunk_id": resolved.map(|r| r.chunk_id.clone()),
                "location_label": resolved.map(|r| r.location_label.clone()).unwrap_or_default(),
                "quote": ev.get("quote").and_then(Value::as_str).unwrap_or("")
            }));
        }
    }
    events.sort_by(|a, b| a.get("date").and_then(Value::as_str).unwrap_or("").cmp(b.get("date").and_then(Value::as_str).unwrap_or("")));
    let payload = json!({ "events": events, "mode": "openai" });
    save_vault_analysis(db, None, vault_id, "timeline", title, file_ids, &payload)
}

/// Drafts a new editable Legal document grounded strictly in selected Vault files and returns its `document_id`.
pub async fn draft_document_from_vault(
    db: &Database,
    cfg: &AiConfig,
    vault_id: &str,
    file_ids: &[String],
    doc_type: &str,
    title: &str,
    instruction: &str,
) -> Result<String, AppError> {
    let vault = get_vault(db, vault_id)?;
    let chunks = load_scoped_chunks(db, vault_id, file_ids)?;
    let mut body_text = String::new();

    if cfg.mode == "openai" && !cfg.api_key.trim().is_empty() {
        let mut corpus = String::new();
        for (ch, fname) in chunks.iter().take(24) {
            corpus.push_str(&format!("\n[{} | {}]\n{}\n", fname, ch.location_label, ch.content));
            if corpus.chars().count() > 24_000 { break; }
        }
        let system = "Подготовь чистый юридический документ по праву РФ на основании предоставленных материалов дела. Разделяй абзацы пустой строкой, без markdown-символов # и **.";
        let user = format!("Название документа: {title}\nТип: {doc_type}\nЗадача юриста: {instruction}\n\nМатериалы архива:\n{corpus}");
        body_text = call_llm_text(cfg, system, &user).await?;
    } else {
        body_text.push_str(&format!("{title}\n\nПодготовлено по материалам архива «{}».\n", vault.name));
        if !instruction.trim().is_empty() {
            body_text.push_str(&format!("Задача: {instruction}\n"));
        }
        for (ch, fname) in chunks.iter().take(8) {
            let ex: String = ch.content.chars().take(320).collect();
            body_text.push_str(&format!("\nИсточник: {fname} ({})\n{ex}\n", ch.location_label));
        }
    }

    let mut nodes = vec![json!({ "type": "heading", "attrs": { "level": 1 }, "content": [{ "type": "text", "text": title }] })];
    for p in body_text.split('\n').map(str::trim).filter(|s| !s.is_empty()) {
        nodes.push(json!({ "type": "paragraph", "content": [{ "type": "text", "text": p }] }));
    }
    let content_json = serde_json::to_string(&json!({ "type": "doc", "content": nodes }))?;
    let doc_id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();

    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO documents (id, title, doc_type, client_id, template_id, content_json, plain_text, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7, ?8)",
            params![doc_id, title, doc_type, vault.client_id, content_json, body_text, now, now],
        )?;
        Ok(())
    })?;
    Ok(doc_id)
}
