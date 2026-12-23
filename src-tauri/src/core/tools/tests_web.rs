use base64::Engine;
use serde_json::json;

use crate::core::ai::config::{WebSearchConfig, WebSearchProvider};
use crate::core::ai::ChatContext;
use crate::core::tools::executor::execute_tool_with_policy;
use crate::core::tools::policy::ToolPolicy;
use crate::core::tools::schemas::tool_specs_for_policy;
use crate::core::tools::web_fetch::{extract_clean_html_text, run_fetch_webpage, validate_public_url};
use crate::core::tools::web_search::parse_ddg_response;
use crate::core::tools::web_search_apis::{
    parse_brave_results, parse_serper_results, parse_tavily_results, parse_yandex_results,
};
use crate::core::vault::chunker::DraftChunk;
use crate::core::vault::storage::{insert_chunks_tx, upsert_vault};
use crate::core::vault::types::UpsertVaultPayload;
use crate::core::AppError;
use crate::db::seed::seed_if_empty;
use crate::db::Database;

fn seeded_db() -> Database {
    let db = Database::open_in_memory().expect("db");
    seed_if_empty(&db).expect("seed");
    db
}

#[test]
fn test_ddg_http_202_and_anomaly_html_rejected_not_empty_ok() {
    let err_202 = parse_ddg_response(202, "<html><body>Checking browser</body></html>", 5);
    assert!(err_202.is_err(), "HTTP 202 bot challenge must NOT return Ok([])");

    let err_bot = parse_ddg_response(200, r#"<html><div class="anomaly-modal">Unfortunately, bots use DuckDuckGo too</div></html>"#, 5);
    assert!(err_bot.is_err(), "anti-bot HTML must NOT return Ok([])");

    let ok_html = r#"<a class="result__a" href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fpravo.gov.ru%2Fdoc1">Закон РФ</a><a class="result__snippet">Текст сниппета</a>"#;
    let items = parse_ddg_response(200, ok_html, 5).expect("valid html parses");
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].url, "https://pravo.gov.ru/doc1");
    assert_eq!(items[0].title, "Закон РФ");
}

#[test]
fn test_external_search_api_parsers_tavily_serper_brave_yandex() {
    let tav = parse_tavily_results(&json!({
        "results": [{ "title": "Тарифы нотариуса", "url": "https://notariat.ru/1", "content": "Актуальные тарифы 2026" }]
    }), 5);
    assert_eq!(tav.len(), 1);
    assert_eq!(tav[0].url, "https://notariat.ru/1");

    let serp = parse_serper_results(&json!({
        "organic": [{ "title": "ГК РФ", "link": "https://pravo.gov.ru/gk", "snippet": "Ст. 395" }]
    }), 5);
    assert_eq!(serp.len(), 1);
    assert_eq!(serp[0].url, "https://pravo.gov.ru/gk");

    let brave = parse_brave_results(&json!({
        "web": { "results": [{ "title": "ВС РФ", "url": "https://vsrf.ru/1", "description": "Пленум" }] }
    }), 5);
    assert_eq!(brave.len(), 1);
    assert_eq!(brave[0].snippet, "Пленум");

    let xml = r#"<yandexsearch><response><results><grouping><group><doc><url>https://cbr.ru/hd_base/KeyRate/</url><title>Ключевая ставка ЦБ РФ</title><passages><passage>Ставка 16%</passage></passages></doc></group></grouping></results></response></yandexsearch>"#;
    let b64 = base64::engine::general_purpose::STANDARD.encode(xml.as_bytes());
    let ya = parse_yandex_results(&json!({ "rawData": b64 }), 5);
    assert_eq!(ya.len(), 1);
    assert_eq!(ya[0].url, "https://cbr.ru/hd_base/KeyRate/");
    assert!(ya[0].title.contains("Ключевая ставка"));
}

#[tokio::test]
async fn test_fetch_webpage_ssrf_blocks_private_and_cleans_html() {
    for blocked in [
        "http://127.0.0.1/secret",
        "http://localhost:8080/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/internal",
        "http://192.168.1.1/router",
        "file:///etc/passwd",
    ] {
        assert!(validate_public_url(blocked).is_err(), "must block SSRF URL: {blocked}");
        assert!(run_fetch_webpage(blocked, 4000).await.is_err());
    }

    let html = r#"<html><head><title>Закон &laquo;О защите&raquo;</title><style>body{color:red}</style></head>
        <body><nav>Меню сайта</nav><main><p>Пункт 1&#39; статьи 15 ГК РФ.</p></main><script>alert(1)</script><footer>Копирайт</footer></body></html>"#;
    let (title, clean) = extract_clean_html_text(html);
    assert_eq!(title, "Закон «О защите»");
    assert!(clean.contains("Пункт 1' статьи 15 ГК РФ."));
    assert!(!clean.contains("alert(1)") && !clean.contains("color:red") && !clean.contains("Меню сайта"));
}

