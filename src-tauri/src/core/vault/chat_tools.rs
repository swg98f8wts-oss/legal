use serde_json::{json, Value};

use crate::core::vault::citations::SourceRef;
use crate::core::vault::storage::{get_vault_file_detail, list_vault_contents, search_vault_chunks};
use crate::db::Database;

/// Strictly scoped OpenAI/Gemini tool schemas restricted to the active Vault space.
pub fn vault_tool_schemas() -> Value {
    json!([
        {
            "type": "function",
            "function": {
                "name": "list_vault_files",
                "description": "Возвращает список доступных файлов в текущем ИИ-Архиве (имя, категория, страницы, флаг проверки).",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": { "type": "string", "description": "Необязательный фильтр по имени файла" }
                    }
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "search_vault_chunks",
                "description": "Полнотекстовый поиск по фрагментам документов текущего ИИ-Архива. Возвращает короткие ссылки [S1], [S2] и выдержки.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": { "type": "string", "description": "Поисковый запрос на русском языке" },
                        "limit": { "type": "integer", "description": "Максимум результатов (1-12)" }
                    },
                    "required": ["query"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "read_vault_file_chunks",
                "description": "Читает фрагменты конкретного файла архива по file_id.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "file_id": { "type": "string", "description": "ID файла из list_vault_files" },
                        "offset": { "type": "integer", "description": "Смещение чанка (с 0)" },
                        "limit": { "type": "integer", "description": "Число чанков (1-8)" }
                    },
                    "required": ["file_id"]
                }
            }
        }
    ])
}

pub fn register_source_ref(
    refs: &mut Vec<SourceRef>,
    file_id: &str,
    chunk_id: &str,
    filename: &str,
    location_label: &str,
) -> String {
    if let Some(existing) = refs.iter().find(|r| r.chunk_id == chunk_id) {
        return existing.short_id.clone();
    }
    let short_id = format!("S{}", refs.len() + 1);
    refs.push(SourceRef {
        short_id: short_id.clone(),
        file_id: file_id.to_string(),
        chunk_id: chunk_id.to_string(),
        filename: filename.to_string(),
        location_label: location_label.to_string(),
    });
    short_id
}

/// Executes a Vault-only tool call and registers every returned chunk into `refs` as `[S1]`, `[S2]`, ...
pub fn execute_vault_tool(
    db: &Database,
    vault_id: &str,
    scope_file_ids: &[String],
    name: &str,
    args: &Value,
    refs: &mut Vec<SourceRef>,
) -> (String, String, bool) {
    match name {
        "list_vault_files" => match list_vault_contents(db, vault_id) {
            Ok(c) => {
                let files: Vec<Value> = c
                    .files
                    .into_iter()
                    .filter(|f| scope_file_ids.is_empty() || scope_file_ids.iter().any(|id| id == &f.id))
                    .map(|f| {
                        json!({
                            "file_id": f.id,
                            "filename": f.filename,
                            "category": f.doc_category,
                            "pages": f.page_count,
                            "ocr_status": f.ocr_status,
                            "needs_review": f.needs_review
                        })
                    })
                    .collect();
                let summary = format!("Файлов в области архива: {}", files.len());
                (json!({ "files": files }).to_string(), summary, true)
            }
            Err(e) => (json!({ "error": e.to_string() }).to_string(), e.to_string(), false),
        },
        "search_vault_chunks" => {
            let query = args.get("query").and_then(Value::as_str).unwrap_or("");
            let limit = args.get("limit").and_then(Value::as_u64).unwrap_or(8).clamp(1, 12) as usize;
            match search_vault_chunks(db, vault_id, query, scope_file_ids, limit) {
                Ok(hits) => {
                    let items: Vec<Value> = hits
                        .into_iter()
                        .map(|h| {
                            let sid = register_source_ref(refs, &h.file_id, &h.chunk_id, &h.filename, &h.location_label);
                            json!({
                                "source_id": sid,
                                "filename": h.filename,
                                "location": h.location_label,
                                "content": h.content
                            })
                        })
                        .collect();
                    let summary = format!("Найдено фрагментов по «{query}»: {}", items.len());
                    (json!({ "hits": items }).to_string(), summary, true)
                }
                Err(e) => (json!({ "error": e.to_string() }).to_string(), e.to_string(), false),
            }
        }
        "read_vault_file_chunks" => {
            let fid = args.get("file_id").and_then(Value::as_str).unwrap_or("");
            if !scope_file_ids.is_empty() && !scope_file_ids.iter().any(|id| id == fid) {
                return (json!({ "error": "Файл вне выбранной области архива" }).to_string(), "Вне области".into(), false);
            }
            let offset = args.get("offset").and_then(Value::as_u64).unwrap_or(0) as usize;
            let limit = args.get("limit").and_then(Value::as_u64).unwrap_or(6).clamp(1, 8) as usize;
            match get_vault_file_detail(db, fid) {
                Ok(d) => {
                    let items: Vec<Value> = d
                        .chunks
                        .into_iter()
                        .skip(offset)
                        .take(limit)
                        .map(|ch| {
                            let sid = register_source_ref(refs, &d.file.id, &ch.id, &d.file.filename, &ch.location_label);
                            json!({ "source_id": sid, "location": ch.location_label, "content": ch.content })
                        })
                        .collect();
                    let summary = format!("Прочитано фрагментов ({}): {}", d.file.filename, items.len());
                    (json!({ "filename": d.file.filename, "chunks": items }).to_string(), summary, true)
                }
                Err(e) => (json!({ "error": e.to_string() }).to_string(), e.to_string(), false),
            }
        }
        other => (json!({ "error": format!("Неизвестный инструмент: {other}") }).to_string(), "Ошибка инструмента".into(), false),
    }
}
