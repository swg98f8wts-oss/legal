import type { UnlistenFn } from "@tauri-apps/api/event";
import { invokeCommand, listenEvent } from "./ipc-core";
import type {
  AnalysisProgressEvent,
  AssistantTurn,
  OcrPageInput,
  OcrProgressEvent,
  ReviewColumnInput,
  StreamEventPayload,
  VaultAnalysisRecord,
  VaultContents,
  VaultFileDetail,
  VaultFileRecord,
  VaultFolderRecord,
  VaultRecord,
  VaultThreadRecord,
} from "@/types/legal";

export const vaultIpc = {
  listVaults: () =>
    invokeCommand<VaultRecord[]>("list_vaults", {}, () => []),
  upsertVault: (payload: { id?: string | null; name: string; code?: string; description?: string; client_id?: string | null }) =>
    invokeCommand<VaultRecord>("upsert_vault", { payload }),
  deleteVault: (vaultId: string) =>
    invokeCommand<void>("delete_vault", { vaultId }),
  listVaultContents: (vaultId: string) =>
    invokeCommand<VaultContents>("list_vault_contents", { vaultId }),
  createVaultFolder: (vaultId: string, name: string) =>
    invokeCommand<VaultFolderRecord>("create_vault_folder", { vaultId, name }),
  deleteVaultFolder: (folderId: string) =>
    invokeCommand<void>("delete_vault_folder", { folderId }),
  importVaultFiles: (vaultId: string, folderId: string | null, paths: string[]) =>
    invokeCommand<VaultFileRecord[]>("import_vault_files", { vaultId, folderId, paths }),
  attachDocToVault: (vaultId: string, folderId: string | null, docId: string) =>
    invokeCommand<VaultFileRecord>("attach_doc_to_vault", { vaultId, folderId, docId }),
  updateVaultFileMeta: (payload: {
    file_id: string;
    doc_category?: string;
    folder_id?: string | null;
    needs_review?: boolean;
    review_note?: string;
  }) => invokeCommand<VaultFileRecord>("update_vault_file_meta", { payload }),
  deleteVaultFile: (fileId: string) =>
    invokeCommand<void>("delete_vault_file", { fileId }),
  getVaultFileDetail: (fileId: string) =>
    invokeCommand<VaultFileDetail>("get_vault_file_detail", { fileId }),
  readVaultFileBytes: (fileId: string) =>
    invokeCommand<string>("read_vault_file_bytes", { fileId }),
  ocrVaultFilePages: (fileId: string, pages: OcrPageInput[]) =>
    invokeCommand<VaultFileRecord>("ocr_vault_file_pages", { fileId, pages }),
  listVaultThreads: (vaultId: string) =>
    invokeCommand<VaultThreadRecord[]>("list_vault_threads", { vaultId }, () => []),
  sendVaultChatMessage: (request: {
    vault_id: string;
    thread_id?: string | null;
    file_ids: string[];
    prompt: string;
    request_id?: string | null;
  }) => invokeCommand<AssistantTurn>("send_vault_chat_message", { request }),
  listVaultAnalyses: (vaultId: string) =>
    invokeCommand<VaultAnalysisRecord[]>("list_vault_analyses", { vaultId }, () => []),
  runVaultReviewTable: (request: {
    vault_id: string;
    analysis_id?: string | null;
    title: string;
    file_ids: string[];
    columns: ReviewColumnInput[];
  }) => invokeCommand<VaultAnalysisRecord>("run_vault_review_table", { request }),
  updateVaultAnalysisPayload: (analysisId: string, payload: unknown) =>
    invokeCommand<void>("update_vault_analysis_payload", { analysisId, payload }),
  deleteVaultAnalysis: (analysisId: string) =>
    invokeCommand<void>("delete_vault_analysis", { analysisId }),
  runVaultTimeline: (vaultId: string, title: string, fileIds: string[]) =>
    invokeCommand<VaultAnalysisRecord>("run_vault_timeline", { vaultId, title, fileIds }),
  draftDocumentFromVault: (
    vaultId: string,
    fileIds: string[],
    docType: string,
    title: string,
    instruction: string,
  ) => invokeCommand<string>("draft_document_from_vault", { vaultId, fileIds, docType, title, instruction }),

  onVaultChatStream: (handler: (payload: StreamEventPayload) => void): Promise<UnlistenFn> =>
    listenEvent<StreamEventPayload>("vault:chat_stream", handler),
  onVaultOcrProgress: (handler: (payload: OcrProgressEvent) => void): Promise<UnlistenFn> =>
    listenEvent<OcrProgressEvent>("vault:ocr_progress", handler),
  onVaultAnalysisProgress: (handler: (payload: AnalysisProgressEvent) => void): Promise<UnlistenFn> =>
    listenEvent<AnalysisProgressEvent>("vault:analysis_progress", handler),
};