#[tokio::test]
async fn test_tool_policy_filters_schemas_and_blocks_disabled_calls() {
    let db = seeded_db();
    let web_cfg = WebSearchConfig { mode: WebSearchProvider::Builtin, ..WebSearchConfig::default() };

    let no_codes_ctx = ChatContext { use_codes: false, use_practice: true, use_files: true, use_web: false, ..ChatContext::default() };
    let no_codes_policy = ToolPolicy::from_context(&no_codes_ctx);
    let specs = tool_specs_for_policy(&no_codes_policy);
    assert!(!specs.iter().any(|s| s.name == "search_laws" || s.name == "get_article" || s.name == "check_citations"));
    assert!(specs.iter().any(|s| s.name == "search_practice"));
    assert!(!specs.iter().any(|s| s.name == "web_search" || s.name == "fetch_webpage" || s.name == "search_pravo_live"));

    let blocked = execute_tool_with_policy(&db, &no_codes_policy, &no_codes_ctx, &web_cfg, "search_laws", json!({"query":"395"})).await;
    assert!(matches!(blocked, Err(AppError::Validation(msg)) if msg.contains("Кодексы")));

    let no_prac_ctx = ChatContext { use_codes: true, use_practice: false, use_files: false, use_web: true, ..ChatContext::default() };
    let no_prac_policy = ToolPolicy::from_context(&no_prac_ctx);
    let specs2 = tool_specs_for_policy(&no_prac_policy);
    assert!(!specs2.iter().any(|s| s.name == "search_practice"));
    assert!(!specs2.iter().any(|s| s.name == "search_client_files" || s.name == "search_vaults" || s.name == "list_clients"));
    assert!(specs2.iter().any(|s| s.name == "web_search"));
    assert!(specs2.iter().any(|s| s.name == "fetch_webpage"));
    assert!(specs2.iter().any(|s| s.name == "search_pravo_live"));
    let blocked_p = execute_tool_with_policy(&db, &no_prac_policy, &no_prac_ctx, &web_cfg, "search_practice", json!({"query":"395"})).await;
    assert!(matches!(blocked_p, Err(AppError::Validation(msg)) if msg.contains("практик")));
}

#[tokio::test]
async fn test_search_vaults_enforces_client_isolation_and_emits_vault_tokens() {
    let db = seeded_db();
    let clients = crate::core::tools::execute_tool(&db, "list_clients", json!({})).expect("clients");
    let c1 = clients["items"][0]["id"].as_str().expect("c1").to_string();
    let c2 = clients["items"][1]["id"].as_str().expect("c2").to_string();

    let va = upsert_vault(&db, UpsertVaultPayload { id: None, name: "Архив Альфа".into(), code: "A".into(), description: "".into(), client_id: Some(c1.clone()) }).expect("va");
    let vb = upsert_vault(&db, UpsertVaultPayload { id: None, name: "Архив Бета".into(), code: "B".into(), description: "".into(), client_id: Some(c2.clone()) }).expect("vb");

    let now = chrono::Utc::now().to_rfc3339();
    db.with_conn_mut(|conn| {
        let tx = conn.transaction()?;
        tx.execute("INSERT INTO vault_files (id, vault_id, filename, ext, created_at, updated_at) VALUES ('fa', ?1, 'dogovor_alpha.pdf', 'pdf', ?2, ?2)", rusqlite::params![va.id, now])?;
        tx.execute("INSERT INTO vault_files (id, vault_id, filename, ext, created_at, updated_at) VALUES ('fb', ?1, 'secret_beta.pdf', 'pdf', ?2, ?2)", rusqlite::params![vb.id, now])?;
        insert_chunks_tx(&tx, &va.id, "fa", &[DraftChunk { chunk_index: 0, page_number: Some(2), location_label: "стр. 2".into(), content: "Уникальный штрафной пункт альфа".into() }])?;
        insert_chunks_tx(&tx, &vb.id, "fb", &[DraftChunk { chunk_index: 0, page_number: Some(4), location_label: "стр. 4".into(), content: "Уникальный штрафной пункт бета".into() }])?;
        tx.commit()?;
        Ok(())
    }).expect("seed vault chunks");

    let web_cfg = WebSearchConfig::default();
    let ctx_c1 = ChatContext { client_id: Some(c1), use_files: true, ..ChatContext::default() };
    let res_c1 = execute_tool_with_policy(&db, &ToolPolicy::from_context(&ctx_c1), &ctx_c1, &web_cfg, "search_vaults", json!({"query":"штрафной пункт"})).await.expect("scoped vault search");
    let items_c1 = res_c1["items"].as_array().expect("items");
    assert_eq!(items_c1.len(), 1);
    assert_eq!(items_c1[0]["filename"], "dogovor_alpha.pdf");
    assert!(items_c1[0]["cite_token"].as_str().unwrap_or("").starts_with("[[vault:fa:"));

    let ctx_all = ChatContext { client_id: None, use_files: true, ..ChatContext::default() };
    let res_all = execute_tool_with_policy(&db, &ToolPolicy::from_context(&ctx_all), &ctx_all, &web_cfg, "search_vaults", json!({"query":"штрафной пункт"})).await.expect("global vault search");
    assert_eq!(res_all["items"].as_array().expect("items").len(), 2);
}

#[tokio::test]
async fn test_check_citations_tool_returns_statuses() {
    let db = seeded_db();
    let ctx = ChatContext::default();
    let res = execute_tool_with_policy(&db, &ToolPolicy::from_context(&ctx), &ctx, &WebSearchConfig::default(), "check_citations", json!({"text": "Согласно ст. 395 ГК РФ и ст. 99999 ГК РФ"})).await.expect("check citations");
    let items = res["items"].as_array().expect("items");
    assert_eq!(items.len(), 2);
}

#[test]
fn test_fetch_webpage_blocks_ipv4_mapped_ipv6_ssrf() {
    for blocked in [
        "http://[::ffff:127.0.0.1]/secret",
        "http://[::ffff:169.254.169.254]/latest/meta-data/",
        "http://[::ffff:10.0.0.1]/admin",
        "http://[::ffff:192.168.1.1]/",
    ] {
        assert!(
            validate_public_url(blocked).is_err(),
            "must block IPv4-mapped IPv6 SSRF URL: {blocked}"
        );
    }
}
