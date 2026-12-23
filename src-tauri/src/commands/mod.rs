pub mod chat;
pub mod crm;
pub mod documents;
pub mod laws;
pub mod settings;
pub mod system;
pub mod templates;
pub mod vault;

use std::path::PathBuf;

use crate::core::ai::CancellationRegistry;
use crate::db::Database;

/// Shared Tauri application state managed across all IPC commands.
pub struct AppState {
    pub db: Database,
    pub files_dir: PathBuf,
    pub cancel: CancellationRegistry,
}
