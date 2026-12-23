use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::ai::ToolTraceItem;
use crate::core::AppError;
use crate::db::Database;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatThreadRecord {
    pub id: String,
    pub title: String,
    pub client_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessageRecord {
    pub id: String,
    pub thread_id: String,
    pub role: String,
    pub content: String,
    #[serde(default)]
    pub reasoning: String,
    pub tool_calls: Vec<ToolTraceItem>,
    pub linked_doc_id: Option<String>,
    pub created_at: String,
}

/// Ensures a chat thread exists in SQLite; creates one with a title derived from `first_prompt` if absent.
pub fn ensure_thread(
    db: &Database,
    thread_id: Option<&str>,
    first_prompt: &str,
    client_id: Option<&str>,
) -> Result<String, AppError> {
    let now = Utc::now().to_rfc3339();
    if let Some(tid) = thread_id.filter(|s| !s.trim().is_empty()) {
        let exists: Option<String> = db.with_conn(|conn| {
            Ok(conn
                .query_row("SELECT id FROM chat_threads WHERE id = ?1", [tid], |r| r.get(0))
                .optional()?)
        })?;
        if let Some(id) = exists {
            db.with_conn(|conn| {
                conn.execute("UPDATE chat_threads SET updated_at = ?1 WHERE id = ?2", params![now, id])?;
                Ok(())
            })?;
            return Ok(id);
        }
    }

    let id = thread_id
        .filter(|s| !s.trim().is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let title: String = first_prompt.trim().chars().take(72).collect();
    let title = if title.is_empty() { "Новый диалог".to_string() } else { title };

    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO chat_threads (id, title, client_id, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, title, client_id, now, now],
        )?;
        Ok(())
    })?;
    Ok(id)
}

/// Inserts a single message into `chat_messages` and bumps parent thread's `updated_at`.
pub fn save_chat_message(
    db: &Database,
    thread_id: &str,
    role: &str,
    content: &str,
    tool_calls: &[ToolTraceItem],
    linked_doc_id: Option<&str>,
) -> Result<String, AppError> {
    save_chat_message_with_reasoning(db, thread_id, role, content, "", tool_calls, linked_doc_id)
}

/// Inserts a single message with persisted reasoning trace into `chat_messages`.
pub fn save_chat_message_with_reasoning(
    db: &Database,
    thread_id: &str,
    role: &str,
    content: &str,
    reasoning: &str,
    tool_calls: &[ToolTraceItem],
    linked_doc_id: Option<&str>,
) -> Result<String, AppError> {
    let msg_id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let tools_json = serde_json::to_string(tool_calls)?;
    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO chat_messages (id, thread_id, role, content, reasoning, tool_calls_json, linked_doc_id, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![msg_id, thread_id, role, content, reasoning, tools_json, linked_doc_id, now],
        )?;
        conn.execute("UPDATE chat_threads SET updated_at = ?1 WHERE id = ?2", params![now, thread_id])?;
        Ok(())
    })?;
    Ok(msg_id)
}

/// Loads all messages for a thread ordered chronologically.
pub fn load_thread_messages(db: &Database, thread_id: &str) -> Result<Vec<ChatMessageRecord>, AppError> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, thread_id, role, content, reasoning, tool_calls_json, linked_doc_id, created_at
             FROM chat_messages WHERE thread_id = ?1 ORDER BY created_at ASC, rowid ASC",
        )?;
        let rows = stmt.query_map([thread_id], |r| {
            let tc_raw: String = r.get(5)?;
            Ok(ChatMessageRecord {
                id: r.get(0)?,
                thread_id: r.get(1)?,
                role: r.get(2)?,
                content: r.get(3)?,
                reasoning: r.get::<_, String>(4).unwrap_or_default(),
                tool_calls: serde_json::from_str(&tc_raw).unwrap_or_default(),
                linked_doc_id: r.get(6)?,
                created_at: r.get(7)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
    })
}

pub fn list_chat_threads(db: &Database, client_id: Option<&str>) -> Result<Vec<ChatThreadRecord>, AppError> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, title, client_id, created_at, updated_at FROM chat_threads
             WHERE vault_id IS NULL AND (?1 IS NULL OR client_id = ?1) ORDER BY updated_at DESC LIMIT 100",
        )?;
        let rows = stmt.query_map([client_id], |r| {
            Ok(ChatThreadRecord {
                id: r.get(0)?,
                title: r.get(1)?,
                client_id: r.get(2)?,
                created_at: r.get(3)?,
                updated_at: r.get(4)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultThreadRecord {
    pub id: String,
    pub vault_id: String,
    pub title: String,
    pub file_ids: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

pub fn create_vault_thread(
    db: &Database,
    vault_id: &str,
    first_prompt: &str,
    file_ids: &[String],
) -> Result<String, AppError> {
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let title: String = first_prompt.trim().chars().take(72).collect();
    let title = if title.is_empty() { "Чат по архиву".to_string() } else { title };
    let scope_json = serde_json::to_string(file_ids)?;
    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO chat_threads (id, title, client_id, vault_id, vault_file_ids_json, created_at, updated_at)
             VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?6)",
            params![id, title, vault_id, scope_json, now, now],
        )?;
        Ok(())
    })?;
    Ok(id)
}

pub fn list_vault_threads(db: &Database, vault_id: &str) -> Result<Vec<VaultThreadRecord>, AppError> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, vault_id, title, vault_file_ids_json, created_at, updated_at
             FROM chat_threads WHERE vault_id = ?1 ORDER BY updated_at DESC LIMIT 100",
        )?;
        let rows = stmt.query_map([vault_id], |r| {
            let scope_raw: String = r.get(3)?;
            Ok(VaultThreadRecord {
                id: r.get(0)?,
                vault_id: r.get(1)?,
                title: r.get(2)?,
                file_ids: serde_json::from_str(&scope_raw).unwrap_or_default(),
                created_at: r.get(4)?,
                updated_at: r.get(5)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
    })
}

pub fn delete_chat_thread(db: &Database, thread_id: &str) -> Result<(), AppError> {
    db.with_conn(|conn| {
        conn.execute("DELETE FROM chat_threads WHERE id = ?1", [thread_id])?;
        Ok(())
    })
}
