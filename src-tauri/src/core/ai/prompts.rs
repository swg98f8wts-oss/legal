use rusqlite::OptionalExtension;

use crate::core::ai::ChatContext;
use crate::core::tools::ToolPolicy;
use crate::db::Database;

pub const ACTIVE_DOC_CONTEXT_LIMIT: usize = 24_000;

pub const FINAL_SYNTHESIS_NUDGE: &str = "Все необходимые инструменты уже выполнены и их результаты приведены выше. \
Теперь дай пользователю полный, структурированный и подробный итоговый ответ на русском языке со ссылками на статьи кодексов РФ и найденные источники [Название](https://...). \
Не перечисляй свои шаги поиска и не вызывай инструменты.";

pub fn build_main_system_prompt(policy: &ToolPolicy, deep_research: bool, has_active_doc: bool) -> String {
    let mut parts = vec![
        "Ты — профессиональный ИИ-агент российского юриста в приложении Legal.".to_string(),
        "Опирайся на актуальное законодательство РФ и используй доступные инструменты Tool Bus.".to_string(),
        policy.describe_for_prompt(),
        "Сделай целевые вызовы инструментов и дай полный, структурированный, практичный ответ на русском языке (не ограничивайся описанием шагов поиска).".to_string(),
        "Всегда указывай точные ссылки на статьи кодексов РФ (например, ст. 395 ГК РФ).".to_string(),
    ];

    if policy.use_web {
        parts.push("Когда нужны актуальные ставки, тарифы, свежие поправки, новости законодательства или факты за пределами офлайн-базы — используй web_search и search_pravo_live, а для глубокого изучения ключевого источника читай страницу через fetch_webpage. В конце каждого абзаца с фактами из интернета добавляй Markdown-ссылку [Название](https://...) для отображения кнопки-источника.".to_string());
    }
    if policy.use_files {
        parts.push("Если используешь фрагменты из «ИИ-Архива» (search_vaults), вставляй в ответ полученную метку cite_token вида [[vault:file_id:chunk_id|Файл, стр. N]] для кликабельной ссылки на оригинал.".to_string());
    }
    if has_active_doc {
        parts.push("Открыт документ в редакторе: для внесения изменений в текст вызывай update_document с его doc_id. Если текст документа длинный и передан не полностью — сначала прочитай его через read_document.".to_string());
    }
    if deep_research {
        parts.push(
            "АКТИВЕН РЕЖИМ «ГЛУБОКОЕ ИССЛЕДОВАНИЕ». Выполни последовательный правовой анализ по всем разрешённым источникам:\n\
             1) Выдели ключевые правовые вопросы и проверь нормы кодексов РФ (search_laws, get_article).\n\
             2) Подбери актуальную судебную практику и позиции ВС/КС РФ (search_practice).\n\
             3) Если включён Интернет — выполни web_search / search_pravo_live и при необходимости прочитай 1–3 первоисточника через fetch_webpage.\n\
             4) Если включены Файлы — проверь вложения, документы доверителя и ИИ-Архивы (search_vaults).\n\
             5) Если включены Кодексы — верифицируй упомянутые статьи через check_citations.\n\
             6) Сформируй итоговое правовое заключение со структурой: ## Краткий вывод, ## Нормативная база, ## Судебная практика, ## Риски и актуальные данные, ## Рекомендации."
                .to_string(),
        );
    }

    parts.join("\n\n")
}

/// Builds a Russian workspace context note respecting `ToolPolicy` and the 24,000-char active doc budget.
pub fn build_context_note_with_policy(db: &Database, ctx: &ChatContext, policy: &ToolPolicy) -> Option<String> {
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
                    parts.push(format!("Активный доверитель (id={cid}): {name}, ИНН {inn}, ОГРН {ogrn}, адрес: {addr}. Фабула: {matter}"));
                }
            }
        }
        if let Some(doc_id) = ctx.active_doc_id.as_deref().filter(|s| !s.trim().is_empty()) {
            if let Ok(Some((title, doc_type))) = conn
                .query_row("SELECT title, doc_type FROM documents WHERE id = ?1", [doc_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                .optional()
            {
                parts.push(format!("Активный открытый документ (doc_id={doc_id}, тип={doc_type}): «{title}»."));
            }
        }
        if let Some(sel) = ctx.selected_text.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let snip: String = sel.chars().take(3000).collect();
            parts.push(format!("Выделенный фрагмент документа:\n{snip}"));
        }
        if let Some(body) = ctx.document_text.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let total_chars = body.chars().count();
            let snip: String = body.chars().take(ACTIVE_DOC_CONTEXT_LIMIT).collect();
            if total_chars > ACTIVE_DOC_CONTEXT_LIMIT {
                parts.push(format!("Текущий текст открытого документа (показано {ACTIVE_DOC_CONTEXT_LIMIT} из {total_chars} символов; для чтения целиком используй read_document):\n{snip}"));
            } else {
                parts.push(format!("Текущий текст открытого документа:\n{snip}"));
            }
        }
        if policy.use_files {
            for fid in ctx.attached_file_ids.iter().take(4) {
                if let Ok(Some((fname, text))) = conn
                    .query_row("SELECT filename, extracted_text FROM client_files WHERE id = ?1", [fid], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                    .optional()
                {
                    let snippet: String = text.chars().take(3500).collect();
                    parts.push(format!("Прикреплённый файл «{fname}» (id={fid}):\n{snippet}"));
                }
            }
        }
        Ok(())
    });
    if parts.is_empty() {
        None
    } else {
        Some(format!("Контекст рабочего пространства:\n{}", parts.join("\n\n")))
    }
}
