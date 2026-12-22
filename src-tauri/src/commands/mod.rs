pub mod chat;
pub mod crm;
pub mod documents;
pub mod laws;
pub mod settings;
pub mod system;
pub mod templates;

use std::path::PathBuf;

use crate::db::Database;

/// Shared Tauri application state managed across all IPC commands.
pub struct AppState {
    pub db: Database,
    pub files_dir: PathBuf,
}
