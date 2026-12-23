use std::collections::HashMap;

use serde::{Deserialize, Serialize};

pub const DEFAULT_GIGACHAT_OAUTH_URL: &str = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth";
pub const DEFAULT_GIGACHAT_SCOPE: &str = "GIGACHAT_API_PERS";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProviderKind {
    LocalDemo,
    #[serde(rename = "openai_compat", alias = "openai", alias = "open_ai_compat")]
    OpenAiCompat,
    Anthropic,
    Gemini,
    #[serde(rename = "gigachat", alias = "giga_chat")]
    GigaChat,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WebSearchProvider {
    #[default]
    #[serde(alias = "auto", alias = "builtin_only")]
    Builtin,
    Tavily,
    Serper,
    Brave,
    Yandex,
}

fn default_true() -> bool {
    true
}

fn default_gigachat_scope() -> String {
    DEFAULT_GIGACHAT_SCOPE.to_string()
}

fn default_gigachat_oauth_url() -> String {
    DEFAULT_GIGACHAT_OAUTH_URL.to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebSearchConfig {
    #[serde(default)]
    pub mode: WebSearchProvider,
    #[serde(default)]
    pub api_key: String,
    #[serde(default)]
    pub yandex_folder_id: String,
    #[serde(default = "default_true")]
    pub fallback_to_builtin: bool,
}

impl Default for WebSearchConfig {
    fn default() -> Self {
        Self {
            mode: WebSearchProvider::Builtin,
            api_key: String::new(),
            yandex_folder_id: String::new(),
            fallback_to_builtin: true,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SavedProviderProfile {
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub gigachat_scope: String,
    #[serde(default)]
    pub gigachat_oauth_url: String,
    #[serde(default)]
    pub allow_insecure_tls: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiConfig {
    #[serde(default = "default_mode")]
    pub mode: String,
    #[serde(default)]
    pub provider: Option<ProviderKind>,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default)]
    pub model: String,
    #[serde(default = "default_gigachat_scope")]
    pub gigachat_scope: String,
    #[serde(default = "default_gigachat_oauth_url")]
    pub gigachat_oauth_url: String,
    #[serde(default)]
    pub allow_insecure_tls: bool,
    #[serde(default)]
    pub web_search: WebSearchConfig,
    #[serde(default)]
    pub saved_profiles: HashMap<String, SavedProviderProfile>,
}

fn default_mode() -> String {
    "local_demo".to_string()
}

impl Default for AiConfig {
    fn default() -> Self {
        Self {
            mode: default_mode(),
            provider: None,
            base_url: "https://api.openai.com/v1".to_string(),
            api_key: String::new(),
            model: "gpt-4o-mini".to_string(),
            gigachat_scope: default_gigachat_scope(),
            gigachat_oauth_url: default_gigachat_oauth_url(),
            allow_insecure_tls: false,
            web_search: WebSearchConfig::default(),
            saved_profiles: HashMap::new(),
        }
    }
}

impl AiConfig {
    /// Resolves the effective provider kind with seamless backward compatibility for v0.6.x settings.
    pub fn resolve_provider(&self) -> ProviderKind {
        if let Some(p) = self.provider {
            return p;
        }
        if self.mode.trim().eq_ignore_ascii_case("local_demo") {
            return ProviderKind::LocalDemo;
        }
        infer_provider_from_url(&self.base_url)
    }

    pub fn is_api_enabled(&self) -> bool {
        self.resolve_provider() != ProviderKind::LocalDemo
    }
}

pub fn infer_provider_from_url(base_url: &str) -> ProviderKind {
    let lower = base_url.trim().to_ascii_lowercase();
    if lower.contains("generativelanguage.googleapis.com") {
        ProviderKind::Gemini
    } else if lower.contains("api.anthropic.com") {
        ProviderKind::Anthropic
    } else if lower.contains("giga.chat") || lower.contains("gigachat.devices.sberbank.ru") {
        ProviderKind::GigaChat
    } else {
        ProviderKind::OpenAiCompat
    }
}
