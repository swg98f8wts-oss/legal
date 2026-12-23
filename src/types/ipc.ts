import type { ThemeMode } from "@/lib/theme";

export interface ChatThreadRecord {
  id: string;
  title: string;
  client_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ToolTraceItem {
  name: string;
  args: unknown;
  summary: string;
  ok: boolean;
}

export interface ChatMessageRecord {
  id: string;
  thread_id: string;
  role: string;
  content: string;
  tool_calls: ToolTraceItem[];
  linked_doc_id: string | null;
  created_at: string;
}

export interface ChatContext {
  client_id?: string | null;
  attached_file_ids: string[];
  active_doc_id?: string | null;
  deep_research?: boolean;
  document_text?: string | null;
  selected_text?: string | null;
  allow_web_search?: boolean;
}

export interface SendChatRequest {
  thread_id?: string | null;
  prompt: string;
  context: ChatContext;
}

export interface DocEditAction {
  mode: "replace_selection" | "replace_text" | "append" | string;
  target?: string | null;
  content: string;
  summary: string;
}

export interface AssistantTurn {
  thread_id: string;
  user_message_id: string;
  assistant_message_id: string;
  content: string;
  tool_calls: ToolTraceItem[];
  linked_doc_id: string | null;
  rollback_version_id: string | null;
  doc_edit?: DocEditAction | null;
}

export type StreamEventPayload =
  | { kind: "delta"; thread_id: string; delta: string }
  | { kind: "reasoning"; thread_id: string; delta: string }
  | { kind: "tool_call"; thread_id: string; tool: ToolTraceItem }
  | { kind: "done"; turn: AssistantTurn };

export type GlobalSearchEntity =
  | "article"
  | "practice"
  | "document"
  | "client"
  | "template";

export interface GlobalSearchHit {
  entity: GlobalSearchEntity | string;
  id: string;
  title: string;
  subtitle: string;
  extra: string | null;
}

export interface AiConfig {
  mode: "local_demo" | "openai" | string;
  base_url: string;
  api_key: string;
  model: string;
}

export interface LawyerProfile {
  full_name: string;
  status: string;
  firm_name: string;
  phone: string;
  email: string;
  address: string;
}

export interface PracticeProviderConfig {
  mode: "local_sqlite" | "remote_rest" | string;
  base_url: string;
  bearer_token: string;
}

export interface AppSettings {
  theme: ThemeMode | string;
  reduced_motion: boolean;
  ui_scale: number;
  editor_paper_dark: boolean;
  ai: AiConfig;
  lawyer: LawyerProfile;
  practice_provider: PracticeProviderConfig;
}
