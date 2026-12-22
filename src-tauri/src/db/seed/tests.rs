use crate::core::stem_russian;
use crate::db::seed::{seed_if_empty, ArticleClause};
use crate::db::Database;

const EXPECTED_SHORT_CODES: [&str; 12] = [
    "GK_RF", "APK_RF", "GPK_RF", "KAS_RF", "TK_RF", "NK_RF",
    "UK_RF", "KOAP_RF", "SK_RF", "ZHK_RF", "ZOZPP", "CONSTITUTION",
];

#[test]
fn test_seed_populates_all_12_rf_codes() {
    let db = Database::open_in_memory().expect("in-memory db");
    seed_if_empty(&db).expect("seed_if_empty");

    db.with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT short_code FROM codes")?;
        let found: Vec<String> = stmt
            .query_map([], |row| row.get(0))?
            .collect::<Result<Vec<_>, _>>()?;

        for expected in EXPECTED_SHORT_CODES {
            assert!(found.iter().any(|c| c == expected), "missing code {expected}");
        }

        let clauses_raw: String = conn.query_row(
            "SELECT a.clauses_json FROM articles a JOIN codes c ON c.id = a.code_id
             WHERE c.short_code = 'GK_RF' AND a.article_num = '395'",
            [],
            |row| row.get(0),
        )?;
        let clauses: Vec<ArticleClause> =
            serde_json::from_str(&clauses_raw).expect("valid clauses_json");
        let nums: Vec<&str> = clauses.iter().map(|c| c.num.as_str()).collect();
        assert_eq!(nums, vec!["1", "2", "3", "4", "5", "6"]);

        let repealed_count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM articles WHERE status = 'repealed'",
            [],
            |row| row.get(0),
        )?;
        assert!(repealed_count >= 1, "expected at least one repealed article");

        let query = stem_russian("неисполнением денежного обязательства");
        let fts_hits: i64 = conn.query_row(
            "SELECT COUNT(*) FROM articles_fts WHERE articles_fts MATCH ?1",
            [query],
            |row| row.get(0),
        )?;
        assert!(fts_hits >= 1, "expected FTS5 match on stemmed RF article");
        Ok(())
    })
    .expect("verification queries");
}

#[test]
fn test_seed_populates_practice_templates_rates_demo_clients() {
    let db = Database::open_in_memory().expect("in-memory db");
    seed_if_empty(&db).expect("seed_if_empty");

    db.with_conn(|conn| {
        let cases_count: i64 =
            conn.query_row("SELECT COUNT(*) FROM court_cases", [], |row| row.get(0))?;
        assert!(cases_count >= 8, "expected >= 8 court cases, got {cases_count}");

        let cited_395: i64 = conn.query_row(
            "SELECT COUNT(*) FROM court_cases WHERE cited_articles_json LIKE '%GK_RF:395%'",
            [],
            |row| row.get(0),
        )?;
        assert!(cited_395 >= 1, "expected court case citing GK_RF:395");

        let builtin_templates: i64 = conn.query_row(
            "SELECT COUNT(*) FROM templates WHERE is_builtin = 1",
            [],
            |row| row.get(0),
        )?;
        assert!(builtin_templates >= 4, "expected >= 4 builtin templates");

        for (cat, min_count) in [("contract", 2_i64), ("claim", 1_i64), ("pretension", 1_i64)] {
            let cnt: i64 = conn.query_row(
                "SELECT COUNT(*) FROM templates WHERE is_builtin = 1 AND category = ?1",
                [cat],
                |row| row.get(0),
            )?;
            assert!(cnt >= min_count, "expected >= {min_count} '{cat}' templates, got {cnt}");
        }

        let has_client_var: i64 = conn.query_row(
            "SELECT COUNT(*) FROM templates WHERE content_json LIKE '%{{client.name}}%'",
            [],
            |row| row.get(0),
        )?;
        let has_duty_var: i64 = conn.query_row(
            "SELECT COUNT(*) FROM templates WHERE content_json LIKE '%{{state_duty}}%'",
            [],
            |row| row.get(0),
        )?;
        assert!(has_client_var >= 4 && has_duty_var >= 1);

        let rates_count: i64 =
            conn.query_row("SELECT COUNT(*) FROM key_rates", [], |row| row.get(0))?;
        assert!(rates_count >= 10, "expected >= 10 CB RF key rates");

        let peak_rate: f64 = conn.query_row(
            "SELECT rate_percent FROM key_rates WHERE effective_from = '2024-10-28'",
            [],
            |row| row.get(0),
        )?;
        assert!((peak_rate - 21.0).abs() < f64::EPSILON);

        let clients_count: i64 =
            conn.query_row("SELECT COUNT(*) FROM clients", [], |row| row.get(0))?;
        assert_eq!(clients_count, 2);
        Ok(())
    })
    .expect("verification queries");
}

#[test]
fn test_seed_is_idempotent() {
    let db = Database::open_in_memory().expect("in-memory db");
    seed_if_empty(&db).expect("first seed");
    seed_if_empty(&db).expect("second seed");

    let count = |table: &str| -> i64 {
        db.with_conn(|conn| {
            let sql = format!("SELECT COUNT(*) FROM {table}");
            Ok(conn.query_row(&sql, [], |row| row.get(0))?)
        })
        .expect("count")
    };

    assert_eq!(count("codes"), 12);
    assert_eq!(count("articles"), count("articles_fts"));
    assert_eq!(count("court_cases"), count("court_cases_fts"));
    assert_eq!(count("clients"), 2);
}

#[test]
fn test_full_rf_corpus_loads_all_12_codes() {
    let db = Database::open_in_memory().expect("db");
    seed_if_empty(&db).expect("seed");
    let loaded = crate::db::seed::full_corpus::ensure_full_rf_corpus(&db).expect("full corpus");
    assert!(loaded >= 6000, "expected >= 6000 articles, got {loaded}");
    let gk_count: i64 = db
        .with_conn(|c| Ok(c.query_row("SELECT COUNT(*) FROM articles WHERE code_id = 'GK_RF'", [], |r| r.get(0))?))
        .expect("gk count");
    assert!(gk_count >= 1500, "expected full GK RF >= 1500 articles, got {gk_count}");
}

#[test]
fn test_full_rf_practice_loads_plenums_and_ksrf() {
    let db = Database::open_in_memory().expect("db");
    seed_if_empty(&db).expect("seed");
    let loaded = crate::db::seed::full_practice::ensure_full_rf_practice(&db).expect("full practice");
    assert!(loaded >= 1500, "expected >= 1500 court practice acts, got {loaded}");
    let total: i64 = db
        .with_conn(|c| Ok(c.query_row("SELECT COUNT(*) FROM court_cases", [], |r| r.get(0))?))
        .expect("count");
    assert!(total >= 1500, "expected total court_cases >= 1500, got {total}");
}
