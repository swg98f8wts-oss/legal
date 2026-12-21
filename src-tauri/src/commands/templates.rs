use std::collections::HashMap;

use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;
use uuid::Uuid;

use crate::commands::documents::{get_document, DocumentRecord};
use crate::commands::settings::load_app_settings;
use crate::commands::AppState;
use crate::core::docx_parse::extract_plain_text_from_tiptap;
use crate::core::AppError;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TemplateRecord {
    pub id: String, pub name: String, pub category: String, pub is_builtin: bool,
    pub content_json: String, pub variables: Vec<String>,
    pub created_at: String, pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpsertTemplateInput {
    pub id: Option<String>, pub name: String, pub category: String,
    pub content_json: String, #[serde(default)] pub variables: Vec<String>,
}

/// Walks a TipTap `serde_json::Value` tree and safely substitutes `{{key}}` inside `Value::String` nodes.
pub fn substitute_template_value(node: &mut Value, vars: &HashMap<String, String>) {
    match node {
        Value::String(s) => {
            for (k, v) in vars {
                let needle = format!("{{{{{k}}}}}");
                if s.contains(&needle) {
                    *s = s.replace(&needle, v);
                }
            }
        }
        Value::Array(arr) => {
            for item in arr {
                substitute_template_value(item, vars);
            }
        }
        Value::Object(map) => {
            for val in map.values_mut() {
                substitute_template_value(val, vars);
            }
        }
        _ => {}
    }
}

#[tauri::command]
pub fn list_templates(state: State<'_, AppState>, category: Option<String>) -> Result<Vec<TemplateRecord>, AppError> {
    state.db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, name, category, is_builtin, content_json, variables_json, created_at, updated_at
             FROM templates WHERE (?1 IS NULL OR category = ?1) ORDER BY is_builtin DESC, name ASC",
        )?;
        let rows = stmt.query_map(params![category], |r| {
            let vars_raw: String = r.get(5)?;
            Ok(TemplateRecord {
                id: r.get(0)?, name: r.get(1)?, category: r.get(2)?,
                is_builtin: r.get::<_, i64>(3)? != 0, content_json: r.get(4)?,
                variables: serde_json::from_str(&vars_raw).unwrap_or_default(),
                created_at: r.get(6)?, updated_at: r.get(7)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
    })
}

#[tauri::command]
pub fn upsert_template(state: State<'_, AppState>, payload: UpsertTemplateInput) -> Result<TemplateRecord, AppError> {
    if payload.name.trim().is_empty() { return Err(AppError::Validation("Название шаблона обязательно".into())); }
    let _: Value = serde_json::from_str(&payload.content_json)
        .map_err(|e| AppError::Validation(format!("Некорректный JSON шаблона: {e}")))?;
    let id = payload.id.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| Uuid::new_v4().to_string());
    let (vars_json, now) = (serde_json::to_string(&payload.variables)?, Utc::now().to_rfc3339());
    state.db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO templates (id, name, category, is_builtin, content_json, variables_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?6)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, category = excluded.category,
                content_json = excluded.content_json, variables_json = excluded.variables_json, updated_at = excluded.updated_at",
            params![id, payload.name.trim(), payload.category, payload.content_json, vars_json, now],
        )?;
        Ok(())
    })?;
    Ok(TemplateRecord {
        id, name: payload.name.trim().to_string(), category: payload.category, is_builtin: false,
        content_json: payload.content_json, variables: payload.variables, created_at: now.clone(), updated_at: now,
    })
}

#[tauri::command]
pub fn delete_template(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    state.db.with_conn(|conn| {
        if conn.query_row("SELECT is_builtin FROM templates WHERE id = ?1", [&id], |r| r.get::<_, i64>(0)).optional()? == Some(1) {
            return Err(AppError::Validation("Встроенный шаблон нельзя удалить".into()));
        }
        conn.execute("DELETE FROM templates WHERE id = ?1", [&id])?;
        Ok(())
    })
}

#[tauri::command]
pub fn create_from_template(
    state: State<'_, AppState>, template_id: String, title: Option<String>,
    client_id: Option<String>, variables: Option<HashMap<String, String>>,
) -> Result<DocumentRecord, AppError> {
    let (tpl_name, category, tpl_json): (String, String, String) = state.db.with_conn(|conn| {
        conn.query_row("SELECT name, category, content_json FROM templates WHERE id = ?1", [&template_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .optional()?.ok_or_else(|| AppError::NotFound(format!("Шаблон '{template_id}' не найден")))
    })?;

    let mut vars = HashMap::new();
    let settings = load_app_settings(&state.db)?;
    if !settings.lawyer.full_name.is_empty() { vars.insert("lawyer.name".into(), settings.lawyer.full_name); }
    if !settings.lawyer.firm_name.is_empty() { vars.insert("lawyer.firm".into(), settings.lawyer.firm_name); }
    if let Some(cid) = client_id.as_deref() {
        let _ = state.db.with_conn(|conn| {
            if let Ok((n, i, o, k, a)) = conn.query_row("SELECT name, inn, ogrn, kpp, address FROM clients WHERE id = ?1", [cid], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?))) {
                vars.extend([("client.name".into(), n), ("client.inn".into(), i), ("client.ogrn".into(), o), ("client.kpp".into(), k), ("client.address".into(), a)]);
            }
            Ok(())
        });
    }
    if let Some(extra) = variables { vars.extend(extra); }

    let mut parsed: Value = serde_json::from_str(&tpl_json)?;
    substitute_template_value(&mut parsed, &vars);
    let filled_json = serde_json::to_string(&parsed)?;
    let plain_text = extract_plain_text_from_tiptap(&parsed);
    let (doc_id, now) = (Uuid::new_v4().to_string(), Utc::now().to_rfc3339());
    let doc_title = title.filter(|s| !s.trim().is_empty()).unwrap_or(tpl_name);
    state.db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO documents (id, title, doc_type, client_id, template_id, content_json, plain_text, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
            params![doc_id, doc_title, category, client_id, template_id, filled_json, plain_text, now],
        )?;
        Ok(())
    })?;
    get_document(state, doc_id)
}
