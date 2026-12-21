use std::path::Path;

use chrono::Utc;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::core::docx_parse::{extract_plain_text_from_tiptap, parse_docx_to_tiptap};
use crate::core::{stem_russian, AppError};
use crate::db::Database;

const PDF_NO_TEXT_MSG: &str =
    "Файл не содержит текстового слоя (скан) — OCR не поддерживается в v1";

/// Extracted text payload from an imported `.docx`, `.txt`, `.md`, or text `.pdf` file.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportedFile {
    pub filename: String,
    pub ext: String,
    pub text: String,
    pub size_bytes: u64,
}

/// Persisted record in `client_files`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClientFileRecord {
    pub id: String,
    pub client_id: Option<String>,
    pub filename: String,
    pub ext: String,
    pub disk_path: String,
    pub extracted_text: String,
    pub size_bytes: i64,
    pub created_at: String,
}

/// Imports a `.docx` file directly into TipTap ProseMirror JSON.
pub fn import_docx_to_tiptap(path: &Path) -> Result<Value, AppError> {
    parse_docx_to_tiptap(path)
}

fn extract_pdf_text(path: &Path) -> Result<String, AppError> {
    let doc = lopdf::Document::load(path)
        .map_err(|e| AppError::Validation(format!("Некорректный PDF-файл: {e}")))?;
    let pages: Vec<u32> = doc.get_pages().keys().copied().collect();
    if pages.is_empty() {
        return Err(AppError::PdfNoTextLayer(PDF_NO_TEXT_MSG.into()));
    }
    let extracted = doc.extract_text(&pages).unwrap_or_else(|_| {
        pages
            .iter()
            .filter_map(|&p| doc.extract_text(&[p]).ok())
            .collect::<Vec<_>>()
            .join("\n")
    });
    let trimmed = extracted.trim();
    if trimmed.is_empty() {
        return Err(AppError::PdfNoTextLayer(PDF_NO_TEXT_MSG.into()));
    }
    Ok(trimmed.to_string())
}

/// Extracts plain UTF-8 text from `.docx`, `.txt`, `.md`, or text-layer `.pdf`.
pub fn import_file_text(path: &Path) -> Result<ImportedFile, AppError> {
    let meta = std::fs::metadata(path)?;
    let filename = path.file_name().and_then(|s| s.to_str()).unwrap_or("unnamed").to_string();
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();

    let text = match ext.as_str() {
        "txt" | "md" => std::fs::read_to_string(path)?,
        "docx" => extract_plain_text_from_tiptap(&import_docx_to_tiptap(path)?),
        "pdf" => extract_pdf_text(path)?,
        other => return Err(AppError::Validation(format!("Неподдерживаемый формат файла: .{other}"))),
    };

    Ok(ImportedFile { filename, ext, text, size_bytes: meta.len() })
}

/// Copies `source_path` into `storage_dir`, extracts & stems text, and persists into `client_files`.
pub fn save_client_file(
    db: &Database,
    storage_dir: &Path,
    client_id: Option<&str>,
    source_path: &Path,
) -> Result<ClientFileRecord, AppError> {
    let imported = import_file_text(source_path)?;
    std::fs::create_dir_all(storage_dir)?;

    let id = Uuid::new_v4().to_string();
    let dest_name = if imported.ext.is_empty() { id.clone() } else { format!("{id}.{}", imported.ext) };
    let dest_path = storage_dir.join(dest_name);
    std::fs::copy(source_path, &dest_path)?;

    let stemmed = stem_russian(&format!("{} {}", imported.filename, imported.text));
    let created_at = Utc::now().to_rfc3339();
    let disk_path = dest_path.to_string_lossy().to_string();
    let size_bytes = i64::try_from(imported.size_bytes).unwrap_or(i64::MAX);

    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO client_files
                (id, client_id, filename, ext, disk_path, extracted_text, stemmed_text, size_bytes, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, client_id, imported.filename, imported.ext, disk_path, imported.text, stemmed, size_bytes, created_at],
        )?;
        Ok(())
    })?;

    Ok(ClientFileRecord {
        id,
        client_id: client_id.map(str::to_string),
        filename: imported.filename,
        ext: imported.ext,
        disk_path,
        extracted_text: imported.text,
        size_bytes,
        created_at,
    })
}
