use serde_json::{json, Value};

use crate::core::ai::config::WebSearchConfig;
use crate::core::ai::history::{ensure_thread, save_chat_message};
use crate::core::ai::local_deep::{run_deep_research, run_document_qa};
use crate::core::ai::local_review::run_contract_review;
use crate::core::ai::{AssistantTurn, ChatContext, ToolTraceItem};
use crate::core::citations::parse_citations;
use crate::core::tools::{execute_tool, run_hybrid_web_search, ToolPolicy};
use crate::core::AppError;
use crate::db::Database;

fn call_and_trace(db: &Database, traces: &mut Vec<ToolTraceItem>, name: &str, args: Value, ok_msg: &str) -> Option<Value> {
    match execute_tool(db, name, args.clone()) {
        Ok(val) => { traces.push(ToolTraceItem { name: name.into(), args, summary: ok_msg.into(), ok: true }); Some(val) }
        Err(err) => { traces.push(ToolTraceItem { name: name.into(), args, summary: err.to_string(), ok: false }); None }
    }
}

fn resolve_client(db: &Database, prompt: &str, ctx: &ChatContext, traces: &mut Vec<ToolTraceItem>) -> Option<Value> {
    if let Some(cid) = ctx.client_id.as_deref() {
        return call_and_trace(db, traces, "get_client", json!({ "client_id": cid }), "Загружена карточка доверителя");
    }
    let list = call_and_trace(db, traces, "list_clients", json!({}), "Проверен список доверителей")?;
    let low = prompt.to_lowercase();
    let matched_id = list["items"].as_array()?.iter().find_map(|c| {
        let hit = ["short_name", "name"].iter().any(|k| {
            c[k].as_str().unwrap_or("").to_lowercase()
                .split(|ch: char| !ch.is_alphanumeric())
                .filter(|w| w.chars().count() >= 4)
                .any(|w| low.contains(w))
        });
        if hit { c["id"].as_str().map(str::to_string) } else { None }
    })?;
    call_and_trace(db, traces, "get_client", json!({ "client_id": matched_id }), "Загружены реквизиты доверителя")
}

fn extract_rub_amount(prompt: &str) -> Option<f64> {
    let digits: String = prompt.chars().filter(|c| c.is_ascii_digit() || *c == ' ').collect();
    digits.split_whitespace().filter_map(|t| t.parse::<f64>().ok()).find(|&v| v >= 1000.0)
}

fn draft_document(
    db: &Database, prompt: &str, low: &str, ctx: &ChatContext, traces: &mut Vec<ToolTraceItem>,
) -> (String, Option<String>, Option<String>) {
    let client = resolve_client(db, prompt, ctx, traces);
    let mut arts: Vec<Value> = parse_citations(prompt).iter().take(3).filter_map(|c| {
        call_and_trace(db, traces, "get_article", json!({ "code_id": c.code_id, "article_num": c.article_num, "clause_num": c.clause_num }), &format!("Получена ст. {} ({})", c.article_num, c.code_id))
    }).collect();
    if arts.is_empty() {
        if let Some(a) = call_and_trace(db, traces, "get_article", json!({ "code_id": "GK_RF", "article_num": "395" }), "Получена ст. 395 ГК РФ") {
            arts.push(a);
        }
    }

    let (doc_type, heading, prefix) = if low.contains("иск") {
        ("claim", "ИСКОВОЕ ЗАЯВЛЕНИЕ", "Исковое заявление")
    } else if low.contains("договор") {
        ("contract", "ПРОЕКТ ДОГОВОРА", "Проект договора")
    } else {
        ("pretension", "ДОСУДЕБНАЯ ПРЕТЕНЗИЯ", "Досудебная претензия")
    };
    let cname = client.as_ref().and_then(|c| c["name"].as_str()).unwrap_or("Доверитель");
    let cinn = client.as_ref().and_then(|c| c["inn"].as_str()).unwrap_or("—");
    let caddr = client.as_ref().and_then(|c| c["address"].as_str()).unwrap_or("—");
    let matter = client.as_ref().and_then(|c| c["matter_summary"].as_str()).unwrap_or(prompt);
    let cid = client.as_ref().and_then(|c| c["id"].as_str());
    let amount = extract_rub_amount(prompt).unwrap_or(1_450_000.0);

    let norms: Vec<String> = arts.iter().map(|a| {
        let excerpt: String = a["body_text"].as_str().unwrap_or("").chars().take(180).collect();
        format!("• ст. {} {} («{}»): {excerpt}", a["article_num"].as_str().unwrap_or(""), a["short_code"].as_str().unwrap_or(""), a["title"].as_str().unwrap_or(""))
    }).collect();
    let blocks = json!([
        { "type": "paragraph", "text": format!("От: {cname} (ИНН {cinn}, адрес: {caddr})") },
        { "type": "heading", "level": 1, "text": heading },
        { "type": "paragraph", "text": format!("Фабула и требования: {matter}") },
        { "type": "paragraph", "text": format!("Правовое обоснование:\n{}", norms.join("\n")) },
        { "type": "paragraph", "text": "На основании ст. 309, 310, 395 ГК РФ и ч. 5 ст. 4 АПК РФ предлагаем в течение 30 календарных дней добровольно исполнить обязательства." }
    ]);

    let (mut linked, mut rollback) = (None, None);
    if let (Some(doc_id), true) = (ctx.active_doc_id.as_deref(), low.contains("обнов") || low.contains("дополн")) {
        if let Some(upd) = call_and_trace(db, traces, "update_document", json!({ "doc_id": doc_id, "content_blocks": blocks }), "Документ обновлён (снимок отката сохранён)") {
            linked = Some(doc_id.to_string());
            rollback = upd["version_id"].as_str().map(str::to_string);
        }
    } else if let Some(created) = call_and_trace(
        db, traces, "create_document",
        json!({ "title": format!("{prefix} — {cname}"), "doc_type": doc_type, "client_id": cid, "content_blocks": blocks, "claim_amount": amount, "court_type": "arbitrazh" }),
        "Создан новый документ в базе",
    ) {
        linked = created["id"].as_str().map(str::to_string);
    }
    let msg = format!("Подготовлен документ **«{prefix} — {cname}»** с подстановкой реквизитов доверителя и проверенных норм права ({}). Вы можете открыть его в редакторе A4 ниже.", norms.len());
    (msg, linked, rollback)
}

