use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

use crate::core::stemmer::stem_russian;
use crate::db::Database;

fn temp_db_path(name: &str) -> PathBuf {
    let mut path = std::env::temp_dir();
    let unique = uuid::Uuid::new_v4();
    path.push(format!("legal_test_{name}_{unique}.db"));
    path
}

#[test]
fn test_stem_russian_declensions() {
    assert_eq!(stem_russian("неустойки"), stem_russian("неустойку"));
    assert_eq!(stem_russian("неустойка"), stem_russian("неустойку"));
    assert_eq!(stem_russian("Договора"), stem_russian("договором"));

    let phrase = stem_russian("взыскание задолженности");
    let tokens: Vec<&str> = phrase.split_whitespace().collect();
    assert_eq!(tokens.len(), 2);
    assert_eq!(tokens[0], stem_russian("взыскания"));
    assert_eq!(tokens[1], stem_russian("задолженность"));
}

#[test]
fn test_open_creates_all_tables_and_wal() {
    let path = temp_db_path("wal_schema");
    let db = Database::open(&path).expect("failed to open temp database");

    let journal_mode: String = db
        .with_conn(|conn| {
            conn.query_row("PRAGMA journal_mode", [], |row| row.get(0))
                .map_err(Into::into)
        })
        .expect("failed to query journal_mode");
    assert_eq!(journal_mode.to_lowercase(), "wal");

    let existing_tables: HashSet<String> = db
        .with_conn(|conn| {
            let mut stmt =
                conn.prepare("SELECT name FROM sqlite_master WHERE type = 'table'")?;
            let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
            let mut set = HashSet::new();
            for row in rows {
                set.insert(row?);
            }
            Ok(set)
        })
        .expect("failed to list tables");

    let expected_tables = [
        "codes",
        "articles",
        "articles_fts",
        "pravo_publications",
        "pravo_publications_fts",
        "court_cases",
        "court_cases_fts",
        "clients",
        "client_files",
        "client_files_fts",
        "templates",
        "documents",
        "documents_fts",
        "document_versions",
        "chat_threads",
        "chat_messages",
        "key_rates",
        "settings",
    ];

    for table in expected_tables {
        assert!(
            existing_tables.contains(table),
            "missing expected table: {table}"
        );
    }

    // Re-running migrations must be idempotent.
    db.run_migrations().expect("migrations must be idempotent");
    drop(db);

    let reopened = Database::open(&path).expect("reopening db must be idempotent");
    drop(reopened);

    let _ = fs::remove_file(&path);
    let _ = fs::remove_file(path.with_extension("db-wal"));
    let _ = fs::remove_file(path.with_extension("db-shm"));
}

#[test]
fn test_fts5_russian_morphological_match() {
    let db = Database::open_in_memory().expect("failed to open in-memory db");

    let body = "Кредитор вправе требовать взыскание неустойки за просрочку исполнения обязательства.";
    let stemmed = stem_russian(body);

    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO codes (id, short_code, title, full_title, category, edition_date, source, is_bundled)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            rusqlite::params![
                "GK_RF",
                "ГК РФ",
                "Гражданский кодекс РФ",
                "Гражданский кодекс Российской Федерации",
                "civil",
                "2025-01-01",
                "seed",
                1
            ],
        )?;
        conn.execute(
            "INSERT INTO articles (id, code_id, section_title, chapter_title, article_num, title, status, body_text, clauses_json, stemmed_text)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            rusqlite::params![
                "GK_RF:330",
                "GK_RF",
                "Раздел III",
                "Глава 23",
                "330",
                "Понятие неустойки",
                "active",
                body,
                "[]",
                stemmed
            ],
        )?;
        Ok(())
    })
    .expect("failed to insert code and article");

    let query = stem_russian("неустойка");
    let matched_ids: Vec<String> = db
        .with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT article_id FROM articles_fts WHERE articles_fts MATCH ?1",
            )?;
            let rows = stmt.query_map([query], |row| row.get::<_, String>(0))?;
            let mut ids = Vec::new();
            for row in rows {
                ids.push(row?);
            }
            Ok(ids)
        })
        .expect("failed to query articles_fts");

    assert_eq!(matched_ids, vec!["GK_RF:330".to_string()]);
}
