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

    let cfg = AiConfig { mode: "openai".into(), base_url: format!("http://{addr}/v1"), api_key: "".into(), model: "gpt-4o-mini".into(), ..AiConfig::default() };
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

#[test]
fn test_sse_parallel_tool_calls_without_index_do_not_collide() {
    // Gemini OpenAI SSE often omits `index` and sends each tool call in its own chunk.
    let sse = concat!(
        "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"id\":\"call_a\",\"type\":\"function\",\"extra_content\":{\"google\":{\"thought_signature\":\"sig_first\"}},\"function\":{\"name\":\"web_search\",\"arguments\":\"{\\\"query\\\":\\\"цены доверенность\\\"}\"}}]}}]}\n",
        "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"id\":\"call_b\",\"type\":\"function\",\"function\":{\"name\":\"search_laws\",\"arguments\":\"{\\\"query\\\":\\\"доверенность ГК РФ\\\"}\"}}]}}]}\n"
    );
    let mut acc = SseAccumulator::default();
    acc.push_bytes(sse.as_bytes(), "t-par", &mut |_| {});
    acc.finish("t-par", &mut |_| {});
    let (_, calls) = acc.into_parts();
    assert_eq!(calls.len(), 2, "parallel Gemini calls without index must not merge into 1");
    assert_eq!(calls[0].id, "call_a");
    assert_eq!(calls[0].name, "web_search");
    assert_eq!(calls[0].arguments, "{\"query\":\"цены доверенность\"}");
    assert_eq!(
        calls[0].extra_content.as_ref().and_then(|e| e["google"]["thought_signature"].as_str()),
        Some("sig_first"),
    );
    assert_eq!(calls[1].id, "call_b");
    assert_eq!(calls[1].name, "search_laws");
    assert_eq!(calls[1].arguments, "{\"query\":\"доверенность ГК РФ\"}");
}

#[test]
fn test_all_schemas_strictly_gemini_compliant() {
    let mut all = crate::core::tools::tool_schemas_with_web(true);
    if let Some(arr) = crate::core::vault::chat_tools::vault_tool_schemas().as_array() {
        all.extend(arr.iter().cloned());
    }
    for s in &all {
        let name = s["function"]["name"].as_str().unwrap_or("?");
        let params = &s["function"]["parameters"];
        let props = params.get("properties").and_then(Value::as_object);
        assert!(props.is_some_and(|m| !m.is_empty()), "tool '{name}' has empty properties (rejected by Gemini)");
        if let Some(req) = params.get("required").and_then(Value::as_array) {
            assert!(!req.is_empty(), "tool '{name}' has empty required: [] (omit for Gemini)");
        }
    }
}

#[test]
fn test_openai_messages_single_system_and_non_stream_fallback_parse() {
    use crate::core::ai::openai_sse::{build_initial_messages, parse_non_stream_message};
    use crate::core::ai::history::ChatMessageRecord;

    let hist = vec![
        ChatMessageRecord { id: "1".into(), thread_id: "t".into(), role: "user".into(), content: "Первый".into(), reasoning: String::new(), tool_calls: vec![], linked_doc_id: None, created_at: "".into() },
        ChatMessageRecord { id: "2".into(), thread_id: "t".into(), role: "user".into(), content: "Повтор".into(), reasoning: String::new(), tool_calls: vec![], linked_doc_id: None, created_at: "".into() },
        ChatMessageRecord { id: "3".into(), thread_id: "t".into(), role: "assistant".into(), content: "   ".into(), reasoning: String::new(), tool_calls: vec![], linked_doc_id: None, created_at: "".into() },
    ];
    let msgs = build_initial_messages("SYS", Some("CTX_DOC"), &hist, "Новый вопрос");
    let sys_count = msgs.iter().filter(|m| m["role"] == "system").count();
    assert_eq!(sys_count, 1, "Gemini requires a single merged system message");
    assert!(msgs[0]["content"].as_str().unwrap_or("").contains("CTX_DOC"));
    // No consecutive user messages or empty assistant messages
    for win in msgs.windows(2) {
        assert_ne!(win[0]["role"], win[1]["role"], "consecutive same-role messages rejected by Gemini");
    }

    let raw = serde_json::json!({
        "choices": [{
            "message": {
                "role": "assistant",
                "content": null,
                "tool_calls": [{
                    "id": "call_ns_1",
                    "type": "function",
                    "extra_content": { "google": { "thought_signature": "sig_ns" } },
                    "function": { "name": "web_search", "arguments": "{\"query\":\"доверенность\"}" }
                }]
            }
        }]
    });
    let (txt, tcs) = parse_non_stream_message(&raw, "t1", &mut |_| {});
    assert!(txt.is_empty());
    assert_eq!(tcs.len(), 1);
    assert_eq!(tcs[0].name, "web_search");
    assert_eq!(tcs[0].extra_content.as_ref().and_then(|e| e["google"]["thought_signature"].as_str()), Some("sig_ns"));
}

