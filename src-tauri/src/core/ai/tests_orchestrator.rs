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

#[test]
fn test_task_router_selects_single_module_and_prunes_tools_for_tokens() {
    use crate::core::ai::prompt_modules::{detect_task_kind, TaskKind};
    use crate::core::ai::prompts::build_main_system_prompt_for_task;
    use crate::core::tools::{tool_specs_for_turn, ToolPolicy};

    let ctx = ChatContext { use_web: true, ..ChatContext::default() };
    let policy = ToolPolicy::from_context(&ctx);

    // 1. Small talk: zero tools, core prompt only
    let t1 = detect_task_kind("Привет, как дела?", &ctx);
    assert_eq!(t1, TaskKind::SmallTalk);
    assert!(tool_specs_for_turn(&policy, t1, "Привет, как дела?", &ctx).is_empty());
    let p1 = build_main_system_prompt_for_task(&policy, t1, false, false);
    assert!(p1.contains("Главное правило: сначала ответ"));
    assert!(!p1.contains("### Правка документа"));
    assert!(!p1.contains("### Инструменты"));

    // 2. General legal question: prunes heavy doc-mutation & calc tools
    let t2 = detect_task_kind("Могу я расторгнуть договор?", &ctx);
    assert_eq!(t2, TaskKind::LegalQuestion);
    let tools2: Vec<String> = tool_specs_for_turn(&policy, t2, "Могу я расторгнуть договор?", &ctx)
        .into_iter().map(|t| t.name).collect();
    assert!(tools2.iter().any(|n| n == "search_laws"));
    assert!(!tools2.iter().any(|n| n == "create_document"));
    assert!(!tools2.iter().any(|n| n == "calculate_state_duty"));

    // 3. Edit request: attaches ONLY Правка документа and includes update_document
    let t3 = detect_task_kind("Исправь пункт 3.1, срок оплаты 10 дней", &ctx);
    assert_eq!(t3, TaskKind::DocumentEdit);
    let p3 = build_main_system_prompt_for_task(&policy, t3, false, false);
    assert!(p3.contains("### Правка документа"));
    assert!(!p3.contains("### Проверка договора"));
    assert!(!p3.contains("### Судебная практика"));
    assert!(tool_specs_for_turn(&policy, t3, "Исправь пункт 3.1, срок оплаты 10 дней", &ctx)
        .iter().any(|t| t.name == "update_document"));

    // 4. Contract review: attaches ONLY Проверка договора
    let t4 = detect_task_kind("Проверь договор аренды на риски", &ctx);
    assert_eq!(t4, TaskKind::ContractReview);
    let p4 = build_main_system_prompt_for_task(&policy, t4, false, false);
    assert!(p4.contains("### Проверка договора"));
    assert!(!p4.contains("### Составление документа"));

    // 5. Practice search: attaches ONLY Судебная практика
    let t5 = detect_task_kind("Найди практику по делу № А40-999999/2099", &ctx);
    assert_eq!(t5, TaskKind::PracticeSearch);
    let p5 = build_main_system_prompt_for_task(&policy, t5, false, false);
    assert!(p5.contains("### Судебная практика"));
    assert!(!p5.contains("### Правка документа"));

    // 6. Drafting: attaches ONLY Составление документа and keeps create_document + calculators
    let t6 = detect_task_kind("Составь претензию по договору поставки", &ctx);
    assert_eq!(t6, TaskKind::DocumentDraft);
    let p6 = build_main_system_prompt_for_task(&policy, t6, false, false);
    assert!(p6.contains("### Составление документа"));
    let tools6: Vec<String> = tool_specs_for_turn(&policy, t6, "Составь претензию по договору поставки", &ctx)
        .into_iter().map(|t| t.name).collect();
    assert!(tools6.iter().any(|n| n == "create_document"));
    assert!(tools6.iter().any(|n| n == "calculate_penalty"));
}

#[tokio::test]
async fn test_small_talk_zero_tools_and_gigachat_sampling_params() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let captured = Arc::new(Mutex::new(String::new()));
    let cap_bg = Arc::clone(&captured);
    tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let raw = read_req(&mut sock).await;
            *cap_bg.lock().expect("lock") = raw;
            let sse = "data: {\"choices\":[{\"delta\":{\"content\":\"Привет! Готов помочь с юридическими задачами.\"}}]}\n\ndata: [DONE]\n\n";
            let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{sse}", sse.len());
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let db = seeded_db();
    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::OpenAiCompat),
        base_url: format!("http://{addr}/v1"),
        api_key: "cloudru-key".into(),
        model: "GigaChat/GigaChat-2-Max".into(),
        ..AiConfig::default()
    };
    let turn = run_agent_chat(&db, &cfg, None, "Привет, как дела?", &ChatContext::default(), never_cancel_rx(), |_| {})
        .await
        .expect("small talk ok");
    assert!(turn.content.contains("Привет"));

    let raw = captured.lock().expect("lock").clone();
    let body_str = raw.split("\r\n\r\n").nth(1).unwrap_or("");
    let body: serde_json::Value = serde_json::from_str(body_str).expect("valid json body");
    assert!(body.get("tools").is_none(), "small talk must send zero tool schemas: {body}");
    assert!(body.get("top_p").is_none(), "must never send top_p alongside temperature");
    let temp = body["temperature"].as_f64().expect("temperature present");
    assert!((temp - 0.2).abs() < 0.01, "expected temperature 0.2, got {temp}");
    let rp = body["repetition_penalty"].as_f64().expect("repetition_penalty for GigaChat");
    assert!((rp - 1.0).abs() < 0.01, "expected repetition_penalty 1.0, got {rp}");
}

#[test]
fn test_history_budget_caps_total_chars_and_keeps_current_prompt() {
    use crate::core::ai::history::ChatMessageRecord;
    use crate::core::ai::orchestrator::history_to_canonical_budgeted;

    let long_text = "А".repeat(3_500);
    let history: Vec<ChatMessageRecord> = (0..18)
        .map(|i| ChatMessageRecord {
            id: format!("m-{i}"),
            thread_id: "t-1".into(),
            role: if i % 2 == 0 { "user".into() } else { "assistant".into() },
            content: long_text.clone(),
            reasoning: String::new(),
            tool_calls: Vec::new(),
            linked_doc_id: None,
            created_at: String::new(),
        })
        .collect();

    let msgs = history_to_canonical_budgeted(&history, "Текущий вопрос по ст. 395 ГК РФ", 10, 12_000, 1_800);
    assert!(msgs.len() <= 11);
    let total_history_chars: usize = msgs[..msgs.len() - 1]
        .iter()
        .flat_map(|m| &m.parts)
        .filter_map(|p| match p {
            crate::core::ai::CanonicalPart::Text { text } => Some(text.chars().count()),
            _ => None,
        })
        .sum();
    assert!(total_history_chars <= 12_200, "history exceeded char budget: {total_history_chars}");
    let last_text = match &msgs.last().expect("last").parts[0] {
        crate::core::ai::CanonicalPart::Text { text } => text.as_str(),
        _ => "",
    };
    assert_eq!(last_text, "Текущий вопрос по ст. 395 ГК РФ");
}
