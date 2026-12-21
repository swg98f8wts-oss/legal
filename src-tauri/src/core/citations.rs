use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};

use crate::core::citations_aliases::{citation_regex, normalize_code_alias};
use crate::core::AppError;
use crate::db::Database;

/// A parsed RF legal citation reference.
/// `start` and `end` are UTF-8 byte offsets into the source text (`&text[start..end] == raw`).
/// `char_start` and `char_end` are Unicode scalar (char) offsets for JS/ProseMirror spans.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CitationRef {
    pub raw: String,
    pub start: usize,
    pub end: usize,
    pub char_start: usize,
    pub char_end: usize,
    pub code_id: String,
    pub article_num: String,
    pub clause_num: Option<String>,
    pub subclause_num: Option<String>,
}

/// Verification status of a parsed RF legal citation against the local SQLite corpus.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CitationStatus {
    Active,
    Repealed,
    NotInCompactDb,
}

/// Citation reference enriched with local database verification status.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CheckedCitation {
    pub citation: CitationRef,
    pub status: CitationStatus,
    pub article_id: Option<String>,
    pub article_title: Option<String>,
}

fn split_article_nums(articles_raw: &str) -> Vec<String> {
    articles_raw
        .split([',', 'и', 'И'])
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect()
}

/// Parses RF legal citations from arbitrary Russian text.
pub fn parse_citations(text: &str) -> Vec<CitationRef> {
    let Some(re) = citation_regex() else {
        return Vec::new();
    };

    let mut results = Vec::new();

    for caps in re.captures_iter(text) {
        let Some(full) = caps.get(0) else {
            continue;
        };
        let start = full.start();
        let end = full.end();

        if text[..start].chars().next_back().is_some_and(char::is_alphabetic) {
            continue;
        }
        if text[end..].chars().next().is_some_and(char::is_alphabetic) {
            continue;
        }

        let Some(code_raw) = caps.name("code").map(|m| m.as_str()) else {
            continue;
        };
        let Some(code_id) = normalize_code_alias(code_raw) else {
            continue;
        };
        let Some(articles_raw) = caps.name("articles").map(|m| m.as_str()) else {
            continue;
        };

        let raw = full.as_str();
        let char_start = text[..start].chars().count();
        let char_end = char_start + raw.chars().count();
        let clause_num = caps.name("clause").map(|m| m.as_str().to_string());
        let subclause_num = caps.name("subclause").map(|m| m.as_str().to_string());

        for article_num in split_article_nums(articles_raw) {
            results.push(CitationRef {
                raw: raw.to_string(),
                start,
                end,
                char_start,
                char_end,
                code_id: code_id.to_string(),
                article_num,
                clause_num: clause_num.clone(),
                subclause_num: subclause_num.clone(),
            });
        }
    }

    results
}

/// Parses citations from `text` and verifies each against the local SQLite database.
/// Never marks an absent article as `Repealed` — only `NotInCompactDb`.
pub fn check_citations(db: &Database, text: &str) -> Result<Vec<CheckedCitation>, AppError> {
    let parsed = parse_citations(text);
    if parsed.is_empty() {
        return Ok(Vec::new());
    }

    db.with_conn(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, title, status FROM articles WHERE code_id = ?1 AND article_num = ?2 LIMIT 1",
        )?;

        let mut checked = Vec::with_capacity(parsed.len());
        for citation in parsed {
            let row: Option<(String, String, String)> = stmt
                .query_row([&citation.code_id, &citation.article_num], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?))
                })
                .optional()?;

            let (status, article_id, article_title) = match row {
                Some((id, title, status_str)) => {
                    let status = if status_str.eq_ignore_ascii_case("repealed") {
                        CitationStatus::Repealed
                    } else {
                        CitationStatus::Active
                    };
                    (status, Some(id), Some(title))
                }
                None => (CitationStatus::NotInCompactDb, None, None),
            };

            checked.push(CheckedCitation {
                citation,
                status,
                article_id,
                article_title,
            });
        }

        Ok(checked)
    })
}