#[test]
fn test_gemini_native_detection_schema_conversion_and_thought_signature() {
    use crate::core::ai::gemini_native::{
        convert_openai_tools_to_gemini, extract_gemini_parts, is_google_gemini_endpoint,
    };

    assert!(is_google_gemini_endpoint("https://generativelanguage.googleapis.com/v1beta/openai/"));
    assert!(!is_google_gemini_endpoint("https://api.openai.com/v1"));

    let converted = convert_openai_tools_to_gemini(&crate::core::tools::tool_schemas_with_web(true));
    let decls = converted[0]["functionDeclarations"].as_array().expect("functionDeclarations array");
    assert!(decls.iter().any(|d| d["name"] == "web_search"));
    for d in decls {
        assert_eq!(d["parameters"]["type"].as_str(), Some("OBJECT"));
        if let Some(req) = d["parameters"].get("required").and_then(Value::as_array) {
            assert!(!req.is_empty());
        }
    }

    let model_content = serde_json::json!({
        "role": "model",
        "parts": [
            { "thought": true, "text": "Проверю тарифы через web_search" },
            { "thoughtSignature": "opaque_sig_xyz", "functionCall": { "name": "web_search", "args": { "query": "цены доверенность" } } }
        ]
    });
    let (thoughts, text, calls) = extract_gemini_parts(&model_content);
    assert!(thoughts.contains("web_search"));
    assert!(text.is_empty());
    assert_eq!(calls.len(), 1);
    assert_eq!(calls[0].name, "web_search");
    assert_eq!(model_content["parts"][1]["thoughtSignature"].as_str(), Some("opaque_sig_xyz"));
}

#[test]
fn test_http_429_preserves_provider_reason_and_parses_retry_after() {
    use crate::core::ai::openai_sse::{map_http_status_error_with_ctx, parse_retry_after_secs};

    let body = r#"{"error":{"code":429,"message":"You exceeded your current quota, limit: 0","status":"RESOURCE_EXHAUSTED"}}"#;
    let err = map_http_status_error_with_ctx(
        reqwest::StatusCode::TOO_MANY_REQUESTS,
        body,
        "https://generativelanguage.googleapis.com/v1beta/models/gemini:generateContent",
        "gemini-test",
    );
    let msg = err.to_string();
    assert!(msg.contains("HTTP 429"));
    assert!(msg.contains("generativelanguage.googleapis.com"));
    assert!(msg.contains("gemini-test"));
    assert!(msg.contains("exceeded your current quota"));

    assert_eq!(parse_retry_after_secs(Some("3"), 0), 3);
    assert_eq!(parse_retry_after_secs(Some("99"), 0), 10);
    assert_eq!(parse_retry_after_secs(None, 0), 2);
    assert_eq!(parse_retry_after_secs(None, 1), 5);
}

#[test]
fn test_sse_strips_think_tags_into_reasoning_and_keeps_clean_answer() {
    use crate::core::ai::sse_parser::split_think_tags;

    let (t1, a1) = split_think_tags("<think>Шаг 1: поиск\nШаг 2: анализ</think>\nОтвет юриста.");
    assert_eq!(t1, "Шаг 1: поиск\nШаг 2: анализ");
    assert_eq!(a1, "Ответ юриста.");

    let sse = concat!(
        "data: {\"choices\":[{\"delta\":{\"content\":\"<thi\"}}]}\n",
        "data: {\"choices\":[{\"delta\":{\"content\":\"nk>Шаг 1. Поиск практики</think>\\nИтоговый вывод по ст. 395 ГК РФ.\"}}]}\n"
    );
    let mut acc = SseAccumulator::default();
    let mut reason_buf = String::new();
    let mut delta_buf = String::new();
    acc.push_bytes(sse.as_bytes(), "t-think", &mut |ev| match ev {
        StreamEventPayload::Reasoning { delta, .. } => reason_buf.push_str(&delta),
        StreamEventPayload::Delta { delta, .. } => delta_buf.push_str(&delta),
        _ => {}
    });
    acc.finish("t-think", &mut |ev| match ev {
        StreamEventPayload::Reasoning { delta, .. } => reason_buf.push_str(&delta),
        StreamEventPayload::Delta { delta, .. } => delta_buf.push_str(&delta),
        _ => {}
    });
    let (content, _) = acc.into_parts();
    assert!(reason_buf.contains("Шаг 1. Поиск практики"), "reason_buf={reason_buf:?}");
    assert_eq!(content.trim(), "Итоговый вывод по ст. 395 ГК РФ.");
    assert!(!content.contains("<think>"));
    assert!(!delta_buf.contains("<think>"));
}

#[tokio::test]
async fn test_tool_loop_synthesizes_final_answer_when_rounds_exhausted() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;
    use crate::core::ai::{stream_openai_with_emitter, AiConfig};

    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    tokio::spawn(async move {
        for _ in 0..12 {
            let Ok((mut sock, _)) = listener.accept().await else { break; };
            let mut buf = vec![0u8; 32768];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let req_str = String::from_utf8_lossy(&buf[..n]);
            let has_tools = req_str.contains("\"tools\":");
            let sse_body = if has_tools {
                "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"call_x\",\"type\":\"function\",\"function\":{\"name\":\"search_laws\",\"arguments\":\"{\\\"query\\\":\\\"395\\\"}\"}}]}}]}\n\ndata: [DONE]\n\n"
            } else {
                "data: {\"choices\":[{\"delta\":{\"content\":\"Полный итоговый анализ практики по ст. 395 ГК РФ.\"}}]}\n\ndata: [DONE]\n\n"
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{sse_body}",
                sse_body.len()
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let db = seeded_db();
    let cfg = AiConfig {
        mode: "openai".into(),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-test".into(),
        model: "test-model".into(),
        ..AiConfig::default()
    };
    let turn = stream_openai_with_emitter(&db, &cfg, None, "Проанализируй практику", &ChatContext::default(), |_| {})
        .await
        .expect("must synthesize final answer");
    assert_eq!(turn.content.trim(), "Полный итоговый анализ практики по ст. 395 ГК РФ.");
    assert!(!turn.tool_calls.is_empty());
}