/// Deterministic offline Legal Demo Agent exercising the unified Agent Tool Bus.
pub fn run_local_agent(db: &Database, thread_id: Option<&str>, prompt: &str, ctx: &ChatContext) -> Result<AssistantTurn, AppError> {
    let tid = ensure_thread(db, thread_id, prompt, ctx.client_id.as_deref())?;
    let user_msg_id = save_chat_message(db, &tid, "user", prompt, &[], None)?;
    let low = prompt.to_lowercase();
    let (mut traces, mut linked_doc_id, mut rollback_version_id, mut doc_edit) = (Vec::new(), None, None, None);

    let reply = if ctx.document_text.as_deref().is_some_and(|s| !s.trim().is_empty()) || ctx.selected_text.as_deref().is_some_and(|s| !s.trim().is_empty()) {
        let (msg, edit) = run_document_qa(db, prompt, ctx, &mut traces);
        doc_edit = edit;
        msg
    } else if ctx.deep_research || low.contains("глубокое исследование") || low.contains("глубок") {
        run_deep_research(db, prompt, ctx, &mut traces)
    } else if (low.contains("провер") || low.contains("риск") || low.contains("аудит"))
        && (low.contains("договор") || !ctx.attached_file_ids.is_empty())
    {
        run_contract_review(db, prompt, ctx, &mut traces)?
    } else if low.contains("претенз") || low.contains("иск") || low.contains("подготов") || low.contains("состав") {
        let (msg, doc_id, ver_id) = draft_document(db, prompt, &low, ctx, &mut traces);
        linked_doc_id = doc_id;
        rollback_version_id = ver_id;
        msg
    } else if low.contains("госпошлин") || low.contains("пошлин") {
        let amt = extract_rub_amount(prompt).unwrap_or(500_000.0);
        let court = if low.contains("арбитраж") { "arbitrazh" } else { "soyu" };
        let res = call_and_trace(db, &mut traces, "calculate_state_duty", json!({ "court_type": court, "claim_kind": "property", "party_kind": "organization", "claim_amount": amt }), "Выполнен расчёт госпошлины по 259-ФЗ").unwrap_or(Value::Null);
        format!("**Расчёт госпошлины ({court}):**\nСумма: {:.2} ₽\nФормула: {}\nОснование: {}", res["duty_kopecks"].as_f64().unwrap_or(0.0) / 100.0, res["formula_text"].as_str().unwrap_or("—"), res["legal_basis"].as_str().unwrap_or("НК РФ"))
    } else if low.contains("практик") || low.contains("пленум") || low.contains("судебн") {
        if !ctx.use_practice {
            "Источник «Судебная практика» отключён в меню «Источники».".into()
        } else {
            let article_ref = parse_citations(prompt).into_iter().next().map(|c| format!("{}:{}", c.code_id, c.article_num));
            let stop = ["подбери", "подобрать", "найди", "найти", "покажи", "судебную", "судебная", "практику", "практика", "по", "ст", "статье", "статья", "дела", "дело", "для", "в", "рф"];
            let clean_q: String = low
                .split(|c: char| !c.is_alphanumeric())
                .filter(|w| !w.is_empty() && !stop.contains(w))
                .collect::<Vec<_>>()
                .join(" ");
            let query_arg = if article_ref.is_some() { "" } else { clean_q.as_str() };
            let res = call_and_trace(db, &mut traces, "search_practice", json!({ "query": query_arg, "article_ref": article_ref, "limit": 5 }), "Подобрана судебная практика").unwrap_or(Value::Null);
            let lines: Vec<String> = res["items"].as_array().into_iter().flatten().map(|c| format!("• **{}** ({}) — {}", c["case_number"].as_str().unwrap_or(""), c["court_name"].as_str().unwrap_or(""), c["legal_position"].as_str().unwrap_or(""))).collect();
            if lines.is_empty() { "Подходящих позиций в локальной базе практики не найдено.".into() } else { format!("### Подобранная судебная практика\n\n{}", lines.join("\n\n")) }
        }
    } else if !ctx.use_codes {
        if ctx.use_practice {
            let article_ref = parse_citations(prompt).into_iter().next().map(|c| format!("{}:{}", c.code_id, c.article_num));
            let res = call_and_trace(db, &mut traces, "search_practice", json!({ "query": if article_ref.is_some() { "" } else { prompt }, "article_ref": article_ref, "limit": 5 }), "Подобрана судебная практика").unwrap_or(Value::Null);
            let lines: Vec<String> = res["items"].as_array().into_iter().flatten().map(|c| format!("• **{}** ({}) — {}", c["case_number"].as_str().unwrap_or(""), c["court_name"].as_str().unwrap_or(""), c["legal_position"].as_str().unwrap_or(""))).collect();
            if lines.is_empty() { "Источник «Кодексы РФ» отключён, а подходящей практики по запросу не найдено.".into() } else { format!("### Подобранная судебная практика\n\n{}", lines.join("\n\n")) }
        } else {
            "Источник «Кодексы РФ» отключён в меню «Источники».".into()
        }
    } else {
        let mut out: Vec<String> = parse_citations(prompt).iter().take(3).filter_map(|c| {
            call_and_trace(db, &mut traces, "get_article", json!({ "code_id": c.code_id, "article_num": c.article_num }), &format!("Найдена ст. {} ({})", c.article_num, c.code_id))
                .map(|a| format!("**Ст. {} {} — {}**\n{}", a["article_num"].as_str().unwrap_or(""), a["short_code"].as_str().unwrap_or(""), a["title"].as_str().unwrap_or(""), a["body_text"].as_str().unwrap_or("")))
        }).collect();
        if out.is_empty() {
            if let Some(res) = call_and_trace(db, &mut traces, "search_laws", json!({ "query": prompt, "limit": 5 }), "Выполнен поиск по базе кодексов") {
                for a in res["items"].as_array().into_iter().flatten() {
                    out.push(format!("• **Ст. {} {}** — {}: {}", a["article_num"].as_str().unwrap_or(""), a["short_code"].as_str().unwrap_or(""), a["title"].as_str().unwrap_or(""), a["snippet"].as_str().unwrap_or("")));
                }
            }
        }
        if out.is_empty() { "Уточните запрос или укажите номер статьи / кодекса РФ — я проверю норму и подберу практику.".into() } else { out.join("\n\n") }
    };

    let assistant_msg_id = save_chat_message(db, &tid, "assistant", &reply, &traces, linked_doc_id.as_deref())?;
    Ok(AssistantTurn { thread_id: tid, user_message_id: user_msg_id, assistant_message_id: assistant_msg_id, content: reply, reasoning: String::new(), tool_calls: traces, linked_doc_id, rollback_version_id, doc_edit })
}

