use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use crate::core::ai::cancel::{never_cancel_rx, CancellationRegistry};
use crate::core::ai::config::{AiConfig, ProviderKind};
use crate::core::ai::history::{list_chat_threads, load_thread_messages};
use crate::core::ai::local_agent::run_local_agent_async;
use crate::core::ai::orchestrator::{complete_text, complete_vision, run_agent_chat};
use crate::core::ai::{ChatContext, StreamEventPayload};
use crate::core::AppError;
use crate::db::seed::seed_if_empty;
use crate::db::Database;

fn seeded_db() -> Database {
    let db = Database::open_in_memory().expect("db");
    seed_if_empty(&db).expect("seed");
    db
}

async fn read_req(sock: &mut tokio::net::TcpStream) -> String {
    let mut buf = Vec::new();
    let mut tmp = [0u8; 4096];
    let mut expected: Option<usize> = None;
    loop {
        let n = sock.read(&mut tmp).await.unwrap_or(0);
        if n == 0 { break; }
        buf.extend_from_slice(&tmp[..n]);
        if expected.is_none() {
            if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                let hdrs = String::from_utf8_lossy(&buf[..pos]).to_ascii_lowercase();
                let cl = hdrs.lines().find_map(|l| l.strip_prefix("content-length:")).and_then(|v| v.trim().parse::<usize>().ok()).unwrap_or(0);
                expected = Some(pos + 4 + cl);
            }
        }
        if let Some(tot) = expected {
            if buf.len() >= tot { break; }
        }
    }
    String::from_utf8_lossy(&buf).into_owned()
}

#[tokio::test]
async fn test_orchestrator_preamble_before_tool_resets_delta_and_saves_reasoning() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    tokio::spawn(async move {
        for step in 0..2 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let _ = read_req(&mut sock).await;
            let sse = if step == 0 {
                concat!(
                    "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"Проверю статью 395 ГК РФ.\"}}]}\n\n",
                    "data: {\"choices\":[{\"delta\":{\"content\":\"Ищу норму...\"}}]}\n\n",
                    "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"tc1\",\"type\":\"function\",\"function\":{\"name\":\"get_article\",\"arguments\":\"{\\\"code_id\\\":\\\"GK_RF\\\",\\\"article_num\\\":\\\"395\\\"}\"}}]}}]}\n\n",
                    "data: [DONE]\n\n"
                )
            } else {
                "data: {\"choices\":[{\"delta\":{\"content\":\"Итоговый ответ.\"}}]}\n\ndata: [DONE]\n\n"
            };
            let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{sse}", sse.len());
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let db = seeded_db();
    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::OpenAiCompat),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-t".into(),
        model: "gpt-4o".into(),
        ..AiConfig::default()
    };
    let ctx = ChatContext { request_id: Some("req-pre".into()), ..ChatContext::default() };
    let mut saw_reset = false;
    let turn = run_agent_chat(&db, &cfg, None, "Ст. 395 ГК РФ", &ctx, never_cancel_rx(), |ev| {
        if matches!(ev, StreamEventPayload::ResetDelta { .. }) { saw_reset = true; }
    }).await.expect("orchestrator ok");

    assert!(saw_reset, "must emit ResetDelta when round 1 preamble precedes tool call");
    assert_eq!(turn.content, "Итоговый ответ.");
    assert!(turn.reasoning.contains("Проверю статью 395"));
    let saved = load_thread_messages(&db, &turn.thread_id).expect("saved");
    assert_eq!(saved.len(), 2);
    assert!(saved[1].reasoning.contains("Проверю статью 395"));
}

#[tokio::test]
async fn test_orchestrator_rejects_hallucinated_disabled_tool_gracefully() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    tokio::spawn(async move {
        for step in 0..2 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let _ = read_req(&mut sock).await;
            let sse = if step == 0 {
                "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"bad1\",\"type\":\"function\",\"function\":{\"name\":\"search_laws\",\"arguments\":\"{\\\"query\\\":\\\"395\\\"}\"}}]}}]}\n\ndata: [DONE]\n\n"
            } else {
                "data: {\"choices\":[{\"delta\":{\"content\":\"Ответил без кодексов.\"}}]}\n\ndata: [DONE]\n\n"
            };
            let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{sse}", sse.len());
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let db = seeded_db();
    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::OpenAiCompat),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-t".into(),
        model: "gpt-4o".into(),
        ..AiConfig::default()
    };
    let ctx = ChatContext { use_codes: false, ..ChatContext::default() };
    let turn = run_agent_chat(&db, &cfg, None, "Вопрос", &ctx, never_cancel_rx(), |_| {})
        .await
        .expect("graceful recovery");
    assert_eq!(turn.content, "Ответил без кодексов.");
    assert_eq!(turn.tool_calls.len(), 1);
    assert!(!turn.tool_calls[0].ok);
    assert!(turn.tool_calls[0].summary.contains("Кодексы"));
}

