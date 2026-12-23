use rusqlite::{params, OptionalExtension, Row};
use serde_json::{json, Value};

use crate::core::citations::{check_citations, parse_citations};
use crate::core::citations_aliases::normalize_code_alias;
use crate::core::{stem_russian, AppError};
use crate::db::Database;

fn map_article_summary(r: &Row<'_>) -> rusqlite::Result<Value> {
    let body: String = r.get(6)?;
    let snippet: String = body.chars().take(240).collect();
    Ok(json!({
        "id": r.get::<_, String>(0)?, "code_id": r.get::<_, String>(1)?,
        "short_code": r.get::<_, String>(2)?, "article_num": r.get::<_, String>(3)?,
        "title": r.get::<_, String>(4)?, "status": r.get::<_, String>(5)?, "snippet": snippet
    }))
}

fn map_practice_row(r: &Row<'_>) -> rusqlite::Result<Value> {
    let cited: Value = serde_json::from_str(&r.get::<_, String>(9)?).unwrap_or_else(|_| json!([]));
    Ok(json!({
        "id": r.get::<_, String>(0)?, "case_number": r.get::<_, String>(1)?,
        "court_name": r.get::<_, String>(2)?, "court_level": r.get::<_, String>(3)?,
        "decision_date": r.get::<_, String>(4)?, "category": r.get::<_, String>(5)?,
        "title": r.get::<_, String>(6)?, "summary": r.get::<_, String>(7)?,
        "legal_position": r.get::<_, String>(8)?, "cited_articles": cited
    }))
}

fn normalize_article_ref_pat(article_ref: &str) -> String {
    let parsed = parse_citations(article_ref);
    let first = parsed.into_iter().next().or_else(|| parse_citations(&format!("ст. {article_ref}")).into_iter().next());
    match first {
        Some(c) => format!("%{}:{}%", c.code_id, c.article_num),
        None => format!("%{}%", article_ref.trim()),
    }
}

pub fn tool_search_laws(db: &Database, args: &Value) -> Result<Value, AppError> {
    let query = args.get("query").and_then(Value::as_str).unwrap_or("").trim();
    if query.is_empty() { return Err(AppError::Validation("Параметр query не может быть пустым".into())); }
    let code_id = args.get("code_id").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty())
        .map(|raw| normalize_code_alias(raw).unwrap_or(raw));
    let limit = args.get("limit").and_then(Value::as_i64).unwrap_or(10).clamp(1, 50);
    let stemmed = stem_russian(query);

    db.with_conn(|conn| {
        let mut items = Vec::new();
        if !stemmed.is_empty() {
            let mut stmt = conn.prepare(
                "SELECT a.id, a.code_id, c.short_code, a.article_num, a.title, a.status, a.body_text
                 FROM articles a JOIN codes c ON c.id = a.code_id JOIN articles_fts f ON f.rowid = a.rowid
                 WHERE articles_fts MATCH ?1 AND (?2 IS NULL OR a.code_id = ?2) ORDER BY bm25(articles_fts) LIMIT ?3",
            )?;
            for row in stmt.query_map(params![stemmed, code_id, limit], map_article_summary)? { items.push(row?); }
        }
        if items.is_empty() {
            let pat = format!("%{query}%");
            let mut stmt = conn.prepare(
                "SELECT a.id, a.code_id, c.short_code, a.article_num, a.title, a.status, a.body_text
                 FROM articles a JOIN codes c ON c.id = a.code_id
                 WHERE (a.article_num LIKE ?1 OR a.title LIKE ?1 OR a.body_text LIKE ?1)
                   AND (?2 IS NULL OR a.code_id = ?2) LIMIT ?3",
            )?;
            for row in stmt.query_map(params![pat, code_id, limit], map_article_summary)? { items.push(row?); }
        }
        Ok(json!({ "items": items }))
    })
}

