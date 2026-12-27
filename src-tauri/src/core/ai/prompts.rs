use rusqlite::OptionalExtension;

use crate::core::ai::prompt_modules::{
    TaskKind, CORE_PROMPT, MODULE_CONTRACT_REVIEW, MODULE_DOC_DRAFT, MODULE_DOC_EDIT,
    MODULE_PRACTICE,
};
use crate::core::ai::ChatContext;
use crate::core::tools::ToolPolicy;
use crate::db::Database;

pub const ACTIVE_DOC_CONTEXT_LIMIT: usize = 12_000;
const ACTIVE_DOC_WITH_SELECTION_LIMIT: usize = 6_000;
const ATTACHED_FILE_SNIPPET_LIMIT: usize = 2_500;
const ATTACHED_FILES_TOTAL_LIMIT: usize = 8_000;

pub const FINAL_SYNTHESIS_NUDGE: &str = "Инструменты уже выполнены, результаты выше. \
Дай итоговый ответ пользователю строго по правилам формы (сначала прямой ответ, затем краткое объяснение и шаги) со ссылками на проверенные статьи и источники [Название](https://...). \
Не перечисляй шаги поиска и не вызывай инструменты.";

/// Builds the system prompt: Block 1 (Core) always + at most ONE Block 2 module + concise tool rules.
pub fn build_main_system_prompt_for_task(
    policy: &ToolPolicy,
    task: TaskKind,
    deep_research: bool,
    has_active_doc: bool,
) -> String {
    if task == TaskKind::SmallTalk && !deep_research {
        return CORE_PROMPT.to_string();
    }

    let mut parts = vec![CORE_PROMPT.to_string()];

    match task {
        TaskKind::DocumentEdit => parts.push(MODULE_DOC_EDIT.to_string()),
        TaskKind::ContractReview => parts.push(MODULE_CONTRACT_REVIEW.to_string()),
        TaskKind::DocumentDraft => parts.push(MODULE_DOC_DRAFT.to_string()),
        TaskKind::PracticeSearch => parts.push(MODULE_PRACTICE.to_string()),
        TaskKind::SmallTalk | TaskKind::LegalQuestion => {}
    }

    let mut tool_rules = vec![policy.describe_for_prompt()];
    if policy.use_web {
        tool_rules.push("Для свежих норм, ставок и фактов используй web_search / search_pravo_live / fetch_webpage и ставь ссылку [Название](https://...) в конце абзаца.".into());
    }
    if policy.use_files {
        tool_rules.push("Для фрагментов из ИИ-Архива (search_vaults) вставляй метку [[vault:file_id:chunk_id|Файл, стр. N]].".into());
    }
    if has_active_doc {
        tool_rules.push("Открыт документ в редакторе: для правки вызывай update_document с его doc_id; если текст сокращён, читай целиком через read_document.".into());
    } else if matches!(task, TaskKind::DocumentDraft) {
        tool_rules.push("Если пользователь просит создать/сохранить документ в программе, вызови create_document.".into());
    }
    parts.push(format!("### Инструменты\n{}", tool_rules.join("\n")));

    if deep_research {
        parts.push(
            "### Глубокое исследование\n\
             Проверь по очереди все разрешённые источники: нормы кодексов (search_laws, get_article, check_citations), \
             судебную практику (search_practice), интернет и первоисточники (web_search, search_pravo_live, fetch_webpage), \
             файлы доверителя и архивы (search_vaults). Затем дай чёткий структурированный вывод."
                .to_string(),
        );
    }

    parts.join("\n\n")
}

/// Backward-compatible wrapper defaulting to `TaskKind::LegalQuestion`.
#[allow(dead_code)]
pub fn build_main_system_prompt(policy: &ToolPolicy, deep_research: bool, has_active_doc: bool) -> String {
    build_main_system_prompt_for_task(policy, TaskKind::LegalQuestion, deep_research, has_active_doc)
}

/// Builds a token-budgeted workspace context note respecting `ToolPolicy` and `TaskKind`.
pub fn build_context_note_for_task(
    db: &Database,
    ctx: &ChatContext,
    policy: &ToolPolicy,
    task: TaskKind,
) -> Option<String> {
    if task == TaskKind::SmallTalk {
        return None;
    }
    let mut parts = Vec::new();
    let _ = db.with_conn(|conn| {
        if policy.use_files {
            if let Some(cid) = ctx.client_id.as_deref().filter(|s| !s.trim().is_empty()) {
                if let Ok(Some((name, inn, ogrn, addr, matter))) = conn
                    .query_row(
                        "SELECT name, inn, ogrn, address, matter_summary FROM clients WHERE id = ?1",
                        [cid],
                        |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?)),
                    )
                    .optional()
                {
                    let short_matter: String = matter.chars().take(600).collect();
                    parts.push(format!("Доверитель (id={cid}): {name}, ИНН {inn}, ОГРН {ogrn}, адрес: {addr}. Фабула: {short_matter}"));
                }
            }
        }
        if let Some(doc_id) = ctx.active_doc_id.as_deref().filter(|s| !s.trim().is_empty()) {
            if let Ok(Some((title, doc_type))) = conn
                .query_row("SELECT title, doc_type FROM documents WHERE id = ?1", [doc_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                .optional()
            {
                parts.push(format!("Открытый документ (doc_id={doc_id}, тип={doc_type}): «{title}»."));
            }
        }
        let has_sel = ctx.selected_text.as_deref().map(str::trim).is_some_and(|s| !s.is_empty());
        if let Some(sel) = ctx.selected_text.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let snip: String = sel.chars().take(3000).collect();
            parts.push(format!("Выделенный фрагмент документа:\n{snip}"));
        }
        if let Some(body) = ctx.document_text.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let limit = if has_sel && task == TaskKind::DocumentEdit {
                ACTIVE_DOC_WITH_SELECTION_LIMIT
            } else {
                ACTIVE_DOC_CONTEXT_LIMIT
            };
            let total_chars = body.chars().count();
            let snip: String = body.chars().take(limit).collect();
            if total_chars > limit {
                parts.push(format!("Текст документа (показано {limit} из {total_chars} симв.; целиком — read_document):\n{snip}"));
            } else {
                parts.push(format!("Текст документа:\n{snip}"));
            }
        }
        if policy.use_files {
            let mut remaining = ATTACHED_FILES_TOTAL_LIMIT;
            for fid in ctx.attached_file_ids.iter().take(4) {
                if remaining == 0 { break; }
                if let Ok(Some((fname, text))) = conn
                    .query_row("SELECT filename, extracted_text FROM client_files WHERE id = ?1", [fid], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                    .optional()
                {
                    let take_n = ATTACHED_FILE_SNIPPET_LIMIT.min(remaining);
                    let snippet: String = text.chars().take(take_n).collect();
                    remaining = remaining.saturating_sub(snippet.chars().count());
                    parts.push(format!("Файл «{fname}» (id={fid}):\n{snippet}"));
                }
            }
        }
        Ok(())
    });
    if parts.is_empty() {
        None
    } else {
        Some(format!("Контекст:\n{}", parts.join("\n\n")))
    }
}

/// Backward-compatible wrapper.
#[allow(dead_code)]
pub fn build_context_note_with_policy(db: &Database, ctx: &ChatContext, policy: &ToolPolicy) -> Option<String> {
    build_context_note_for_task(db, ctx, policy, TaskKind::LegalQuestion)
}
