use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::commands::AppState;
use crate::core::ai::providers::test_provider_connection;
use crate::core::ai::{AiConfig, WebSearchConfig};
use crate::core::tools::run_hybrid_web_search;
use crate::core::AppError;
use crate::db::Database;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct LawyerProfile {
    #[serde(default)]
    pub full_name: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub firm_name: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub address: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PracticeProviderConfig {
    pub mode: String,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub bearer_token: String,
}

impl Default for PracticeProviderConfig {
    fn default() -> Self {
        Self {
            mode: "local_sqlite".to_string(),
            base_url: String::new(),
            bearer_token: String::new(),
        }
    }
}

fn default_ui_scale() -> f64 {
    1.10
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub theme: String,
    #[serde(default)]
    pub reduced_motion: bool,
    #[serde(default = "default_ui_scale")]
    pub ui_scale: f64,
    #[serde(default)]
    pub editor_paper_dark: bool,
    pub ai: AiConfig,
    pub lawyer: LawyerProfile,
    pub practice_provider: PracticeProviderConfig,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "light".to_string(),
            reduced_motion: false,
            ui_scale: default_ui_scale(),
            editor_paper_dark: false,
            ai: AiConfig::default(),
            lawyer: LawyerProfile::default(),
            practice_provider: PracticeProviderConfig::default(),
        }
    }
}

fn read_setting<T: for<'de> Deserialize<'de>>(db: &Database, key: &str) -> Result<Option<T>, AppError> {
    db.with_conn(|conn| {
        let raw: Option<String> = conn
            .query_row("SELECT value_json FROM settings WHERE key = ?1", [key], |r| r.get(0))
            .optional()?;
        match raw {
            Some(s) => Ok(serde_json::from_str(&s).ok()),
            None => Ok(None),
        }
    })
}

fn write_setting<T: Serialize>(db: &Database, key: &str, value: &T) -> Result<(), AppError> {
    let json_str = serde_json::to_string(value)?;
    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO settings (key, value_json) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
            params![key, json_str],
        )?;
        Ok(())
    })
}

pub fn load_app_settings(db: &Database) -> Result<AppSettings, AppError> {
    let mut cfg = AppSettings::default();
    if let Some(theme) = read_setting::<String>(db, "theme")? {
        cfg.theme = theme;
    }
    if let Some(rm) = read_setting::<bool>(db, "reduced_motion")? {
        cfg.reduced_motion = rm;
    }
    if let Some(scale) = read_setting::<f64>(db, "ui_scale")? {
        cfg.ui_scale = scale.clamp(0.80, 1.50);
    }
    if let Some(paper_dark) = read_setting::<bool>(db, "editor_paper_dark")? {
        cfg.editor_paper_dark = paper_dark;
    }
    if let Some(ai) = read_setting::<AiConfig>(db, "ai")? {
        cfg.ai = ai;
    }
    if let Some(lawyer) = read_setting::<LawyerProfile>(db, "lawyer")? {
        cfg.lawyer = lawyer;
    }
    if let Some(pp) = read_setting::<PracticeProviderConfig>(db, "practice_provider")? {
        cfg.practice_provider = pp;
    }
    Ok(cfg)
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, AppError> {
    load_app_settings(&state.db)
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, settings: AppSettings) -> Result<AppSettings, AppError> {
    write_setting(&state.db, "theme", &settings.theme)?;
    write_setting(&state.db, "reduced_motion", &settings.reduced_motion)?;
    write_setting(&state.db, "ui_scale", &settings.ui_scale.clamp(0.80, 1.50))?;
    write_setting(&state.db, "editor_paper_dark", &settings.editor_paper_dark)?;
    write_setting(&state.db, "ai", &settings.ai)?;
    write_setting(&state.db, "lawyer", &settings.lawyer)?;
    write_setting(&state.db, "practice_provider", &settings.practice_provider)?;
    Ok(settings)
}

#[tauri::command]
pub async fn test_ai_connection(config: AiConfig) -> Result<String, AppError> {
    test_provider_connection(&config).await
}

#[tauri::command]
pub async fn test_web_search(config: WebSearchConfig, query: Option<String>) -> Result<serde_json::Value, AppError> {
    let q = query
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("ключевая ставка ЦБ РФ 2026");
    run_hybrid_web_search(&config, q, 3, false, true).await
}