pub fn tool_get_article(db: &Database, args: &Value) -> Result<Value, AppError> {
    let raw_code = args.get("code_id").and_then(Value::as_str).unwrap_or("").trim();
    let article_num = args.get("article_num").and_then(Value::as_str).unwrap_or("").trim();
    let clause_num = args.get("clause_num").and_then(Value::as_str).filter(|s| !s.trim().is_empty());
    if raw_code.is_empty() || article_num.is_empty() {
        return Err(AppError::Validation("Требуются параметры code_id и article_num".into()));
    }
    let code_id = normalize_code_alias(raw_code).unwrap_or(raw_code);
    db.with_conn(|conn| {
        conn.query_row(
            "SELECT a.id, a.code_id, c.short_code, c.title, a.section_title, a.chapter_title,
                    a.article_num, a.title, a.status, a.body_text, a.clauses_json
             FROM articles a JOIN codes c ON c.id = a.code_id
             WHERE (a.code_id = ?1 OR c.short_code = ?1) AND a.article_num = ?2 LIMIT 1",
            params![code_id, article_num],
            |r| {
                let clauses: Value = serde_json::from_str(&r.get::<_, String>(10)?).unwrap_or_else(|_| json!([]));
                Ok(json!({
                    "id": r.get::<_, String>(0)?, "code_id": r.get::<_, String>(1)?,
                    "short_code": r.get::<_, String>(2)?, "code_title": r.get::<_, String>(3)?,
                    "section_title": r.get::<_, String>(4)?, "chapter_title": r.get::<_, String>(5)?,
                    "article_num": r.get::<_, String>(6)?, "title": r.get::<_, String>(7)?,
                    "status": r.get::<_, String>(8)?, "body_text": r.get::<_, String>(9)?,
                    "clauses": clauses, "highlight_clause": clause_num
                }))
            },
        ).optional()?.ok_or_else(|| AppError::NotFound(format!("Статья {article_num} ({code_id}) не найдена в локальной базе")))
    })
}

pub fn tool_search_practice(db: &Database, args: &Value) -> Result<Value, AppError> {
    let query = args.get("query").and_then(Value::as_str).unwrap_or("").trim();
    let article_ref = args.get("article_ref").and_then(Value::as_str).filter(|s| !s.trim().is_empty());
    let level = args.get("court_level").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty())
        .map(|l| if l.eq_ignore_ascii_case("vs_rf") { "supreme" } else { l });
    let limit = args.get("limit").and_then(Value::as_i64).unwrap_or(10).clamp(1, 50);
    let q_stem = if query.is_empty() { None } else { Some(stem_russian(query)).filter(|s| !s.is_empty()) };
    let art_pat = article_ref.map(normalize_article_ref_pat);

    db.with_conn(|conn| {
        let mut items = Vec::new();
        if let Some(ref stem) = q_stem {
            let fts_sql = "SELECT c.id, c.case_number, c.court_name, c.court_level, c.decision_date, c.category,
                                  c.title, c.summary, c.legal_position, c.cited_articles_json
                           FROM court_cases c JOIN court_cases_fts f ON f.rowid = c.rowid
                           WHERE court_cases_fts MATCH ?1 AND (?2 IS NULL OR c.court_level = ?2)
                             AND (?3 IS NULL OR c.cited_articles_json LIKE ?3) ORDER BY bm25(court_cases_fts) LIMIT ?4";
            let mut stmt = conn.prepare(fts_sql)?;
            for row in stmt.query_map(params![stem, level, art_pat, limit], map_practice_row)? { items.push(row?); }
            if items.is_empty() && stem.contains(' ') {
                let or_query = stem.split_whitespace().collect::<Vec<_>>().join(" OR ");
                for row in stmt.query_map(params![or_query, level, art_pat, limit], map_practice_row)? { items.push(row?); }
            }
        }
        if items.is_empty() {
            let mut stmt = conn.prepare(
                "SELECT id, case_number, court_name, court_level, decision_date, category,
                        title, summary, legal_position, cited_articles_json FROM court_cases
                 WHERE (?1 IS NULL OR court_level = ?1) AND (?2 IS NULL OR cited_articles_json LIKE ?2)
                 ORDER BY decision_date DESC LIMIT ?3",
            )?;
            for row in stmt.query_map(params![level, art_pat, limit], map_practice_row)? { items.push(row?); }
        }
        Ok(json!({ "items": items }))
    })
}

pub fn tool_check_citations(db: &Database, args: &Value) -> Result<Value, AppError> {
    let text = args.get("text").and_then(Value::as_str).unwrap_or("").trim();
    if text.is_empty() {
        return Err(AppError::Validation("Параметр text не может быть пустым".into()));
    }
    let checked = check_citations(db, text)?;
    Ok(json!({ "items": checked }))
}

pub fn tool_list_templates(db: &Database, args: &Value) -> Result<Value, AppError> {
    let category = args.get("category").and_then(Value::as_str).filter(|s| !s.trim().is_empty());
    db.with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT id, name, category, is_builtin, variables_json FROM templates WHERE (?1 IS NULL OR category = ?1) ORDER BY is_builtin DESC, name ASC")?;
        let rows = stmt.query_map(params![category], |r| {
            let vars: Value = serde_json::from_str(&r.get::<_, String>(4)?).unwrap_or_else(|_| json!([]));
            Ok(json!({ "id": r.get::<_, String>(0)?, "name": r.get::<_, String>(1)?, "category": r.get::<_, String>(2)?, "is_builtin": r.get::<_, i64>(3)? != 0, "variables": vars }))
        })?;
        Ok(json!({ "items": rows.collect::<Result<Vec<_>, _>>()? }))
    })
}
