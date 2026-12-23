use crate::core::ai::ChatContext;

/// Enforces the 4 user-controlled source toggles (`Кодексы РФ`, `Судебная практика`,
/// `Файлы доверителя`, `Интернет`) across both LLM tool schemas and execution.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ToolPolicy {
    pub use_codes: bool,
    pub use_practice: bool,
    pub use_files: bool,
    pub use_web: bool,
    pub has_active_doc: bool,
}

impl ToolPolicy {
    pub fn from_context(ctx: &ChatContext) -> Self {
        Self {
            use_codes: ctx.use_codes,
            use_practice: ctx.use_practice,
            use_files: ctx.use_files,
            use_web: ctx.use_web,
            has_active_doc: ctx
                .active_doc_id
                .as_deref()
                .is_some_and(|s| !s.trim().is_empty()),
        }
    }

    pub fn is_tool_allowed(&self, name: &str) -> bool {
        match name {
            "search_laws" | "get_article" | "check_citations" => self.use_codes,
            "search_practice" => self.use_practice,
            "search_client_files"
            | "list_clients"
            | "get_client"
            | "list_documents"
            | "search_vaults" => self.use_files,
            "read_document" => self.use_files || self.has_active_doc,
            "web_search" | "fetch_webpage" | "search_pravo_live" => self.use_web,
            "list_templates"
            | "create_document"
            | "update_document"
            | "assign_document_client"
            | "calculate_state_duty"
            | "calculate_penalty" => true,
            _ => false,
        }
    }

    pub fn disabled_reason(&self, name: &str) -> String {
        match name {
            "search_laws" | "get_article" | "check_citations" => {
                "Источник «Кодексы РФ» отключён пользователем в настройках источников чата.".into()
            }
            "search_practice" => {
                "Источник «Судебная практика» отключён пользователем в настройках источников чата.".into()
            }
            "search_client_files"
            | "list_clients"
            | "get_client"
            | "list_documents"
            | "read_document"
            | "search_vaults" => {
                "Источник «Файлы доверителя» отключён пользователем в настройках источников чата.".into()
            }
            "web_search" | "fetch_webpage" | "search_pravo_live" => {
                "Источник «Интернет» отключён пользователем в настройках источников чата.".into()
            }
            other => format!("Неизвестный инструмент агента: {other}"),
        }
    }

    pub fn describe_for_prompt(&self) -> String {
        let mut enabled = Vec::new();
        let mut disabled = Vec::new();
        for (flag, label) in [
            (self.use_codes, "Кодексы РФ (локальная база)"),
            (self.use_practice, "Судебная практика (ВС/КС РФ)"),
            (self.use_files, "Файлы доверителя и ИИ-Архивы"),
            (self.use_web, "Интернет (веб-поиск, pravo.gov.ru, чтение страниц)"),
        ] {
            if flag { enabled.push(label); } else { disabled.push(label); }
        }
        let mut out = format!("Разрешённые источники: {}.", if enabled.is_empty() { "нет".to_string() } else { enabled.join(", ") });
        if !disabled.is_empty() {
            out.push_str(&format!(" Отключённые источники (не вызывай их инструменты): {}.", disabled.join(", ")));
        }
        out
    }
}
