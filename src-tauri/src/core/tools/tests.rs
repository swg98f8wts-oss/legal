use std::io::Write;
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use crate::core::ai::{
    load_thread_messages, run_local_agent, stream_openai_with_emitter, AiConfig, ChatContext,
};
use crate::core::file_import::save_client_file;
use crate::core::tools::{execute_tool, restore_document_version, tool_schemas};
use crate::core::AppError;
use crate::db::seed::seed_if_empty;
use crate::db::Database;

fn seeded_db() -> Database {
    let db = Database::open_in_memory().expect("in-memory db");
    seed_if_empty(&db).expect("seed db");
    db
}

#[test]
fn test_tool_bus_create_update_and_version_rollback() {
    let db = seeded_db();
    assert!(tool_schemas().len() >= 10, "expected at least 10 tool schemas");

    let created = execute_tool(
        &db,
        "create_document",
        json!({
            "title": "Претензия по договору № 42/2025", "doc_type": "pretension", "client_id": "client-demo-alfa",
            "content_blocks": [
                { "type": "heading", "level": 1, "text": "ДОСУДЕБНАЯ ПРЕТЕНЗИЯ" },
                { "type": "paragraph", "text": "Первоначальная редакция текста претензии." }
            ],
            "claim_amount": 1450000.0, "court_type": "arbitrazh"
        }),
    ).expect("create_document must succeed");
    let doc_id = created["id"].as_str().expect("doc id").to_string();
    let original_json = execute_tool(&db, "read_document", json!({ "doc_id": doc_id }))
        .expect("read original")["content_json"].as_str().expect("orig json").to_string();

    let updated = execute_tool(
        &db,
        "update_document",
        json!({
            "doc_id": doc_id,
            "content_blocks": [
                { "type": "heading", "level": 1, "text": "ОБНОВЛЁННАЯ ПРЕТЕНЗИЯ" },
                { "type": "paragraph", "text": "Изменённый ИИ текст документа." }
            ]
        }),
    ).expect("update_document must succeed");
    let version_id = updated["version_id"].as_str().expect("version_id").to_string();

    let (ver_source, ver_json): (String, String) = db.with_conn(|c| {
        Ok(c.query_row(
            "SELECT source, content_json FROM document_versions WHERE id = ?1 AND document_id = ?2",
            [&version_id, &doc_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?)
    }).expect("version row must exist");
    assert_eq!(ver_source, "ai_before_edit");
    assert_eq!(ver_json, original_json);

    let after_edit = execute_tool(&db, "read_document", json!({ "doc_id": doc_id })).expect("after edit");
    assert_ne!(after_edit["content_json"].as_str().unwrap_or(""), original_json);

    restore_document_version(&db, &doc_id, &version_id).expect("restore must succeed");
    let restored = execute_tool(&db, "read_document", json!({ "doc_id": doc_id })).expect("restored");
    assert_eq!(restored["content_json"].as_str().expect("restored json"), original_json);
}

#[test]
fn test_local_agent_claim_draft_and_contract_review() {
    let db = seeded_db();
    let turn = run_local_agent(
        &db, None, "Подготовь претензию для ООО «Альфа» со ссылкой на ст. 395 ГК РФ", &ChatContext::default(),
    ).expect("local agent pretension draft");

    let names: Vec<&str> = turn.tool_calls.iter().map(|t| t.name.as_str()).collect();
    assert!(names.contains(&"get_client"), "missing get_client in {names:?}");
    assert!(names.contains(&"get_article"), "missing get_article in {names:?}");
    assert!(names.contains(&"create_document"), "missing create_document in {names:?}");

    let doc_id = turn.linked_doc_id.as_deref().expect("linked_doc_id must be present");
    let doc = execute_tool(&db, "read_document", json!({ "doc_id": doc_id })).expect("doc must open");
    let plain = doc["plain_text"].as_str().unwrap_or("");
    assert!(plain.contains("Альфа") && plain.contains("395"), "plain: {plain}");

    let tmp_dir = std::env::temp_dir().join(format!("legal_t7_{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&tmp_dir).expect("mkdir tmp");
    let src_file = tmp_dir.join("dogovor_uslug.txt");
    let mut f = std::fs::File::create(&src_file).expect("create txt");
    writeln!(
        f,
        "ДОГОВОР ВОЗМЕЗДНОГО ОКАЗАНИЯ УСЛУГ\n\
         п. 3.2. Заказчик вправе в одностороннем порядке отказаться от договора без возмещения расходов.\n\
         п. 5.1. Неустойка составляет 5% в день от общей цены договора.\n\
         п. 7.1. Споры передаются в суд без досудебного порядка."
    ).expect("write contract");

    let saved = save_client_file(&db, &tmp_dir.join("store"), Some("client-demo-alfa"), &src_file).expect("save file");
    let ctx = ChatContext { client_id: Some("client-demo-alfa".into()), attached_file_ids: vec![saved.id], active_doc_id: None, ..ChatContext::default() };
    let review = run_local_agent(&db, Some(&turn.thread_id), "Проверить договор", &ctx).expect("review");
    assert!(review.content.contains("п. 3.2") && review.content.contains("333") && review.content.contains("АПК РФ"));
    let _ = std::fs::remove_dir_all(&tmp_dir);
}

async fn spawn_status_server(status_line: &'static str, body: &'static str) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("local addr");
    tokio::spawn(async move {
        for _ in 0..4 {
            let Ok((mut sock, _)) = listener.accept().await else { break; };
            let mut buf = [0u8; 2048];
            let _ = sock.read(&mut buf).await;
            let resp = format!("HTTP/1.1 {status_line}\r\nRetry-After: 1\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });
    format!("http://{addr}/v1")
}

#[tokio::test]
async fn test_openai_error_handling_preserves_thread() {
    let db = seeded_db();
    let initial = run_local_agent(&db, None, "Найди ст. 395 ГК РФ", &ChatContext::default()).expect("seed thread");
    let before_msgs = load_thread_messages(&db, &initial.thread_id).expect("load before");
    assert_eq!(before_msgs.len(), 2);

    for (status_line, expect_code) in [("401 Unauthorized", "401"), ("429 Too Many Requests", "429")] {
        let cfg = AiConfig {
            mode: "openai".into(), base_url: spawn_status_server(status_line, r#"{"error":{"message":"fail"}}"#).await,
            api_key: "sk-invalid".into(), model: "gpt-4o-mini".into(), ..AiConfig::default()
        };
        let mut events: Vec<Value> = Vec::new();
        let err = stream_openai_with_emitter(&db, &cfg, Some(&initial.thread_id), "Проверь срок давности", &ChatContext::default(), |ev| {
            events.push(serde_json::to_value(ev).unwrap_or(Value::Null));
        }).await.expect_err("must fail with AppError::Network");

        match err {
            AppError::Network(msg) => assert!(msg.contains(expect_code), "msg: {msg}"),
            other => panic!("expected AppError::Network, got {other:?}"),
        }
        let after_msgs = load_thread_messages(&db, &initial.thread_id).expect("load after");
        assert!(after_msgs.len() >= before_msgs.len());
        assert_eq!(after_msgs[0].content, before_msgs[0].content);
        assert_eq!(after_msgs[1].content, before_msgs[1].content);
    }
}
