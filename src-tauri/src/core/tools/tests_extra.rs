use std::collections::HashMap;
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use crate::commands::templates::substitute_template_value;
use crate::core::ai::sse_parser::SseAccumulator;
use crate::core::ai::{
    list_chat_threads, run_local_agent, stream_openai_with_emitter, AiConfig, ChatContext,
    StreamEventPayload,
};
use crate::core::tools::{blocks_to_tiptap, execute_tool};
use crate::core::AppError;
use crate::db::seed::seed_if_empty;
use crate::db::Database;

fn seeded_db() -> Database {
    let db = Database::open_in_memory().expect("in-memory db");
    seed_if_empty(&db).expect("seed db");
    db
}

#[test]
fn test_sse_multibyte_cyrillic_chunk_split() {
    let sse_line = "data: {\"choices\":[{\"delta\":{\"content\":\"Проценты по ст. 395 ГК РФ\"}}]}\n";
    let raw = sse_line.as_bytes();
    // Split right in the middle of the 2-byte UTF-8 Cyrillic character 'П' (0xD0, 0x9F)
    let split_idx = raw.iter().position(|&b| b == 0xD0).expect("cyrillic byte") + 1;
    assert_eq!(raw[split_idx], 0x9F, "must split mid-character");

    let mut acc = SseAccumulator::default();
    let mut deltas = Vec::new();
    acc.push_bytes(&raw[..split_idx], "t1", &mut |ev| {
        if let StreamEventPayload::Delta { delta, .. } = ev { deltas.push(delta); }
    });
    acc.push_bytes(&raw[split_idx..], "t1", &mut |ev| {
        if let StreamEventPayload::Delta { delta, .. } = ev { deltas.push(delta); }
    });
    acc.finish("t1", &mut |_| {});

    let (text, _) = acc.into_parts();
    assert_eq!(text, "Проценты по ст. 395 ГК РФ");
    assert!(!text.contains('\u{FFFD}'));
    assert_eq!(deltas, vec!["Проценты по ст. 395 ГК РФ"]);
}

#[test]
fn test_template_quotes_and_tiptap_empty_guards() {
    let mut doc = json!({
        "type": "doc",
        "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Истец: {{client.name}}" }] }]
    });
    let mut vars = HashMap::new();
    vars.insert("client.name".into(), "ООО \"Альфа\"".into());
    substitute_template_value(&mut doc, &vars);

    let serialized = serde_json::to_string(&doc).expect("valid json");
    let reparsed: Value = serde_json::from_str(&serialized).expect("reparses cleanly");
    assert_eq!(reparsed["content"][0]["content"][0]["text"], "Истец: ООО \"Альфа\"");

    // Empty text block must omit `content` (no illegal {"type":"text","text":""})
    let empty_para = blocks_to_tiptap(&json!([{ "type": "paragraph", "text": "" }]));
    assert!(empty_para["content"][0].get("content").is_none());

    // Empty array must produce at least one valid paragraph
    let empty_doc = blocks_to_tiptap(&json!([]));
    assert_eq!(empty_doc["content"].as_array().expect("arr").len(), 1);

    // update_document must reject missing content_blocks
    let db = seeded_db();
    let created = execute_tool(&db, "create_document", json!({ "title": "Тест", "doc_type": "other", "content_blocks": ["Текст"] })).expect("create");
    let err = execute_tool(&db, "update_document", json!({ "doc_id": created["id"] })).expect_err("must reject missing content_blocks");
    assert!(matches!(err, AppError::Validation(_)));
}

#[test]
fn test_practice_search_and_code_alias_normalization() {
    let db = seeded_db();

    // 1. "Подобрать практику" (generic conversational prompt)
    let generic = run_local_agent(&db, None, "Подобрать практику", &ChatContext::default()).expect("generic practice");
    assert!(generic.content.contains("Постановление Пленума ВС РФ"), "content: {}", generic.content);

    // 2. "Подбери практику по ст. 395 ГК РФ"
    let specific = run_local_agent(&db, None, "Подбери практику по ст. 395 ГК РФ", &ChatContext::default()).expect("specific practice");
    assert!(specific.content.contains("Пленума ВС РФ № 7"), "content: {}", specific.content);

    // 3. Direct tool with alias "vs_rf" + "395 ГК РФ"
    let direct = execute_tool(&db, "search_practice", json!({ "query": "", "article_ref": "395 ГК РФ", "court_level": "vs_rf" })).expect("direct practice");
    assert!(direct["items"].as_array().expect("items").iter().any(|c| c["case_number"].as_str().unwrap_or("").contains("№ 7")));

    // 4. search_laws alias normalization ("ГК РФ" -> "GK_RF")
    let laws = execute_tool(&db, "search_laws", json!({ "query": "проценты", "code_id": "ГК РФ" })).expect("search_laws alias");
    let items = laws["items"].as_array().expect("items");
    assert!(!items.is_empty() && items.iter().all(|a| a["code_id"] == "GK_RF"));
}

