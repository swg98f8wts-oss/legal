use std::path::Path;

use crate::core::docx_parse::{extract_plain_text_from_tiptap, parse_docx_to_tiptap};
use crate::core::AppError;

const MAX_CHUNK_CHARS: usize = 1200;
const MIN_TEXT_PER_PAGE: usize = 25;

#[derive(Debug, Clone)]
pub struct DraftChunk {
    pub chunk_index: i64,
    pub page_number: Option<i64>,
    pub location_label: String,
    pub content: String,
}

#[derive(Debug, Clone)]
pub struct ExtractedVaultFile {
    pub filename: String,
    pub ext: String,
    pub size_bytes: i64,
    pub doc_category: String,
    pub ocr_status: String,
    pub page_count: i64,
    pub chunks: Vec<DraftChunk>,
}

/// Infers a Russian legal document category from filename and leading text excerpt.
pub fn classify_document(filename: &str, preview_text: &str) -> String {
    let head: String = preview_text.chars().take(600).collect();
    let probe = format!("{} {}", filename, head).to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| probe.contains(w));

    if has(&["решение", "постановление", "определение", "приговор", "судебный приказ", "апелляц", "кассац"]) {
        return "court_decision".to_string();
    }
    if has(&["эксперт", "заключение специалиста", "оценк"]) {
        return "expert_opinion".to_string();
    }
    if has(&["исковое", "иск ", "отзыв", "ходатайств", "претензи", "возражени", "жалоб", "мировое соглаш"]) {
        return "procedural".to_string();
    }
    if has(&["переписк", "письмо", "уведомлен", "сообщен", "email", "e-mail", "ответ на"]) {
        return "correspondence".to_string();
    }
    if has(&["договор", "контракт", "соглашени", "спецификац", "акт сверк", "дополнительное"]) {
        return "contract".to_string();
    }
    "case_material".to_string()
}

/// Splits text into clean ~1200-char chunks preserving paragraph boundaries and tracking page/paragraph labels.
pub fn chunk_plain_text(text: &str, page_number: Option<i64>, start_index: i64) -> Vec<DraftChunk> {
    let paragraphs: Vec<String> = text
        .split('\n')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect();
    if paragraphs.is_empty() {
        return Vec::new();
    }

    let mut out = Vec::new();
    let mut buf = String::new();
    let mut para_start = 1usize;
    let mut chunk_idx = start_index;

    for (i, para) in paragraphs.iter().enumerate() {
        let para_num = i + 1;
        let would_exceed = !buf.is_empty() && buf.chars().count() + para.chars().count() + 1 > MAX_CHUNK_CHARS;
        if would_exceed {
            let label = format_location(page_number, para_start, para_num - 1);
            out.push(DraftChunk { chunk_index: chunk_idx, page_number, location_label: label, content: buf });
            chunk_idx += 1;
            buf = String::new();
            para_start = para_num;
        }
        if !buf.is_empty() {
            buf.push('\n');
        }
        buf.push_str(para);
    }

    if !buf.is_empty() {
        let label = format_location(page_number, para_start, paragraphs.len());
        out.push(DraftChunk { chunk_index: chunk_idx, page_number, location_label: label, content: buf });
    }
    out
}

fn format_location(page_number: Option<i64>, from_para: usize, to_para: usize) -> String {
    if let Some(p) = page_number {
        return format!("стр. {p}");
    }
    if from_para >= to_para {
        format!("абз. {from_para}")
    } else {
        format!("абз. {from_para}-{to_para}")
    }
}

fn extract_pdf_pages(path: &Path) -> Result<(i64, Vec<DraftChunk>, bool), AppError> {
    let doc = lopdf::Document::load(path)
        .map_err(|e| AppError::Validation(format!("Некорректный PDF-файл: {e}")))?;
    let mut page_nums: Vec<u32> = doc.get_pages().keys().copied().collect();
    page_nums.sort_unstable();
    let total_pages = i64::try_from(page_nums.len().max(1)).unwrap_or(1);

    let mut chunks = Vec::new();
    let mut next_idx = 0i64;
    let mut meaningful_chars = 0usize;

    for p in &page_nums {
        let raw = doc.extract_text(&[*p]).unwrap_or_default();
        let cleaned = raw.trim();
        let alpha_count = cleaned.chars().filter(|c| c.is_alphanumeric()).count();
        meaningful_chars += alpha_count;
        if alpha_count > 0 {
            let page_chunks = chunk_plain_text(cleaned, Some(i64::from(*p)), next_idx);
            next_idx += i64::try_from(page_chunks.len()).unwrap_or(0);
            chunks.extend(page_chunks);
        }
    }

    let avg = meaningful_chars / page_nums.len().max(1);
    let is_scan = chunks.is_empty() || avg < MIN_TEXT_PER_PAGE;
    Ok((total_pages, chunks, is_scan))
}

/// Extracts chunks and detects OCR needs for `.pdf`, `.docx`, `.txt`, `.md`, and image files.
pub fn extract_file_chunks(path: &Path) -> Result<ExtractedVaultFile, AppError> {
    let meta = std::fs::metadata(path)?;
    let size_bytes = i64::try_from(meta.len()).unwrap_or(i64::MAX);
    let filename = path.file_name().and_then(|s| s.to_str()).unwrap_or("unnamed").to_string();
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();

    match ext.as_str() {
        "png" | "jpg" | "jpeg" | "webp" => Ok(ExtractedVaultFile {
            doc_category: classify_document(&filename, ""),
            filename,
            ext,
            size_bytes,
            ocr_status: "needs_ocr".to_string(),
            page_count: 1,
            chunks: Vec::new(),
        }),
        "pdf" => {
            let (page_count, chunks, is_scan) = extract_pdf_pages(path)?;
            let preview = chunks.first().map(|c| c.content.as_str()).unwrap_or("");
            Ok(ExtractedVaultFile {
                doc_category: classify_document(&filename, preview),
                filename,
                ext,
                size_bytes,
                ocr_status: if is_scan { "needs_ocr".to_string() } else { "ready".to_string() },
                page_count,
                chunks: if is_scan { Vec::new() } else { chunks },
            })
        }
        "docx" => {
            let tiptap = parse_docx_to_tiptap(path)?;
            let text = extract_plain_text_from_tiptap(&tiptap);
            let chunks = chunk_plain_text(&text, None, 0);
            let page_count = i64::try_from((text.chars().count() / 2200).max(1)).unwrap_or(1);
            Ok(ExtractedVaultFile {
                doc_category: classify_document(&filename, &text),
                filename,
                ext,
                size_bytes,
                ocr_status: "ready".to_string(),
                page_count,
                chunks,
            })
        }
        "txt" | "md" => {
            let text = std::fs::read_to_string(path)?;
            let chunks = chunk_plain_text(&text, None, 0);
            let page_count = i64::try_from((text.chars().count() / 2200).max(1)).unwrap_or(1);
            Ok(ExtractedVaultFile {
                doc_category: classify_document(&filename, &text),
                filename,
                ext,
                size_bytes,
                ocr_status: "ready".to_string(),
                page_count,
                chunks,
            })
        }
        other => Err(AppError::Validation(format!("Неподдерживаемый формат файла: .{other}"))),
    }
}
