import type { AiConfig, ProviderKind, SavedProviderProfile, WebSearchConfig } from "@/types/legal";

export interface AiPresetDefinition {
  id: string;
  label: string;
  provider: ProviderKind;
  defaultBaseUrl: string;
  defaultModel: string;
  keyLabel: string;
  keyPlaceholder: string;
  suggestedModels: string[];
  showBaseUrl: boolean;
}

export const DEFAULT_GIGACHAT_OAUTH_URL = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth";
export const DEFAULT_GIGACHAT_SCOPE = "GIGACHAT_API_PERS";

export const DEFAULT_WEB_SEARCH: WebSearchConfig = {
  mode: "builtin",
  api_key: "",
  yandex_folder_id: "",
  fallback_to_builtin: true,
};

export const AI_PRESETS: AiPresetDefinition[] = [
  {
    id: "local_demo",
    label: "Локальный режим (офлайн)",
    provider: "local_demo",
    defaultBaseUrl: "",
    defaultModel: "",
    keyLabel: "API-ключ",
    keyPlaceholder: "",
    suggestedModels: [],
    showBaseUrl: false,
  },
  {
    id: "openai",
    label: "OpenAI",
    provider: "openai_compat",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o",
    keyLabel: "API-ключ",
    keyPlaceholder: "sk-...",
    suggestedModels: ["gpt-4o", "gpt-4.1", "gpt-4o-mini", "o3-mini"],
    showBaseUrl: true,
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    provider: "anthropic",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-4-20250514",
    keyLabel: "API-ключ Anthropic",
    keyPlaceholder: "sk-ant-...",
    suggestedModels: ["claude-sonnet-4-20250514", "claude-3-7-sonnet-20250219", "claude-3-5-sonnet-20241022"],
    showBaseUrl: true,
  },
  {
    id: "gigachat",
    label: "Сбер GigaChat (OAuth)",
    provider: "gigachat",
    defaultBaseUrl: "https://api.giga.chat/v1",
    defaultModel: "GigaChat-2-Max",
    keyLabel: "Authorization Key (Base64)",
    keyPlaceholder: "Base64 ключ из личного кабинета Sber",
    suggestedModels: ["GigaChat-2-Max", "GigaChat-2-Pro", "GigaChat-Max", "GigaChat-Pro", "GigaChat", "GigaChat-4"],
    showBaseUrl: true,
  },
  {
    id: "cloudru",
    label: "Cloud.ru Foundation Models (Сбер)",
    provider: "openai_compat",
    defaultBaseUrl: "https://foundation-models.api.cloud.ru/v1",
    defaultModel: "GigaChat/GigaChat-2-Max",
    keyLabel: "API-ключ Cloud.ru",
    keyPlaceholder: "Bearer API Key из Cloud.ru",
    suggestedModels: [
      "GigaChat/GigaChat-2-Max",
      "ai-sage/GigaChat3-10B-A1.8B",
      "Qwen/Qwen3-235B-A22B-Instruct-2507",
      "deepseek-ai/DeepSeek-R1-Distill-Llama-70B",
      "openai/gpt-oss-120b",
    ],
    showBaseUrl: true,
  },
  {
    id: "gemini",
    label: "Google Gemini",
    provider: "gemini",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-2.5-flash",
    keyLabel: "API-ключ Gemini",
    keyPlaceholder: "AIza...",
    suggestedModels: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.0-flash"],
    showBaseUrl: true,
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    provider: "openai_compat",
    defaultBaseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    keyLabel: "API-ключ DeepSeek",
    keyPlaceholder: "sk-...",
    suggestedModels: ["deepseek-chat", "deepseek-reasoner"],
    showBaseUrl: true,
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    provider: "openai_compat",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4o",
    keyLabel: "API-ключ OpenRouter",
    keyPlaceholder: "sk-or-...",
    suggestedModels: ["openai/gpt-4o", "anthropic/claude-sonnet-4", "google/gemini-2.5-pro"],
    showBaseUrl: true,
  },
  {
    id: "ollama",
    label: "Ollama (локально)",
    provider: "openai_compat",
    defaultBaseUrl: "http://127.0.0.1:11434/v1",
    defaultModel: "qwen2.5:14b",
    keyLabel: "API-ключ (необязательно)",
    keyPlaceholder: "ollama",
    suggestedModels: ["qwen2.5:14b", "llama3.3", "deepseek-r1:14b"],
    showBaseUrl: true,
  },
  {
    id: "custom",
    label: "Другой OpenAI-совместимый API",
    provider: "openai_compat",
    defaultBaseUrl: "",
    defaultModel: "",
    keyLabel: "API-ключ",
    keyPlaceholder: "sk-...",
    suggestedModels: [],
    showBaseUrl: true,
  },
];