#[tokio::test]
async fn test_orchestrator_cancel_aborts_cleanly_without_orphan_thread() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let _ = read_req(&mut sock).await;
            tokio::time::sleep(Duration::from_secs(5)).await;
        }
    });

    let db = seeded_db();
    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::OpenAiCompat),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-t".into(),
        model: "gpt-4o".into(),
        ..AiConfig::default()
    };
    let reg = CancellationRegistry::new();
    let (_guard, rx) = reg.register("req-stop");
    let reg_bg = reg.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(80)).await;
        reg_bg.cancel("req-stop");
    });

    let err = run_agent_chat(&db, &cfg, None, "Долгий запрос", &ChatContext::default(), rx, |_| {})
        .await
        .expect_err("must cancel");
    assert!(matches!(err, AppError::Cancelled(_)));
    assert!(list_chat_threads(&db, None).expect("threads").is_empty(), "must not create orphan thread on cancel");
}

#[tokio::test]
async fn test_vault_analysis_and_ocr_work_with_anthropic_adapter() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let seen = Arc::new(Mutex::new(Vec::<String>::new()));
    let seen_bg = Arc::clone(&seen);
    tokio::spawn(async move {
        for _ in 0..2 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let raw = read_req(&mut sock).await;
            seen_bg.lock().expect("lock").push(raw);
            let body = r#"{"content":[{"type":"text","text":"Результат Anthropic"}]}"#;
            let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::Anthropic),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-ant-vault".into(),
        model: "claude-sonnet-4-20250514".into(),
        ..AiConfig::default()
    };
    let txt = complete_text(&cfg, "Система", "Анализ").await.expect("complete_text");
    let ocr = complete_vision(&cfg, "OCR", "image/png", "AAAA").await.expect("complete_vision");
    assert_eq!(txt, "Результат Anthropic");
    assert_eq!(ocr, "Результат Anthropic");
    let reqs = seen.lock().expect("lock");
    assert!(reqs[0].contains("POST /v1/messages "));
    assert!(reqs[1].contains("\"type\":\"image\""));
}

#[tokio::test]
async fn test_local_agent_respects_disabled_sources() {
    let db = seeded_db();
    let ctx = ChatContext {
        use_codes: false,
        use_practice: false,
        use_files: false,
        use_web: false,
        ..ChatContext::default()
    };
    let turn = run_local_agent_async(&db, None, "Подбери практику по ст. 395 ГК РФ", &ctx, &Default::default())
        .await
        .expect("local agent ok");
    assert!(turn.tool_calls.is_empty(), "must not invoke disabled tools");
    assert!(turn.content.contains("отключен") || turn.content.contains("источник"));
}

#[tokio::test]
async fn test_local_agent_partial_toggles_respect_disabled_codes() {
    let db = seeded_db();
    let ctx = ChatContext {
        use_codes: false,
        use_practice: true,
        use_files: false,
        use_web: false,
        ..ChatContext::default()
    };
    let turn = run_local_agent_async(&db, None, "Расскажи про ст. 395 ГК РФ", &ctx, &Default::default())
        .await
        .expect("local agent ok");
    assert!(
        !turn.tool_calls.iter().any(|t| t.name == "get_article" || t.name == "search_laws"),
        "disabled use_codes must never invoke law tools in local_demo: {:?}",
        turn.tool_calls
    );
}

#[tokio::test]
async fn test_run_or_cancel_aborts_slow_future_via_registry() {
    let reg = CancellationRegistry::new();
    let (_guard, mut rx) = reg.register("req-local-stop");
    let reg_bg = reg.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(60)).await;
        reg_bg.cancel("req-local-stop");
    });

    let err = crate::core::ai::providers::http::run_or_cancel(
        async {
            tokio::time::sleep(Duration::from_secs(5)).await;
            Ok::<_, AppError>("done")
        },
        &mut rx,
    )
    .await
    .expect_err("must cancel");
    assert!(matches!(err, AppError::Cancelled(_)));
}
