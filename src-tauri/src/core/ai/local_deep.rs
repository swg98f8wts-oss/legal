use serde_json::{json, Value};

use crate::core::ai::{ChatContext, DocEditAction, ToolTraceItem};
use crate::core::citations::{check_citations, parse_citations, CitationStatus};
use crate::core::tools::execute_tool;
use crate::db::Database;

fn trace_call(db: &Database, traces: &mut Vec<ToolTraceItem>, name: &str, args: Value, summary: &str) -> Option<Value> {
    match execute_tool(db, name, args.clone()) {
        Ok(val) => { traces.push(ToolTraceItem { name: name.into(), args, summary: summary.into(), ok: true }); Some(val) }
        Err(err) => { traces.push(ToolTraceItem { name: name.into(), args, summary: err.to_string(), ok: false }); None }
    }
}

/// Multi-step legal research combining full RF codes, court practice, and client context.
pub fn run_deep_research(db: &Database, prompt: &str, ctx: &ChatContext, traces: &mut Vec<ToolTraceItem>) -> String {
    let mut law_lines = Vec::new();
    let cites = parse_citations(prompt);
    if ctx.use_codes {
        for c in cites.iter().take(4) {
            if let Some(a) = trace_call(db, traces, "get_article", json!({ "code_id": c.code_id, "article_num": c.article_num, "clause_num": c.clause_num }), &format!("Изучена ст. {} ({})", c.article_num, c.code_id)) {
                let ex: String = a["body_text"].as_str().unwrap_or("").chars().take(240).collect();
                law_lines.push(format!("• **Ст. {} {}** — {}: {ex}", a["article_num"].as_str().unwrap_or(""), a["code_title"].as_str().unwrap_or(a["short_code"].as_str().unwrap_or("")), a["title"].as_str().unwrap_or("")));
            }
        }
        if let Some(res) = trace_call(db, traces, "search_laws", json!({ "query": prompt, "limit": 5 }), "Глубокий поиск по 12 кодексам РФ") {
            for a in res["items"].as_array().into_iter().flatten().take(4) {
                law_lines.push(format!("• **Ст. {} {}** — {}: {}", a["article_num"].as_str().unwrap_or(""), a["short_code"].as_str().unwrap_or(""), a["title"].as_str().unwrap_or(""), a["snippet"].as_str().unwrap_or("")));
            }
        }
    }
    let art_ref = cites.first().map(|c| format!("{}:{}", c.code_id, c.article_num));
    let mut prac_lines = Vec::new();
    if ctx.use_practice {
        if let Some(res) = trace_call(db, traces, "search_practice", json!({ "query": if art_ref.is_some() { "" } else { prompt }, "article_ref": art_ref, "limit": 4 }), "Анализ судебной практики и Пленумов ВС РФ") {
            for c in res["items"].as_array().into_iter().flatten() {
                prac_lines.push(format!("• **{}** ({}) — {}", c["case_number"].as_str().unwrap_or(""), c["court_name"].as_str().unwrap_or(""), c["legal_position"].as_str().unwrap_or("")));
            }
        }
    }
    let mut file_note = String::new();
    if ctx.use_files && (!ctx.attached_file_ids.is_empty() || ctx.client_id.is_some()) {
        if let Some(res) = trace_call(db, traces, "search_client_files", json!({ "client_id": ctx.client_id, "query": prompt }), "Проверка материалов доверителя") {
            let cnt = res["items"].as_array().map_or(0, Vec::len);
            if cnt > 0 { file_note = format!("\n\n### 3. Материалы доверителя\nОбнаружено релевантных совпадений в документах клиента: {cnt}."); }
        }
    }
    let laws_block = if law_lines.is_empty() { "Уточните предмет спора или норму для точечной выборки.".into() } else { law_lines.join("\n") };
    let prac_block = if prac_lines.is_empty() { "Релевантных позиций в локальной базе не найдено.".into() } else { prac_lines.join("\n") };
    format!("### Глубокое правовое исследование\n\n### 1. Применимые нормы права\n{laws_block}\n\n### 2. Судебная практика\n{prac_block}{file_note}")
}

