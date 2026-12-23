use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultRecord {
    pub id: String,
    pub name: String,
    pub code: String,
    pub description: String,
    pub client_id: Option<String>,
    pub file_count: i64,
    pub total_size_bytes: i64,
    pub needs_review_count: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultFolderRecord {
    pub id: String,
    pub vault_id: String,
    pub name: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultFileRecord {
    pub id: String,
    pub vault_id: String,
    pub folder_id: Option<String>,
    pub source_doc_id: Option<String>,
    pub filename: String,
    pub ext: String,
    pub disk_path: String,
    pub size_bytes: i64,
    pub doc_category: String,
    pub ocr_status: String,
    pub page_count: i64,
    pub needs_review: bool,
    pub review_note: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultChunkRecord {
    pub id: String,
    pub vault_id: String,
    pub file_id: String,
    pub chunk_index: i64,
    pub page_number: Option<i64>,
    pub location_label: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultFileDetail {
    pub file: VaultFileRecord,
    pub chunks: Vec<VaultChunkRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultContents {
    pub vault: VaultRecord,
    pub folders: Vec<VaultFolderRecord>,
    pub files: Vec<VaultFileRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultSearchHit {
    pub chunk_id: String,
    pub file_id: String,
    pub filename: String,
    pub location_label: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultAnalysisRecord {
    pub id: String,
    pub vault_id: String,
    pub kind: String,
    pub title: String,
    pub scope_file_ids: Vec<String>,
    pub payload: Value,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpsertVaultPayload {
    pub id: Option<String>,
    pub name: String,
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub description: String,
    pub client_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateVaultFilePayload {
    pub file_id: String,
    pub doc_category: Option<String>,
    pub folder_id: Option<Option<String>>,
    pub needs_review: Option<bool>,
    pub review_note: Option<String>,
}
