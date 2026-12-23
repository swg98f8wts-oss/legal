use std::time::Duration;

use base64::Engine;
use chrono::Utc;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::core::ai::AiConfig;
use crate::core::vault::chunker::{chunk_plain_text, classify_document};
use crate::core::vault::storage::{get_vault_file_detail, insert_chunks_tx};
use crate::core::vault::types::VaultFileRecord;
use crate::core::AppError;
use crate::db::Database;

#[derive(Debug, Clone, Deserialize)]
pub struct OcrPageInput {
    pub page_number: i64,
    pub image_base64: String,
    pub mime: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct OcrProgressEvent {
    pub file_id: String,
    pub current_page: usize,
    pub total_pages: usize,
}

/// Replaces chunks of `file_id` with OCR-extracted page text and marks `ocr_status = 'done'`.
pub fn save_ocr_pages_to_db(
    db: &Database,
    file_id: &str,
    page_texts: &[(i64, String)],
) -> Result<VaultFileRecord, AppError> {
    let detail = get_vault_file_detail(db, file_id)?;
    let vault_id = detail.file.vault_id.clone();
    let mut chunks = Vec::new();
    let mut idx = 0i64;
    let mut preview = String::new();

    for (page_num, text) in page_texts {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            continue;
        }
        if preview.len() < 600 {
            preview.push_str(trimmed);
            preview.push('\n');
        }
        let page_chunks = chunk_plain_text(trimmed, Some(*page_num), idx);
        idx += i64::try_from(page_chunks.len()).unwrap_or(0);
        chunks.extend(page_chunks);
    }

    let next_cat = if detail.file.doc_category == "case_material" && !preview.is_empty() {
        classify_document(&detail.file.filename, &preview)
    } else {
        detail.file.doc_category.clone()
    };
    let page_count = i64::try_from(page_texts.len().max(1)).unwrap_or(1);
    let now = Utc::now().to_rfc3339();

    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        tx.execute("DELETE FROM vault_chunks WHERE file_id = ?1", [file_id])?;
        insert_chunks_tx(&tx, &vault_id, file_id, &chunks)?;
        tx.execute(
            "UPDATE vault_files SET ocr_status = 'done', doc_category = ?1, page_count = ?2, updated_at = ?3 WHERE id = ?4",
            params![next_cat, page_count, now, file_id],
        )?;
        tx.execute("UPDATE vaults SET updated_at = ?1 WHERE id = ?2", params![now, vault_id])?;
        tx.commit()?;
        Ok(())
    })?;

    Ok(get_vault_file_detail(db, file_id)?.file)
}

async fn call_vision_ocr(cfg: &AiConfig, mime: &str, image_base64: &str) -> Result<String, AppError> {
    let endpoint = format!("{}/chat/completions", cfg.base_url.trim_end_matches('/'));
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| AppError::Network(format!("HTTP-клиент OCR: {e}")))?;

    let body = json!({
        "model": cfg.model,
        "temperature": 0.0,
        "messages": [{
            "role": "user",
            "content": [
                {
                    "type": "text",
                    "text": "Дословно перенеси весь текст с этой страницы документа на русском языке, сохраняя номера пунктов, даты, реквизиты и структуру таблиц. Не добавляй вступлений и комментариев."
                },
                {
                    "type": "image_url",
                    "image_url": { "url": format!("data:{mime};base64,{image_base64}") }
                }
            ]
        }]
    });

    let resp = client
        .post(&endpoint)
        .header("Authorization", format!("Bearer {}", cfg.api_key))
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| AppError::Network(format!("Ошибка запроса Vision OCR: {e}")))?;

    let status = resp.status();
    let payload_text = resp.text().await.map_err(|e| AppError::Network(e.to_string()))?;
    if !status.is_success() {
        return Err(AppError::Network(format!("Vision OCR вернул HTTP {status}: {payload_text}")));
    }

    let parsed: Value = serde_json::from_str(&payload_text)
        .map_err(|e| AppError::Network(format!("Некорректный JSON ответа OCR: {e}")))?;
    let text = parsed
        .pointer("/choices/0/message/content")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    Ok(text)
}

/// Runs Vision OCR on supplied pages (or directly reads disk image for `.png`/`.jpg`/`.webp`),
/// persisting recognized chunks permanently in SQLite FTS5.
pub async fn run_vision_ocr<F>(
    db: &Database,
    cfg: &AiConfig,
    file_id: &str,
    mut pages: Vec<OcrPageInput>,
    mut on_progress: F,
) -> Result<VaultFileRecord, AppError>
where
    F: FnMut(OcrProgressEvent),
{
    if cfg.mode == "local_demo" || cfg.api_key.trim().is_empty() {
        return Err(AppError::Validation(
            "Для распознавания сканов (Vision OCR) подключите API-ключ модели с поддержкой изображений в «Настройки → ИИ-модель».".into(),
        ));
    }

    let detail = get_vault_file_detail(db, file_id)?;
    if pages.is_empty() {
        let ext = detail.file.ext.to_ascii_lowercase();
        let mime = match ext.as_str() {
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "webp" => "image/webp",
            _ => {
                return Err(AppError::Validation(
                    "Не переданы изображения страниц для распознавания PDF.".into(),
                ))
            }
        };
        let bytes = std::fs::read(&detail.file.disk_path)?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
        pages.push(OcrPageInput { page_number: 1, image_base64: b64, mime: mime.to_string() });
    }

    let total = pages.len();
    let mut results = Vec::with_capacity(total);
    for (idx, p) in pages.iter().enumerate() {
        on_progress(OcrProgressEvent { file_id: file_id.to_string(), current_page: idx + 1, total_pages: total });
        let recognized = call_vision_ocr(cfg, &p.mime, &p.image_base64).await?;
        results.push((p.page_number, recognized));
    }

    save_ocr_pages_to_db(db, file_id, &results)
}
