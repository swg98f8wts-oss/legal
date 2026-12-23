use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};

use crate::commands::settings::load_app_settings;
use crate::commands::AppState;
use crate::core::ai::{
    delete_chat_thread as core_delete_thread, list_chat_threads as core_list_threads,
    load_thread_messages, run_agent_chat, run_local_agent_async, AssistantTurn, ChatContext,
    ChatMessageRecord, ChatThreadRecord, StreamEventPayload,
};
use crate::core::citations::parse_citations;
use crate::core::{stem_russian, AppError};

#[derive(Debug, Clone, Deserialize)]
pub struct SendChatRequest {
    pub thread_id: Option<String>,
    pub prompt: String,
    #[serde(default)]
    pub context: ChatContext,
}

#[derive(Debug, Clone, Serialize)]
pub struct GlobalSearchHit {
    pub entity: String,
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub extra: Option<String>,
}

#[tauri::command]
pub fn list_chat_threads(state: State<'_, AppState>, client_id: Option<String>) -> Result<Vec<ChatThreadRecord>, AppError> {
    core_list_threads(&state.db, client_id.as_deref())
}

#[tauri::command]
pub fn get_chat_messages(state: State<'_, AppState>, thread_id: String) -> Result<Vec<ChatMessageRecord>, AppError> {
    load_thread_messages(&state.db, &thread_id)
}

#[tauri::command]
pub fn delete_chat_thread(state: State<'_, AppState>, thread_id: String) -> Result<(), AppError> {
    core_delete_thread(&state.db, &thread_id)
}

#[tauri::command]
pub fn cancel_chat_stream(state: State<'_, AppState>, request_id: String) -> Result<bool, AppError> {
    let key = request_id.trim();
    if key.is_empty() {
        return Ok(false);
    }
    Ok(state.cancel.cancel(key))
}

#[tauri::command]
pub async fn send_chat_message(
    app: AppHandle,
    state: State<'_, AppState>,
    request: SendChatRequest,
) -> Result<AssistantTurn, AppError> {
    let prompt = request.prompt.trim();
    if prompt.is_empty() {
        return Err(AppError::Validation("Сообщение не может быть пустым".into()));
    }
    let settings = load_app_settings(&state.db)?;
    let req_id = request
        .context
        .request_id
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let mut ctx = request.context;
    ctx.request_id = Some(req_id.clone());

    if settings.ai.is_api_enabled() {
        let (_guard, cancel_rx) = state.cancel.register(&req_id);
        run_agent_chat(
            &state.db,
            &settings.ai,
            request.thread_id.as_deref(),
            prompt,
            &ctx,
            cancel_rx,
            |ev| {
                let _ = app.emit("chat:stream", &ev);
            },
        )
        .await
    } else {
        let (_guard, mut cancel_rx) = state.cancel.register(&req_id);
        let turn = crate::core::ai::providers::http::run_or_cancel(
            run_local_agent_async(
                &state.db,
                request.thread_id.as_deref(),
                prompt,
                &ctx,
                &settings.ai.web_search,
            ),
            &mut cancel_rx,
        )
        .await?;
        for tc in &turn.tool_calls {
            let _ = app.emit(
                "chat:stream",
                &StreamEventPayload::ToolCall {
                    thread_id: turn.thread_id.clone(),
                    request_id: Some(req_id.clone()),
                    tool: tc.clone(),
                },
            );
        }
        let _ = app.emit(
            "chat:stream",
            &StreamEventPayload::Delta {
                thread_id: turn.thread_id.clone(),
                request_id: Some(req_id.clone()),
                delta: turn.content.clone(),
            },
        );
        let _ = app.emit(
            "chat:stream",
            &StreamEventPayload::Done { request_id: Some(req_id), turn: turn.clone() },
        );
        Ok(turn)
    }
}

