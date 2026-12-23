import type { UnlistenFn } from "@tauri-apps/api/event";
import { invokeCommand, listenEvent } from "./ipc-core";
import { vaultIpc } from "./vaultIpc";
import type {
  AiConfig, AppSettings, ArticleDetail, ArticleSummary, AssistantTurn,
  ChatMessageRecord, ChatThreadRecord, CheckedCitation, ClientFileRecord,
  ClientRecord, CodeRecord, DocumentRecord, DocumentVersionRecord,
  GlobalSearchHit, ImportLawReport, LawSearchResult, PenaltyRequest,
  PenaltyResult, PracticeCase, PracticeQuery, PravoPublicationRecord,
  SaveDocumentInput, SendChatRequest, StateDutyRequest, StateDutyResult,
  StreamEventPayload, SyncReport, TemplateRecord, TipTapDocJson,
  UpsertClientInput, UpsertTemplateInput, WebSearchConfig, WebSearchTestResult,
} from "@/types/legal";

const DEFAULT_SETTINGS: AppSettings = {
  theme: "light",
  reduced_motion: false,
  ui_scale: 1.1,
  editor_paper_dark: false,
  ai: {
    mode: "local_demo",
    provider: "local_demo",
    base_url: "https://api.openai.com/v1",
    api_key: "",
    model: "gpt-4o-mini",
    gigachat_scope: "GIGACHAT_API_PERS",
    gigachat_oauth_url: "https://ngw.devices.sberbank.ru:9443/api/v2/oauth",
    allow_insecure_tls: false,
    web_search: { mode: "builtin", api_key: "", yandex_folder_id: "", fallback_to_builtin: true },
    saved_profiles: {},
  },
  lawyer: { full_name: "", status: "", firm_name: "", phone: "", email: "", address: "" },
  practice_provider: { mode: "local_sqlite", base_url: "", bearer_token: "" },
};

