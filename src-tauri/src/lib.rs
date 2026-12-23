pub mod commands;
pub mod core;
pub mod db;

use tauri::{Emitter, Manager};

use crate::commands::AppState;
use crate::db::seed::full_corpus::ensure_full_rf_corpus;
use crate::db::seed::full_practice::ensure_full_rf_practice;
use crate::db::seed::seed_if_empty;
use crate::db::Database;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_result = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&app_dir)?;
            let db_path = app_dir.join("legal.db");
            let files_dir = app_dir.join("client_files");
            std::fs::create_dir_all(&files_dir)?;

            let db = Database::open(&db_path)?;
            seed_if_empty(&db)?;
            let bg_path = db_path.clone();
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                if let Ok(bg_db) = Database::open(&bg_path) {
                    if let Ok(loaded) = ensure_full_rf_corpus(&bg_db) {
                        if loaded > 0 {
                            let _ = handle.emit("corpus:ready", loaded);
                        }
                    }
                    if let Ok(cases_loaded) = ensure_full_rf_practice(&bg_db) {
                        if cases_loaded > 0 {
                            let _ = handle.emit("practice:ready", cases_loaded);
                        }
                    }
                }
            });
            app.manage(AppState {
                db,
                files_dir,
                cancel: crate::core::ai::CancellationRegistry::new(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::laws::list_codes,
            commands::laws::list_code_articles,
            commands::laws::search_laws,
            commands::laws::get_article,
            commands::laws::check_document_citations,
            commands::laws::sync_pravo,
            commands::laws::list_pravo_publications,
            commands::laws::import_local_law,
            commands::laws::search_practice,
            commands::laws::sync_ksrf_practice,
            commands::documents::list_documents,
            commands::documents::get_document,
            commands::documents::save_document,
            commands::documents::delete_document,
            commands::documents::assign_document_client,
            commands::documents::list_document_versions,
            commands::documents::restore_document_version,
            commands::documents::export_docx,
            commands::documents::import_docx,
            commands::documents::calculate_state_duty,
            commands::documents::calculate_penalty,
            commands::templates::list_templates,
            commands::templates::upsert_template,
            commands::templates::delete_template,
            commands::templates::create_from_template,
            commands::crm::list_clients,
            commands::crm::get_client,
            commands::crm::upsert_client,
            commands::crm::delete_client,
            commands::crm::attach_client_file,
            commands::crm::list_client_files,
            commands::crm::delete_client_file,
            commands::chat::list_chat_threads,
            commands::chat::get_chat_messages,
            commands::chat::delete_chat_thread,
            commands::chat::cancel_chat_stream,
            commands::chat::send_chat_message,
            commands::chat::global_search,
            commands::settings::get_settings,
            commands::settings::save_settings,
            commands::settings::test_ai_connection,
            commands::settings::test_web_search,
            commands::system::list_system_fonts,
            commands::system::set_ui_zoom,
            commands::system::set_window_theme,
            commands::vault::list_vaults,
            commands::vault::upsert_vault,
            commands::vault::delete_vault,
            commands::vault::list_vault_contents,
            commands::vault::create_vault_folder,
            commands::vault::delete_vault_folder,
            commands::vault::import_vault_files,
            commands::vault::attach_doc_to_vault,
            commands::vault::update_vault_file_meta,
            commands::vault::delete_vault_file,
            commands::vault::get_vault_file_detail,
            commands::vault::read_vault_file_bytes,
            commands::vault::ocr_vault_file_pages,
            commands::vault::list_vault_threads,
            commands::vault::send_vault_chat_message,
            commands::vault::list_vault_analyses,
            commands::vault::run_vault_review_table,
            commands::vault::update_vault_analysis_payload,
            commands::vault::delete_vault_analysis,
            commands::vault::run_vault_timeline,
            commands::vault::draft_document_from_vault,
        ])
        .run(tauri::generate_context!());

    if let Err(err) = app_result {
        eprintln!("Failed to run Legal application: {err}");
        std::process::exit(1);
    }
}
