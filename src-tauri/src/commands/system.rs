use std::collections::BTreeSet;

use tauri::{Theme, WebviewWindow};

use crate::core::AppError;

const DEFAULT_LEGAL_FONTS: &[&str] = &[
    "Times New Roman",
    "Arial",
    "Calibri",
    "Cambria",
    "Georgia",
    "PT Serif",
    "Golos Text",
    "Courier New",
];

/// Enumerates all installed OS font families using `fontdb` (Windows `C:\Windows\Fonts`, macOS, Linux).
pub fn collect_system_fonts() -> Vec<String> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();

    let mut set = BTreeSet::new();
    for &fallback in DEFAULT_LEGAL_FONTS {
        set.insert(fallback.to_string());
    }
    for face in db.faces() {
        for (family, _) in &face.families {
            let trimmed = family.trim();
            if !trimmed.is_empty() && !trimmed.starts_with('.') {
                set.insert(trimmed.to_string());
            }
        }
    }
    set.into_iter().collect()
}

#[tauri::command]
pub fn list_system_fonts() -> Result<Vec<String>, AppError> {
    Ok(collect_system_fonts())
}

#[tauri::command]
pub fn set_ui_zoom(window: WebviewWindow, scale: f64) -> Result<f64, AppError> {
    if !scale.is_finite() {
        return Err(AppError::Validation("Некорректный масштаб интерфейса".into()));
    }
    let clamped = scale.clamp(0.80, 1.50);
    window
        .set_zoom(clamped)
        .map_err(|e| AppError::Internal(format!("Не удалось изменить масштаб: {e}")))?;
    Ok(clamped)
}

#[tauri::command]
pub fn set_window_theme(window: WebviewWindow, theme: String) -> Result<(), AppError> {
    let target = match theme.as_str() {
        "dark" => Some(Theme::Dark),
        "light" => Some(Theme::Light),
        _ => None,
    };
    window
        .set_theme(target)
        .map_err(|e| AppError::Internal(format!("Не удалось обновить тему окна: {e}")))
}
