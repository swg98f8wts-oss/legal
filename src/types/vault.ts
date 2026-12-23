export type VaultDocCategory =
  | "case_material"
  | "court_decision"
  | "procedural"
  | "correspondence"
  | "expert_opinion"
  | "contract";

export type VaultOcrStatus = "ready" | "needs_ocr" | "processing" | "done" | "error";

export type VaultSubView = "files" | "results" | "chat" | "table" | "timeline";

export interface VaultRecord {
  id: string;
  name: string;
  code: string;
  description: string;
  client_id: string | null;
  file_count: number;
  total_size_bytes: number;
  needs_review_count: number;
  created_at: string;
  updated_at: string;
}

export interface VaultFolderRecord {
  id: string;
  vault_id: string;
  name: string;
  created_at: string;
}

export interface VaultFileRecord {
  id: string;
  vault_id: string;
  folder_id: string | null;
  source_doc_id: string | null;
  filename: string;
  ext: string;
  disk_path: string;
  size_bytes: number;
  doc_category: VaultDocCategory | string;
  ocr_status: VaultOcrStatus | string;
  page_count: number;
  needs_review: boolean;
  review_note: string;
  created_at: string;
  updated_at: string;
}

export interface VaultChunkRecord {
  id: string;
  vault_id: string;
  file_id: string;
  chunk_index: number;
  page_number: number | null;
  location_label: string;
  content: string;
}

export interface VaultFileDetail {
  file: VaultFileRecord;
  chunks: VaultChunkRecord[];
}

export interface VaultContents {
  vault: VaultRecord;
  folders: VaultFolderRecord[];
  files: VaultFileRecord[];
}

export interface VaultPeekRef {
  fileId: string;
  chunkId?: string;
  quote?: string;
  label?: string;
}

export interface VaultThreadRecord {
  id: string;
  vault_id: string;
  title: string;
  file_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface ReviewColumnInput {
  id: string;
  name: string;
  prompt: string;
}

export interface ReviewCellValue {
  value: string;
  file_id: string;
  chunk_id: string | null;
  location_label: string;
  quote: string;
  needs_review: boolean;
}

export interface ReviewRowValue {
  file_id: string;
  filename: string;
  doc_category: string;
  needs_review: boolean;
  cells: Record<string, ReviewCellValue>;
}

export interface ReviewTablePayload {
  columns: ReviewColumnInput[];
  rows: ReviewRowValue[];
  mode?: string;
}

export interface TimelineEventItem {
  date: string;
  display_date: string;
  event: string;
  summary: string;
  file_id: string | null;
  filename: string;
  chunk_id: string | null;
  location_label: string;
  quote: string;
}

export interface TimelinePayload {
  events: TimelineEventItem[];
  mode?: string;
}

export interface VaultAnalysisRecord {
  id: string;
  vault_id: string;
  kind: "review_table" | "timeline" | string;
  title: string;
  scope_file_ids: string[];
  payload: ReviewTablePayload | TimelinePayload | Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface OcrPageInput {
  page_number: number;
  image_base64: string;
  mime: string;
}

export interface OcrProgressEvent {
  file_id: string;
  current_page: number;
  total_pages: number;
}

export interface AnalysisProgressEvent {
  vault_id: string;
  current: number;
  total: number;
  filename: string;
}
