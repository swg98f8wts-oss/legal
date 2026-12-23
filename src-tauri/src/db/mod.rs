pub mod schema;
pub mod schema_fts;
pub mod seed;

#[cfg(test)]
mod tests;

use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

use rusqlite::Connection;

use crate::core::AppError;

/// Thread-safe handle to the local SQLite database (WAL + FTS5).
pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    /// Opens or creates a file-backed SQLite database with WAL mode, foreign keys,
    /// 5s busy timeout, and runs idempotent schema migrations.
    pub fn open(path: &Path) -> Result<Self, AppError> {
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
        let conn = Connection::open(path)?;
        Self::configure_and_migrate(conn, true)
    }

    /// Opens an in-memory SQLite database with foreign keys, 5s busy timeout,
    /// and runs idempotent schema migrations.
    pub fn open_in_memory() -> Result<Self, AppError> {
        let conn = Connection::open_in_memory()?;
        Self::configure_and_migrate(conn, false)
    }

    fn configure_and_migrate(conn: Connection, enable_wal: bool) -> Result<Self, AppError> {
        conn.busy_timeout(Duration::from_millis(5000))?;
        conn.execute_batch("PRAGMA foreign_keys = ON;")?;
        if enable_wal {
            conn.pragma_update(None, "journal_mode", "WAL")?;
            conn.pragma_update(None, "synchronous", "NORMAL")?;
        }

        let db = Self {
            conn: Mutex::new(conn),
        };
        db.run_migrations()?;
        Ok(db)
    }

    /// Runs all schema and FTS5 migrations idempotently.
    pub fn run_migrations(&self) -> Result<(), AppError> {
        self.with_conn(|conn| {
            conn.execute_batch(schema::CORE_TABLES_SQL)?;
            conn.execute_batch(schema_fts::FTS_SCHEMA_SQL)?;
            ensure_chat_thread_vault_columns(conn)?;
            ensure_chat_message_reasoning_column(conn)?;
            Ok(())
        })
    }

    /// Executes a closure with exclusive access to the underlying SQLite connection.
    pub fn with_conn<T, F>(&self, f: F) -> Result<T, AppError>
    where
        F: FnOnce(&Connection) -> Result<T, AppError>,
    {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::Internal("Database mutex poisoned".to_string()))?;
        f(&guard)
    }

    /// Executes a closure with exclusive mutable access to the underlying SQLite connection,
    /// enabling explicit transactions via `conn.transaction()`.
    pub fn with_conn_mut<T, F>(&self, f: F) -> Result<T, AppError>
    where
        F: FnOnce(&mut Connection) -> Result<T, AppError>,
    {
        let mut guard = self
            .conn
            .lock()
            .map_err(|_| AppError::Internal("Database mutex poisoned".to_string()))?;
        f(&mut guard)
    }
}

fn ensure_chat_thread_vault_columns(conn: &Connection) -> Result<(), AppError> {
    let mut stmt = conn.prepare("PRAGMA table_info(chat_threads)")?;
    let cols: Vec<String> = stmt
        .query_map([], |r| r.get::<_, String>(1))?
        .filter_map(Result::ok)
        .collect();
    if !cols.iter().any(|c| c == "vault_id") {
        conn.execute(
            "ALTER TABLE chat_threads ADD COLUMN vault_id TEXT REFERENCES vaults(id) ON DELETE CASCADE",
            [],
        )?;
    }
    if !cols.iter().any(|c| c == "vault_file_ids_json") {
        conn.execute(
            "ALTER TABLE chat_threads ADD COLUMN vault_file_ids_json TEXT NOT NULL DEFAULT '[]'",
            [],
        )?;
    }
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_chat_threads_vault ON chat_threads(vault_id, updated_at)",
        [],
    )?;
    Ok(())
}

fn ensure_chat_message_reasoning_column(conn: &Connection) -> Result<(), AppError> {
    let mut stmt = conn.prepare("PRAGMA table_info(chat_messages)")?;
    let cols: Vec<String> = stmt
        .query_map([], |r| r.get::<_, String>(1))?
        .filter_map(Result::ok)
        .collect();
    if !cols.iter().any(|c| c == "reasoning") {
        conn.execute(
            "ALTER TABLE chat_messages ADD COLUMN reasoning TEXT NOT NULL DEFAULT ''",
            [],
        )?;
    }
    Ok(())
}
