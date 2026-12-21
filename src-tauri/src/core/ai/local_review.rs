use serde_json::{json, Value};

use crate::core::ai::{ChatContext, ToolTraceItem};
use crate::core::tools::execute_tool;
use crate::core::AppError;
use crate::db::Database;

fn load_attached_texts(db: &Database, ids: &[String]) -> Result<Vec<(String, String)>, AppError> {
    let mut out = Vec::new();
    db.with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT filename, extracted_text FROM client_files WHERE id = ?1")?;
        for id in ids {
            if let Ok(pair) = stmt.query_row([id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
                out.push(pair);
            }
        }
        Ok(())
    })?;
    Ok(out)
}

fn find_matching_line<'a>(lines: &[&'a str], keywords: &[&str]) -> Option<&'a str> {
    lines.iter().copied().find(|line| {
        let low = line.to_lowercase();
        keywords.iter().any(|k| low.contains(k))
    })
}

/// Deterministic offline contract risk review referencing concrete clauses and RF codes.
pub fn run_contract_review(
    db: &Database,
    prompt: &str,
    ctx: &ChatContext,
    traces: &mut Vec<ToolTraceItem>,
) -> Result<String, AppError> {
    let mut files = load_attached_texts(db, &ctx.attached_file_ids)?;

    let search_args = json!({ "client_id": ctx.client_id, "query": "договор" });
    if let Ok(res) = execute_tool(db, "search_client_files", search_args.clone()) {
        let count = res["items"].as_array().map(|a| a.len()).unwrap_or(0);
        traces.push(ToolTraceItem {
            name: "search_client_files".into(),
            args: search_args,
            summary: format!("Найдено файлов: {count}"),
            ok: true,
        });
        if files.is_empty() {
            if let Some(arr) = res["items"].as_array() {
                for item in arr.iter().take(2) {
                    let fname = item["filename"].as_str().unwrap_or("договор").to_string();
                    let text = item["extracted_text"].as_str().unwrap_or("").to_string();
                    if !text.is_empty() {
                        files.push((fname, text));
                    }
                }
            }
        }
    }

    for (code_id, art_num) in [("GK_RF", "333"), ("GK_RF", "782"), ("APK_RF", "4")] {
        let args = json!({ "code_id": code_id, "article_num": art_num });
        let ok = execute_tool(db, "get_article", args.clone()).is_ok();
        traces.push(ToolTraceItem {
            name: "get_article".into(),
            args,
            summary: format!("Проверена ст. {art_num} ({code_id})"),
            ok,
        });
    }

    let (source_name, combined_text) = if let Some((fname, txt)) = files.first() {
        (fname.clone(), txt.clone())
    } else if let Some(doc_id) = ctx.active_doc_id.as_deref() {
        let args = json!({ "doc_id": doc_id });
        let res = execute_tool(db, "read_document", args.clone()).unwrap_or(Value::Null);
        traces.push(ToolTraceItem {
            name: "read_document".into(),
            args,
            summary: "Прочитан активный документ".into(),
            ok: res.get("id").is_some(),
        });
        (
            res["title"].as_str().unwrap_or("Активный документ").to_string(),
            res["plain_text"].as_str().unwrap_or(prompt).to_string(),
        )
    } else {
        ("Текст запроса".to_string(), prompt.to_string())
    };

    let lines: Vec<&str> = combined_text.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    let mut risks = Vec::new();

    if let Some(line) = find_matching_line(&lines, &["односторон", "отказ", "расторж"]) {
        risks.push(format!(
            "1. **[Высокий риск] Односторонний отказ без компенсации расходов** — `{line}`.\n   Норма: ст. 310, ст. 782 ГК РФ. Заказчик при отказе от договора возмездного оказания услуг обязан возместить исполнителю фактически понесённые расходы."
        ));
    } else {
        risks.push(
            "1. **[Средний риск] Порядок расторжения и одностороннего отказа не детализирован**.\n   Норма: ст. 310, ст. 450, ст. 782 ГК РФ. Рекомендуется зафиксировать срок уведомления и порядок расчётов при отказе."
                .to_string(),
        );
    }

    if let Some(line) = find_matching_line(&lines, &["неустойк", "штраф", "ответствен", "пен"]) {
        risks.push(format!(
            "2. **[Высокий риск] Чрезмерная или несимметричная ответственность** — `{line}`.\n   Норма: ст. 330, ст. 333, ст. 395 ГК РФ. Неустойка выше 0,1% в день может быть снижена судом по ст. 333 ГК РФ как явно несоразмерная; рекомендуется установить лимит (например, не более 10% цены договора)."
        ));
    } else {
        risks.push(
            "2. **[Средний риск] Отсутствуют условия о размере неустойки и пределе ответственности**.\n   Норма: ст. 330, ст. 395 ГК РФ. При отсутствии договорной неустойки применяются проценты по ключевой ставке ЦБ РФ (ст. 395 ГК РФ)."
                .to_string(),
        );
    }

    if let Some(line) = find_matching_line(&lines, &["суд", "спор", "претенз", "досудебн"]) {
        risks.push(format!(
            "3. **[Высокий риск] Нарушение обязательного досудебного порядка** — `{line}`.\n   Норма: ч. 5 ст. 4 АПК РФ. Для арбитражных споров о взыскании денежных средств досудебный претензионный порядок является обязательным (30 календарных дней по умолчанию)."
        ));
    } else {
        risks.push(
            "3. **[Низкий риск] Не указаны подсудность и претензионный срок**.\n   Норма: ч. 5 ст. 4 АПК РФ, ст. 37 АПК РФ. Рекомендуется закрепить 10–30-дневный срок ответа на претензию и договорную подсудность."
                .to_string(),
        );
    }

    Ok(format!(
        "### Чек-лист правовых рисков: {source_name}\n\n{}\n\n**Рекомендация:** подготовить протокол разногласий с приведением формулировок в соответствие со ст. 309, 310, 333, 782 ГК РФ и ч. 5 ст. 4 АПК РФ.",
        risks.join("\n\n")
    ))
}