#[tauri::command]
pub fn global_search(state: State<'_, AppState>, query: String, limit: Option<i64>) -> Result<Vec<GlobalSearchHit>, AppError> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let lim = limit.unwrap_or(6).clamp(1, 20);
    let stemmed = stem_russian(q);
    let pat = format!("%{q}%");

    state.db.with_conn(|conn| {
        let mut hits = Vec::new();
        let mut seen_articles = std::collections::HashSet::new();

        // 1. Direct exact match for legal citations like "статья 15 ГК РФ" or "ст. 395 ГК РФ"
        for cite in parse_citations(q).into_iter().take(4) {
            let mut st = conn.prepare(
                "SELECT a.id, a.code_id, c.short_code, a.article_num, a.title
                 FROM articles a JOIN codes c ON c.id = a.code_id
                 WHERE a.code_id = ?1 AND a.article_num = ?2 LIMIT 1",
            )?;
            for row in st.query_map(params![cite.code_id, cite.article_num], |r| {
                Ok(GlobalSearchHit {
                    entity: "article".into(),
                    id: r.get(0)?,
                    title: format!("Ст. {} {} — {}", r.get::<_, String>(3)?, r.get::<_, String>(2)?, r.get::<_, String>(4)?),
                    subtitle: r.get::<_, String>(1)?,
                    extra: Some(r.get::<_, String>(3)?),
                })
            })? {
                let h = row?;
                if seen_articles.insert(h.id.clone()) {
                    hits.push(h);
                }
            }
        }

        // 2. Direct article number match for queries like "статья 15" or "395"
        let low_q = q.to_lowercase();
        let cleaned_words: Vec<&str> = low_q
            .split(|c: char| !c.is_alphanumeric() && c != '.')
            .filter(|w| !w.is_empty() && !matches!(*w, "статья" | "статьи" | "статью" | "ст" | "пункт" | "п" | "часть" | "ч" | "рф" | "кодекс"))
            .collect();
        if cleaned_words.len() == 1 && cleaned_words[0].chars().next().is_some_and(|c| c.is_ascii_digit()) {
            let mut st = conn.prepare(
                "SELECT a.id, a.code_id, c.short_code, a.article_num, a.title
                 FROM articles a JOIN codes c ON c.id = a.code_id
                 WHERE a.article_num = ?1 LIMIT ?2",
            )?;
            for row in st.query_map(params![cleaned_words[0], lim], |r| {
                Ok(GlobalSearchHit {
                    entity: "article".into(),
                    id: r.get(0)?,
                    title: format!("Ст. {} {} — {}", r.get::<_, String>(3)?, r.get::<_, String>(2)?, r.get::<_, String>(4)?),
                    subtitle: r.get::<_, String>(1)?,
                    extra: Some(r.get::<_, String>(3)?),
                })
            })? {
                let h = row?;
                if seen_articles.insert(h.id.clone()) {
                    hits.push(h);
                }
            }
        }

        // 3. Morphological FTS5 search with legal stop-words cleaned
        let fts_clean = stem_russian(&cleaned_words.join(" "));
        let fts_query = if !fts_clean.is_empty() { fts_clean } else { stemmed.clone() };
        if !fts_query.is_empty() {
            let mut st = conn.prepare(
                "SELECT a.id, a.code_id, c.short_code, a.article_num, a.title
                 FROM articles a JOIN codes c ON c.id = a.code_id JOIN articles_fts f ON f.rowid = a.rowid
                 WHERE articles_fts MATCH ?1 ORDER BY bm25(articles_fts) LIMIT ?2",
            )?;
            for row in st.query_map(params![fts_query, lim], |r| {
                Ok(GlobalSearchHit {
                    entity: "article".into(),
                    id: r.get(0)?,
                    title: format!("Ст. {} {} — {}", r.get::<_, String>(3)?, r.get::<_, String>(2)?, r.get::<_, String>(4)?),
                    subtitle: r.get::<_, String>(1)?,
                    extra: Some(r.get::<_, String>(3)?),
                })
            })? {
                let h = row?;
                if seen_articles.insert(h.id.clone()) {
                    hits.push(h);
                }
            }

            let mut st = conn.prepare(
                "SELECT c.id, c.case_number, c.title, c.court_name
                 FROM court_cases c JOIN court_cases_fts f ON f.rowid = c.rowid
                 WHERE court_cases_fts MATCH ?1 ORDER BY bm25(court_cases_fts) LIMIT ?2",
            )?;
            for row in st.query_map(params![stemmed, lim], |r| {
                Ok(GlobalSearchHit { entity: "practice".into(), id: r.get(0)?, title: r.get(2)?, subtitle: format!("{} — {}", r.get::<_, String>(1)?, r.get::<_, String>(3)?), extra: None })
            })? { hits.push(row?); }
        }
        let mut st = conn.prepare("SELECT id, title, doc_type FROM documents WHERE title LIKE ?1 OR plain_text LIKE ?1 ORDER BY updated_at DESC LIMIT ?2")?;
        for row in st.query_map(params![pat, lim], |r| {
            Ok(GlobalSearchHit { entity: "document".into(), id: r.get(0)?, title: r.get(1)?, subtitle: r.get(2)?, extra: None })
        })? { hits.push(row?); }

        let mut st = conn.prepare("SELECT id, name, inn FROM clients WHERE name LIKE ?1 OR short_name LIKE ?1 OR inn LIKE ?1 LIMIT ?2")?;
        for row in st.query_map(params![pat, lim], |r| {
            Ok(GlobalSearchHit { entity: "client".into(), id: r.get(0)?, title: r.get(1)?, subtitle: format!("ИНН {}", r.get::<_, String>(2)?), extra: None })
        })? { hits.push(row?); }

        let mut st = conn.prepare("SELECT id, name, category FROM templates WHERE name LIKE ?1 LIMIT ?2")?;
        for row in st.query_map(params![pat, lim], |r| {
            Ok(GlobalSearchHit { entity: "template".into(), id: r.get(0)?, title: r.get(1)?, subtitle: r.get(2)?, extra: None })
        })? { hits.push(row?); }

        let mut st = conn.prepare("SELECT id, name, code FROM vaults WHERE name LIKE ?1 OR code LIKE ?1 ORDER BY updated_at DESC LIMIT ?2")?;
        for row in st.query_map(params![pat, lim], |r| {
            let code: String = r.get(2)?;
            Ok(GlobalSearchHit { entity: "vault".into(), id: r.get(0)?, title: r.get(1)?, subtitle: if code.is_empty() { "ИИ-Архив".into() } else { code }, extra: None })
        })? { hits.push(row?); }
        Ok(hits)
    })
}
