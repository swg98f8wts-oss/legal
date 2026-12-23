use std::path::PathBuf;

use base64::Engine;
use serde::Deserialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, State};

use crate::commands::settings::load_app_settings;
use crate::commands::AppState;
use crate::core::ai::history::{list_vault_threads as core_list_vault_threads, VaultThreadRecord};
use crate::core::ai::{AssistantTurn, StreamEventPayload};
use crate::core::vault::analysis::{
    delete_vault_analysis as core_delete_analysis, list_vault_analyses as core_list_analyses,
    update_vault_analysis_payload as core_update_analysis, ReviewColumnInput,
};
use crate::core::vault::analysis_llm::{
    draft_document_from_vault as core_draft_doc, run_review_table_analysis, run_timeline_analysis,
};
use crate::core::vault::chat::{run_local_vault_chat, stream_vault_chat_cancellable};
use crate::core::vault::ocr::{run_vision_ocr, OcrPageInput};
use crate::core::vault::storage::{
    attach_legal_doc_to_vault, create_vault_folder as core_create_folder,
    delete_vault as core_delete_vault, delete_vault_file as core_delete_file,
    delete_vault_folder as core_delete_folder, get_vault_file_detail as core_file_detail,
    import_vault_file, list_vault_contents as core_list_contents, list_vaults as core_list_vaults,
    update_vault_file_meta as core_update_file_meta, upsert_vault as core_upsert_vault,
};
use crate::core::vault::types::{
    UpdateVaultFilePayload, UpsertVaultPayload, VaultAnalysisRecord, VaultContents,
    VaultFileDetail, VaultFileRecord, VaultFolderRecord, VaultRecord,
};
use crate::core::AppError;

fn vault_root(state: &State<'_, AppState>) -> PathBuf {
    state.files_dir.parent().unwrap_or(&state.files_dir).join("vault_files")
}

#[tauri::command]
pub fn list_vaults(state: State<'_, AppState>) -> Result<Vec<VaultRecord>, AppError> {
    core_list_vaults(&state.db)
}

#[tauri::command]
pub fn upsert_vault(state: State<'_, AppState>, payload: UpsertVaultPayload) -> Result<VaultRecord, AppError> {
    core_upsert_vault(&state.db, payload)
}

#[tauri::command]
pub fn delete_vault(state: State<'_, AppState>, vault_id: String) -> Result<(), AppError> {
    core_delete_vault(&state.db, &vault_root(&state), &vault_id)
}

#[tauri::command]
pub fn list_vault_contents(state: State<'_, AppState>, vault_id: String) -> Result<VaultContents, AppError> {
    core_list_contents(&state.db, &vault_id)
}

#[tauri::command]
pub fn create_vault_folder(state: State<'_, AppState>, vault_id: String, name: String) -> Result<VaultFolderRecord, AppError> {
    core_create_folder(&state.db, &vault_id, &name)
}

#[tauri::command]
pub fn delete_vault_folder(state: State<'_, AppState>, folder_id: String) -> Result<(), AppError> {
    core_delete_folder(&state.db, &folder_id)
}

#[tauri::command]
pub fn import_vault_files(
    state: State<'_, AppState>,
    vault_id: String,
    folder_id: Option<String>,
    paths: Vec<String>,
) -> Result<Vec<VaultFileRecord>, AppError> {
    let root = vault_root(&state);
    let mut imported = Vec::new();
    for p in paths {
        imported.push(import_vault_file(&state.db, &root, &vault_id, folder_id.as_deref(), &PathBuf::from(p))?);
    }
    Ok(imported)
}

#[tauri::command]
pub fn attach_doc_to_vault(
    state: State<'_, AppState>,
    vault_id: String,
    folder_id: Option<String>,
    doc_id: String,
) -> Result<VaultFileRecord, AppError> {
    attach_legal_doc_to_vault(&state.db, &vault_id, folder_id.as_deref(), &doc_id)
}

#[tauri::command]
pub fn update_vault_file_meta(state: State<'_, AppState>, payload: UpdateVaultFilePayload) -> Result<VaultFileRecord, AppError> {
    core_update_file_meta(&state.db, payload)
}

#[tauri::command]
pub fn delete_vault_file(state: State<'_, AppState>, file_id: String) -> Result<(), AppError> {
    core_delete_file(&state.db, &file_id)
}

#[tauri::command]
pub fn get_vault_file_detail(state: State<'_, AppState>, file_id: String) -> Result<VaultFileDetail, AppError> {
    core_file_detail(&state.db, &file_id)
}