export function detectActivePresetId(ai: AiConfig): string {
  const provider = ai.provider ?? (ai.mode === "local_demo" ? "local_demo" : null);
  const url = (ai.base_url || "").trim().toLowerCase();
  if (provider === "local_demo" || (provider === null && ai.mode === "local_demo")) return "local_demo";
  if (provider === "anthropic" || url.includes("api.anthropic.com")) return "anthropic";
  if (provider === "gigachat" || url.includes("giga.chat") || url.includes("gigachat.devices.sberbank.ru")) return "gigachat";
  if (url.includes("api.cloud.ru")) return "cloudru";
  if (provider === "gemini" || url.includes("generativelanguage.googleapis.com")) return "gemini";
  if (url.includes("api.deepseek.com")) return "deepseek";
  if (url.includes("openrouter.ai")) return "openrouter";
  if (url.includes("11434")) return "ollama";
  if (url.includes("api.openai.com")) return "openai";
  if (url === "") {
    const m = (ai.model || "").trim().toLowerCase();
    return m.startsWith("gpt-") || m.startsWith("o1") || m.startsWith("o3") || m.startsWith("o4") ? "openai" : "custom";
  }
  return "custom";
}

export function getPresetById(id: string): AiPresetDefinition {
  return AI_PRESETS.find((p) => p.id === id) ?? AI_PRESETS[1];
}

export function switchAiPreset(current: AiConfig, nextPresetId: string, explicitPrevId?: string): AiConfig {
  const prevId = explicitPrevId || detectActivePresetId(current);
  const profiles: Record<string, SavedProviderProfile> = { ...(current.saved_profiles ?? {}) };
  const hasPrevData = Boolean(current.base_url.trim() || current.api_key.trim() || current.model.trim());
  if (prevId !== "local_demo" && hasPrevData) {
    profiles[prevId] = {
      base_url: current.base_url,
      api_key: current.api_key,
      model: current.model,
      gigachat_scope: current.gigachat_scope,
      gigachat_oauth_url: current.gigachat_oauth_url,
      allow_insecure_tls: current.allow_insecure_tls,
    };
  }

  const preset = getPresetById(nextPresetId);
  if (preset.provider === "local_demo") {
    return {
      ...current,
      mode: "local_demo",
      provider: "local_demo",
      saved_profiles: profiles,
      web_search: current.web_search ?? DEFAULT_WEB_SEARCH,
    };
  }

  const restored = profiles[nextPresetId];
  return {
    ...current,
    mode: "openai",
    provider: preset.provider,
    base_url: restored?.base_url?.trim() ? restored.base_url : preset.defaultBaseUrl,
    api_key: restored?.api_key ?? "",
    model: restored?.model?.trim() ? restored.model : preset.defaultModel,
    gigachat_scope: restored?.gigachat_scope ?? current.gigachat_scope ?? DEFAULT_GIGACHAT_SCOPE,
    gigachat_oauth_url: restored?.gigachat_oauth_url ?? current.gigachat_oauth_url ?? DEFAULT_GIGACHAT_OAUTH_URL,
    allow_insecure_tls: restored?.allow_insecure_tls ?? current.allow_insecure_tls ?? false,
    saved_profiles: profiles,
    web_search: current.web_search ?? DEFAULT_WEB_SEARCH,
  };
}