export const ipc = {
  // Laws & Practice (9 commands)
  listCodes: () =>
    invokeCommand<CodeRecord[]>("list_codes", {}, () => []),
  listCodeArticles: (codeId: string) =>
    invokeCommand<ArticleSummary[]>("list_code_articles", { codeId }, () => []),
  searchLaws: (query: string, codeId?: string | null, limit?: number | null) =>
    invokeCommand<LawSearchResult>("search_laws", { query, codeId: codeId ?? null, limit: limit ?? null }, () => ({ items: [] })),
  getArticle: (codeId: string, articleNum: string, clauseNum?: string | null) =>
    invokeCommand<ArticleDetail>("get_article", { codeId, articleNum, clauseNum: clauseNum ?? null }),
  checkDocumentCitations: (text: string) =>
    invokeCommand<CheckedCitation[]>("check_document_citations", { text }, () => []),
  syncPravo: (query?: string | null) =>
    invokeCommand<SyncReport>("sync_pravo", { query: query ?? null }),
  listPravoPublications: (query?: string | null, limit?: number | null) =>
    invokeCommand<PravoPublicationRecord[]>("list_pravo_publications", { query: query ?? null, limit: limit ?? null }, () => []),
  importLocalLaw: (path: string) =>
    invokeCommand<ImportLawReport>("import_local_law", { path }),
  searchPractice: (query: PracticeQuery) =>
    invokeCommand<PracticeCase[]>("search_practice", { query }, () => []),
  syncKsrfPractice: () =>
    invokeCommand<SyncReport>("sync_ksrf_practice", {}),

  // Documents, Versions, DOCX & Calculators (11 commands)
  listDocuments: (clientId?: string | null, query?: string | null) =>
    invokeCommand<DocumentRecord[]>("list_documents", { clientId: clientId ?? null, query: query ?? null }, () => []),
  getDocument: (id: string) =>
    invokeCommand<DocumentRecord>("get_document", { id }),
  saveDocument: (payload: SaveDocumentInput) =>
    invokeCommand<DocumentRecord>("save_document", { payload }),
  deleteDocument: (id: string) =>
    invokeCommand<void>("delete_document", { id }),
  assignDocumentClient: (docId: string, clientId?: string | null) =>
    invokeCommand<DocumentRecord>("assign_document_client", { docId, clientId: clientId ?? null }),
  listDocumentVersions: (docId: string) =>
    invokeCommand<DocumentVersionRecord[]>("list_document_versions", { docId }, () => []),
  restoreDocumentVersion: (docId: string, versionId: string) =>
    invokeCommand<DocumentRecord>("restore_document_version", { docId, versionId }),
  exportDocx: (docId: string, outputPath: string) =>
    invokeCommand<void>("export_docx", { docId, outputPath }),
  importDocx: (path: string) =>
    invokeCommand<TipTapDocJson>("import_docx", { path }),
  calculateStateDuty: (request: StateDutyRequest) =>
    invokeCommand<StateDutyResult>("calculate_state_duty", { request }),
  calculatePenalty: (request: PenaltyRequest) =>
    invokeCommand<PenaltyResult>("calculate_penalty", { request }),

  // Templates (4 commands)
  listTemplates: (category?: string | null) =>
    invokeCommand<TemplateRecord[]>("list_templates", { category: category ?? null }, () => []),
  upsertTemplate: (payload: UpsertTemplateInput) =>
    invokeCommand<TemplateRecord>("upsert_template", { payload }),
  deleteTemplate: (id: string) =>
    invokeCommand<void>("delete_template", { id }),
  createFromTemplate: (
    templateId: string,
    title?: string | null,
    clientId?: string | null,
    variables?: Record<string, string> | null,
  ) =>
    invokeCommand<DocumentRecord>("create_from_template", {
      templateId,
      title: title ?? null,
      clientId: clientId ?? null,
      variables: variables ?? null,
    }),

  // CRM & Client Files (7 commands)
  listClients: (query?: string | null) =>
    invokeCommand<ClientRecord[]>("list_clients", { query: query ?? null }, () => []),
  getClient: (id: string) =>
    invokeCommand<ClientRecord>("get_client", { id }),
  upsertClient: (payload: UpsertClientInput) =>
    invokeCommand<ClientRecord>("upsert_client", { payload }),
  deleteClient: (id: string) =>
    invokeCommand<void>("delete_client", { id }),
  attachClientFile: (clientId: string | null | undefined, path: string) =>
    invokeCommand<ClientFileRecord>("attach_client_file", { clientId: clientId ?? null, path }),
  listClientFiles: (clientId?: string | null) =>
    invokeCommand<ClientFileRecord[]>("list_client_files", { clientId: clientId ?? null }, () => []),
  deleteClientFile: (id: string) =>
    invokeCommand<void>("delete_client_file", { id }),

  // Chat, Streaming & Global Search (5 commands + event listener)
  listChatThreads: (clientId?: string | null) =>
    invokeCommand<ChatThreadRecord[]>("list_chat_threads", { clientId: clientId ?? null }, () => []),
  getChatMessages: (threadId: string) =>
    invokeCommand<ChatMessageRecord[]>("get_chat_messages", { threadId }, () => []),
  deleteChatThread: (threadId: string) =>
    invokeCommand<void>("delete_chat_thread", { threadId }),
  cancelChatStream: (requestId: string) =>
    invokeCommand<boolean>("cancel_chat_stream", { requestId }, () => false),
  sendChatMessage: (request: SendChatRequest) =>
    invokeCommand<AssistantTurn>("send_chat_message", { request }),
  globalSearch: (query: string, limit?: number | null) =>
    invokeCommand<GlobalSearchHit[]>("global_search", { query, limit: limit ?? null }, () => []),
  onChatStream: (handler: (payload: StreamEventPayload) => void): Promise<UnlistenFn> =>
    listenEvent<StreamEventPayload>("chat:stream", handler),

  // Settings & System (6 commands + corpus event)
  getSettings: () =>
    invokeCommand<AppSettings>("get_settings", {}, () => DEFAULT_SETTINGS),
  saveSettings: (settings: AppSettings) =>
    invokeCommand<AppSettings>("save_settings", { settings }),
  testAiConnection: (config: AiConfig) =>
    invokeCommand<string>("test_ai_connection", { config }),
  testWebSearch: (config: WebSearchConfig, query?: string | null) =>
    invokeCommand<WebSearchTestResult>("test_web_search", { config, query: query ?? null }),
  listSystemFonts: () =>
    invokeCommand<string[]>("list_system_fonts", {}, () => [
      "Times New Roman", "Arial", "Calibri", "Cambria", "Georgia", "PT Serif", "Golos Text", "Courier New",
    ]),
  setUiZoom: (scale: number) =>
    invokeCommand<number>("set_ui_zoom", { scale }, () => scale),
  setWindowTheme: (theme: string) =>
    invokeCommand<void>("set_window_theme", { theme }, () => undefined),
  onCorpusReady: (handler: (loadedCount: number) => void): Promise<UnlistenFn> =>
    listenEvent<number>("corpus:ready", handler),
  onPracticeReady: (handler: (loadedCount: number) => void): Promise<UnlistenFn> =>
    listenEvent<number>("practice:ready", handler),

  // Vault (ИИ-Архив)
  ...vaultIpc,
};

export { IpcError, isTauriRuntime } from "./ipc-core";