fn parse_replace_request(prompt: &str) -> Option<(String, String)> {
    let low = prompt.to_lowercase();
    let idx = low.find("замен")?;
    let tail = &prompt[idx..];
    let quotes: Vec<&str> = tail.split(['«', '»', '"']).collect();
    if quotes.len() >= 5 {
        let old = quotes[1].trim();
        let new = quotes[3].trim();
        if !old.is_empty() {
            return Some((old.to_string(), new.to_string()));
        }
    }
    let after_cmd = tail.split_once(' ')?.1;
    let (left, right) = after_cmd.split_once(" на ")?;
    let old = left.trim().trim_matches(['«', '»', '"']);
    let new = right.trim().trim_matches(['«', '»', '"', '.']);
    if !old.is_empty() && !new.is_empty() { Some((old.to_string(), new.to_string())) } else { None }
}

fn build_clause_for_prompt(low: &str) -> Option<(&'static str, &'static str)> {
    if low.contains("форс-мажор") || low.contains("непреодолим") {
        Some((
            "Раздел «Форс-мажор» добавлен в документ",
            "ОБСТОЯТЕЛЬСТВА НЕПРЕОДОЛИМОЙ СИЛЫ (ФОРС-МАЖОР)\nСтороны освобождаются от ответственности за частичное или полное неисполнение обязательств, если оно явилось следствием обстоятельств непреодолимой силы (п. 3 ст. 401 ГК РФ). Сторона, для которой создалась невозможность исполнения, обязана письменно уведомить другую Сторону в течение 5 рабочих дней.",
        ))
    } else if low.contains("досудебн") || low.contains("претенз") || low.contains("подсудн") {
        Some((
            "Раздел о досудебном порядке и подсудности добавлен",
            "ПОРЯДОК РАЗРЕШЕНИЯ СПОРОВ\nВсе споры по настоящему Договору подлежат обязательному досудебному (претензионному) урегулированию (ч. 5 ст. 4 АПК РФ). Срок рассмотрения письменной претензии составляет 30 календарных дней с даты её направления. При недостижении согласия спор передаётся в Арбитражный суд по месту нахождения истца.",
        ))
    } else if low.contains("конфиденциальн") {
        Some((
            "Раздел о конфиденциальности добавлен",
            "КОНФИДЕНЦИАЛЬНОСТЬ\nСтороны обязуются сохранять в тайне коммерческую и иную конфиденциальную информацию, полученную в рамках исполнения настоящего Договора (ст. 1465 ГК РФ), в течение всего срока действия Договора и 3 лет после его прекращения.",
        ))
    } else if low.contains("неустойк") || low.contains("штраф") || low.contains("ответственност") {
        Some((
            "Условие о неустойке добавлено в документ",
            "ОТВЕТСТВЕННОСТЬ СТОРОН\nЗа нарушение сроков оплаты или исполнения обязательств виновная Сторона уплачивает неустойку в размере 0,1% от суммы просроченного обязательства за каждый день просрочки (ст. 330 ГК РФ), а также проценты в порядке ст. 395 ГК РФ.",
        ))
    } else {
        None
    }
}