/// Policy-compliant async local agent: enforces all 4 source toggles and runs hybrid `web_search` when enabled.
pub async fn run_local_agent_async(
    db: &Database,
    thread_id: Option<&str>,
    prompt: &str,
    ctx: &ChatContext,
    web_cfg: &WebSearchConfig,
) -> Result<AssistantTurn, AppError> {
    let policy = ToolPolicy::from_context(ctx);
    let has_doc = ctx.document_text.as_deref().is_some_and(|s| !s.trim().is_empty())
        || ctx.selected_text.as_deref().is_some_and(|s| !s.trim().is_empty());

    if !has_doc && !policy.use_codes && !policy.use_practice && !policy.use_files && !policy.use_web {
        let tid = ensure_thread(db, thread_id, prompt, ctx.client_id.as_deref())?;
        let user_msg_id = save_chat_message(db, &tid, "user", prompt, &[], None)?;
        let reply = "Все источники ответа отключены в меню «Источники». Включите хотя бы один источник (Кодексы РФ, Судебная практика, Файлы доверителя или Интернет) и повторите запрос.".to_string();
        let asst_id = save_chat_message(db, &tid, "assistant", &reply, &[], None)?;
        return Ok(AssistantTurn {
            thread_id: tid,
            user_message_id: user_msg_id,
            assistant_message_id: asst_id,
            content: reply,
            reasoning: String::new(),
            tool_calls: Vec::new(),
            linked_doc_id: None,
            rollback_version_id: None,
            doc_edit: None,
        });
    }

    if !has_doc && policy.use_web && !policy.use_codes && !policy.use_practice && !policy.use_files {
        let tid = ensure_thread(db, thread_id, prompt, ctx.client_id.as_deref())?;
        let user_msg_id = save_chat_message(db, &tid, "user", prompt, &[], None)?;
        let mut traces = Vec::new();
        let reply = match run_hybrid_web_search(web_cfg, prompt, 5, ctx.deep_research, false).await {
            Ok(val) => {
                let items = val["items"].as_array().cloned().unwrap_or_default();
                traces.push(ToolTraceItem {
                    name: "web_search".into(),
                    args: json!({ "query": prompt }),
                    summary: format!("Поиск в интернете: {} (найдено: {})", prompt, items.len()),
                    ok: true,
                });
                let lines: Vec<String> = items.iter().map(|it| {
                    let t = it["title"].as_str().unwrap_or("Источник");
                    let u = it["url"].as_str().unwrap_or("");
                    let s = it["snippet"].as_str().unwrap_or("");
                    format!("• **{t}** — {s} [{t}]({u})")
                }).collect();
                if lines.is_empty() {
                    "По вашему запросу в интернете результатов не найдено.".into()
                } else {
                    format!("### Результаты поиска в интернете\n\n{}", lines.join("\n\n"))
                }
            }
            Err(err) => {
                traces.push(ToolTraceItem {
                    name: "web_search".into(),
                    args: json!({ "query": prompt }),
                    summary: err.to_string(),
                    ok: false,
                });
                format!("Не удалось выполнить поиск в интернете: {err}")
            }
        };
        let asst_id = save_chat_message(db, &tid, "assistant", &reply, &traces, None)?;
        return Ok(AssistantTurn {
            thread_id: tid,
            user_message_id: user_msg_id,
            assistant_message_id: asst_id,
            content: reply,
            reasoning: String::new(),
            tool_calls: traces,
            linked_doc_id: None,
            rollback_version_id: None,
            doc_edit: None,
        });
    }

    let mut filtered_ctx = ctx.clone();
    if !policy.use_files {
        filtered_ctx.attached_file_ids.clear();
        filtered_ctx.client_id = None;
    }
    let mut turn = run_local_agent(db, thread_id, prompt, &filtered_ctx)?;
    if policy.use_web && !has_doc {
        if let Ok(val) = run_hybrid_web_search(web_cfg, prompt, 4, ctx.deep_research, false).await {
            let items = val["items"].as_array().cloned().unwrap_or_default();
            if !items.is_empty() {
                let web_trace = ToolTraceItem {
                    name: "web_search".into(),
                    args: json!({ "query": prompt }),
                    summary: format!("Поиск в интернете: {} (найдено: {})", prompt, items.len()),
                    ok: true,
                };
                turn.tool_calls.push(web_trace);
                let web_lines: Vec<String> = items.iter().map(|it| {
                    let t = it["title"].as_str().unwrap_or("Источник");
                    let u = it["url"].as_str().unwrap_or("");
                    let s = it["snippet"].as_str().unwrap_or("");
                    format!("• **{t}** — {s} [{t}]({u})")
                }).collect();
                turn.content.push_str(&format!("\n\n### Актуальные источники из интернета\n\n{}", web_lines.join("\n")));
                let updated_tools_json = serde_json::to_string(&turn.tool_calls)?;
                let _ = db.with_conn(|conn| {
                    conn.execute(
                        "UPDATE chat_messages SET content = ?1, tool_calls_json = ?2 WHERE id = ?3",
                        rusqlite::params![turn.content, updated_tools_json, turn.assistant_message_id],
                    )?;
                    Ok(())
                });
            }
        }
    }
    Ok(turn)
}