#[tokio::test]
async fn test_openai_first_turn_error_creates_no_orphan_thread() {
    let db = seeded_db();
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 2048];
            let _ = sock.read(&mut buf).await;
            let _ = sock.write_all(b"HTTP/1.1 401 Unauthorized\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}").await;
        }
    });

    let cfg = AiConfig { mode: "openai".into(), base_url: format!("http://{addr}/v1"), api_key: "".into(), model: "gpt-4o-mini".into() };
    let err = stream_openai_with_emitter(&db, &cfg, None, "Тест", &ChatContext::default(), |_| {}).await.expect_err("must fail 401");
    assert!(matches!(err, AppError::Network(_)));
    assert!(list_chat_threads(&db, None).expect("threads").is_empty(), "must not leave orphan empty thread");
}

#[test]
fn test_deep_research_and_document_qa() {
    let db = seeded_db();
    let deep_ctx = ChatContext { deep_research: true, ..ChatContext::default() };
    let deep = run_local_agent(&db, None, "Неустойка по ст. 330 и 395 ГК РФ", &deep_ctx).expect("deep");
    assert!(deep.content.contains("Глубокое правовое исследование"));
    assert!(deep.tool_calls.iter().any(|t| t.name == "search_laws"));
    assert!(deep.tool_calls.iter().any(|t| t.name == "search_practice"));

    let doc_ctx = ChatContext {
        document_text: Some("ДОГОВОР ПОСТАВКИ. Покупатель {{client.name}}. Применяется ст. 395 ГК РФ.".into()),
        selected_text: Some("ст. 395 ГК РФ".into()),
        ..ChatContext::default()
    };
    let qa = run_local_agent(&db, None, "Проверь риски в документе", &doc_ctx).expect("doc qa");
    assert!(qa.content.contains("{{...}}") && qa.content.contains("395"));
    assert!(qa.tool_calls.iter().any(|t| t.name == "check_citations"));

    let edit_turn = run_local_agent(&db, None, "Добавь раздел форс-мажор", &doc_ctx).expect("doc edit");
    let edit = edit_turn.doc_edit.expect("expected direct doc_edit");
    assert_eq!(edit.mode, "append");
    assert!(edit.content.contains("401 ГК РФ"));

    let rep_turn = run_local_agent(&db, None, "Замени «ДОГОВОР ПОСТАВКИ» на «ДОГОВОР ПОДРЯДА»", &doc_ctx).expect("doc replace");
    let rep = rep_turn.doc_edit.expect("expected replace_text edit");
    assert_eq!(rep.mode, "replace_text");
    assert_eq!(rep.target.as_deref(), Some("ДОГОВОР ПОСТАВКИ"));
    assert_eq!(rep.content, "ДОГОВОР ПОДРЯДА");
}

#[test]
fn test_gemini_schema_items_and_thought_signature_preservation() {
    let schemas = crate::core::tools::tool_schemas_with_web(true);
    assert!(schemas.iter().any(|s| s["function"]["name"] == "web_search"));
    for s in &schemas {
        if let Some(props) = s["function"]["parameters"]["properties"].as_object() {
            for (k, v) in props {
                if v.get("type").and_then(Value::as_str) == Some("array") {
                    assert!(v.get("items").is_some(), "array prop '{k}' missing items for Gemini");
                }
            }
        }
    }

    let sse = concat!(
        "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"Думаю о ст. 395\"}}]}\n",
        "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"call_1\",\"extra_content\":{\"google\":{\"thought_signature\":\"sig_abc123\"}},\"function\":{\"name\":\"create_document\",\"arguments\":\"{\\\"title\\\":\\\"Иск\\\"}\"}}]}}]}\n"
    );
    let mut acc = SseAccumulator::default();
    let mut saw_reasoning = false;
    acc.push_bytes(sse.as_bytes(), "t-gem", &mut |ev| {
        if let StreamEventPayload::Reasoning { delta, .. } = ev {
            if delta.contains("395") { saw_reasoning = true; }
        }
    });
    acc.finish("t-gem", &mut |_| {});
    let (_, calls) = acc.into_parts();
    assert!(saw_reasoning);
    assert_eq!(calls.len(), 1);
    assert_eq!(
        calls[0].extra_content.as_ref().and_then(|e| e["google"]["thought_signature"].as_str()),
        Some("sig_abc123"),
    );
}