/// Context-aware Agent Q&A and direct live editing for the currently open document.
pub fn run_document_qa(db: &Database, prompt: &str, ctx: &ChatContext, traces: &mut Vec<ToolTraceItem>) -> (String, Option<DocEditAction>) {
    let doc_text = ctx.document_text.as_deref().unwrap_or("");
    let sel = ctx.selected_text.as_deref().map(str::trim).filter(|s| !s.is_empty());
    let focus_text = sel.unwrap_or(doc_text);
    let low = prompt.to_lowercase();

    let checked = check_citations(db, focus_text).unwrap_or_default();
    let active_cnt = checked.iter().filter(|c| c.status == CitationStatus::Active).count();
    let repealed_cnt = checked.iter().filter(|c| c.status == CitationStatus::Repealed).count();
    traces.push(ToolTraceItem { name: "check_citations".into(), args: json!({ "checked": checked.len() }), summary: format!("Проверено ссылок: {}", checked.len()), ok: true });

    if let Some((old, new)) = parse_replace_request(prompt) {
        let edit = DocEditAction { mode: "replace_text".into(), target: Some(old.clone()), content: new.clone(), summary: format!("Заменено «{old}» → «{new}»") };
        traces.push(ToolTraceItem { name: "update_document".into(), args: json!({ "mode": "replace_text" }), summary: edit.summary.clone(), ok: true });
        return (format!("Выполнил замену в документе: **«{old}»** → **«{new}»**."), Some(edit));
    }

    if low.contains("добав") || low.contains("встав") || low.contains("допиш") || low.contains("внеси") {
        if let Some((summary, clause)) = build_clause_for_prompt(&low) {
            let edit = DocEditAction { mode: "append".into(), target: None, content: clause.into(), summary: summary.into() };
            traces.push(ToolTraceItem { name: "update_document".into(), args: json!({ "mode": "append" }), summary: summary.into(), ok: true });
            return (format!("Внёс правку в документ: **{summary}**.\n\n{clause}"), Some(edit));
        }
    }

    if low.contains("переформулир") || low.contains("усил") || low.contains("исправ") || low.contains("редакт") {
        let base = sel.unwrap_or("В силу ст. 309 и ст. 310 ГК РФ обязательства подлежат надлежащему исполнению; односторонний отказ от исполнения обязательства не допускается.");
        let rewritten = format!("На основании ст. 309, ст. 310 и п. 1 ст. 395 ГК РФ, с учётом разъяснений Постановления Пленума ВС РФ № 7 от 24.03.2016: {base}");
        let mode = if sel.is_some() { "replace_selection" } else { "append" };
        let summary = if sel.is_some() { "Выделенный фрагмент усилен и заменён" } else { "Добавлена усиленная правовая формулировка" };
        let edit = DocEditAction { mode: mode.into(), target: None, content: rewritten.clone(), summary: summary.into() };
        traces.push(ToolTraceItem { name: "update_document".into(), args: json!({ "mode": mode }), summary: summary.into(), ok: true });
        return (format!("Внёс правку прямо в документ: **{summary}**.\n\n{rewritten}"), Some(edit));
    }

    let mut sections = Vec::new();
    if let Some(s) = sel {
        let preview: String = s.chars().take(160).collect();
        sections.push(format!("**Анализ выделенного фрагмента:** «{preview}»"));
    }
    if low.contains("риск") || low.contains("провер") || low.contains("ошиб") {
        let mut risks = Vec::new();
        if doc_text.contains("{{") { risks.push("• Обнаружены незаполненные поля шаблона `{{...}}` — заполните реквизиты перед отправкой."); }
        if repealed_cnt > 0 { risks.push("• В тексте есть ссылки на утратившие силу статьи — проверьте блок «Ссылки» вверху редактора."); }
        if !focus_text.to_lowercase().contains("срок") { risks.push("• Не указаны конкретные сроки исполнения обязательств — риск спора по ст. 314 ГК РФ."); }
        if !focus_text.to_lowercase().contains("неустойк") && !focus_text.to_lowercase().contains("395") { risks.push("• Не закреплена договорная неустойка — при просрочке взыскиваются только проценты по ст. 395 ГК РФ."); }
        if !focus_text.to_lowercase().contains("подсудн") && !focus_text.to_lowercase().contains("претенз") { risks.push("• Рекомендуется добавить досудебный порядок (ч. 5 ст. 4 АПК РФ) — напишите «Добавь досудебный порядок», и я внесу его в текст."); }
        sections.push(format!("**Выявленные риски и замечания:**\n{}", risks.join("\n")));
    } else {
        let first_cite = checked.first().map(|c| format!("{}:{}", c.citation.code_id, c.citation.article_num));
        if let Some(res) = trace_call(db, traces, "search_practice", json!({ "query": if first_cite.is_some() { "" } else { prompt }, "article_ref": first_cite, "limit": 3 }), "Подобрана практика по тексту документа") {
            let prac: Vec<String> = res["items"].as_array().into_iter().flatten().map(|c| format!("• **{}** — {}", c["case_number"].as_str().unwrap_or(""), c["legal_position"].as_str().unwrap_or(""))).collect();
            if !prac.is_empty() { sections.push(format!("**Релевантная практика к документу:**\n{}", prac.join("\n"))); }
        }
        if let Some(res) = trace_call(db, traces, "search_laws", json!({ "query": prompt, "limit": 3 }), "Найдены релевантные нормы") {
            let norms: Vec<String> = res["items"].as_array().into_iter().flatten().map(|a| format!("• **Ст. {} {}** — {}", a["article_num"].as_str().unwrap_or(""), a["short_code"].as_str().unwrap_or(""), a["title"].as_str().unwrap_or(""))).collect();
            if !norms.is_empty() { sections.push(format!("**Релевантные статьи законов:**\n{}", norms.join("\n"))); }
        }
    }
    sections.push(format!("Проверено ссылок в тексте: действующих — {active_cnt}, утративших силу — {repealed_cnt}."));
    (sections.join("\n\n"), None)
}