#[tauri::command]
pub fn read_vault_file_bytes(state: State<'_, AppState>, file_id: String) -> Result<String, AppError> {
    let detail = core_file_detail(&state.db, &file_id)?;
    if detail.file.disk_path.is_empty() {
        return Err(AppError::Validation("Файл не хранится на диске".into()));
    }
    let bytes = std::fs::read(&detail.file.disk_path)?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

#[tauri::command]
pub async fn ocr_vault_file_pages(
    app: AppHandle,
    state: State<'_, AppState>,
    file_id: String,
    pages: Vec<OcrPageInput>,
) -> Result<VaultFileRecord, AppError> {
    let settings = load_app_settings(&state.db)?;
    run_vision_ocr(&state.db, &settings.ai, &file_id, pages, |ev| {
        let _ = app.emit("vault:ocr_progress", &ev);
    })
    .await
}

#[tauri::command]
pub fn list_vault_threads(state: State<'_, AppState>, vault_id: String) -> Result<Vec<VaultThreadRecord>, AppError> {
    core_list_vault_threads(&state.db, &vault_id)
}

#[derive(Debug, Clone, Deserialize)]
pub struct SendVaultChatRequest {
    pub vault_id: String,
    pub thread_id: Option<String>,
    #[serde(default)]
    pub file_ids: Vec<String>,
    pub prompt: String,
    #[serde(default)]
    pub request_id: Option<String>,
}

#[tauri::command]
pub async fn send_vault_chat_message(
    app: AppHandle,
    state: State<'_, AppState>,
    request: SendVaultChatRequest,
) -> Result<AssistantTurn, AppError> {
    let prompt = request.prompt.trim();
    if prompt.is_empty() {
        return Err(AppError::Validation("Сообщение не может быть пустым".into()));
    }
    let settings = load_app_settings(&state.db)?;
    let req_id = request
        .request_id
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    if settings.ai.is_api_enabled() {
        let (_guard, cancel_rx) = state.cancel.register(&req_id);
        stream_vault_chat_cancellable(
            &state.db,
            &settings.ai,
            &request.vault_id,
            request.thread_id.as_deref(),
            &request.file_ids,
            prompt,
            Some(req_id),
            cancel_rx,
            |ev| {
                let _ = app.emit("vault:chat_stream", &ev);
            },
        )
        .await
    } else {
        let turn = run_local_vault_chat(&state.db, &request.vault_id, request.thread_id.as_deref(), &request.file_ids, prompt)?;
        for tc in &turn.tool_calls {
            let _ = app.emit("vault:chat_stream", &StreamEventPayload::ToolCall { thread_id: turn.thread_id.clone(), request_id: Some(req_id.clone()), tool: tc.clone() });
        }
        let _ = app.emit("vault:chat_stream", &StreamEventPayload::Delta { thread_id: turn.thread_id.clone(), request_id: Some(req_id.clone()), delta: turn.content.clone() });
        let _ = app.emit("vault:chat_stream", &StreamEventPayload::Done { request_id: Some(req_id), turn: turn.clone() });
        Ok(turn)
    }
}

#[tauri::command]
pub fn list_vault_analyses(state: State<'_, AppState>, vault_id: String) -> Result<Vec<VaultAnalysisRecord>, AppError> {
    core_list_analyses(&state.db, &vault_id)
}

#[derive(Debug, Clone, Deserialize)]
pub struct RunReviewTableRequest {
    pub vault_id: String,
    pub analysis_id: Option<String>,
    pub title: String,
    #[serde(default)]
    pub file_ids: Vec<String>,
    pub columns: Vec<ReviewColumnInput>,
}

#[tauri::command]
pub async fn run_vault_review_table(
    app: AppHandle,
    state: State<'_, AppState>,
    request: RunReviewTableRequest,
) -> Result<VaultAnalysisRecord, AppError> {
    let settings = load_app_settings(&state.db)?;
    run_review_table_analysis(
        &state.db,
        &settings.ai,
        &request.vault_id,
        request.analysis_id.as_deref(),
        request.title.trim(),
        &request.file_ids,
        &request.columns,
        |ev| { let _ = app.emit("vault:analysis_progress", &ev); },
    )
    .await
}

#[tauri::command]
pub fn update_vault_analysis_payload(state: State<'_, AppState>, analysis_id: String, payload: Value) -> Result<(), AppError> {
    core_update_analysis(&state.db, &analysis_id, &payload)
}

#[tauri::command]
pub fn delete_vault_analysis(state: State<'_, AppState>, analysis_id: String) -> Result<(), AppError> {
    core_delete_analysis(&state.db, &analysis_id)
}

#[tauri::command]
pub async fn run_vault_timeline(
    state: State<'_, AppState>,
    vault_id: String,
    title: String,
    file_ids: Vec<String>,
) -> Result<VaultAnalysisRecord, AppError> {
    let settings = load_app_settings(&state.db)?;
    run_timeline_analysis(&state.db, &settings.ai, &vault_id, title.trim(), &file_ids).await
}

#[tauri::command]
pub async fn draft_document_from_vault(
    state: State<'_, AppState>,
    vault_id: String,
    file_ids: Vec<String>,
    doc_type: String,
    title: String,
    instruction: String,
) -> Result<String, AppError> {
    let settings = load_app_settings(&state.db)?;
    core_draft_doc(&state.db, &settings.ai, &vault_id, &file_ids, &doc_type, title.trim(), &instruction).await
}
