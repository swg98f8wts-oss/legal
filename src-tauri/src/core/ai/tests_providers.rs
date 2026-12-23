use std::sync::{Arc, Mutex};

use serde_json::json;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use crate::core::ai::cancel::never_cancel_rx;
use crate::core::ai::config::{AiConfig, ProviderKind};
use crate::core::ai::providers::{
    complete_provider_once, stream_provider_round, test_provider_connection,
};
use crate::core::ai::types::{
    CanonicalMessage, CanonicalPart, CanonicalRole, ProviderRequest, ProviderStreamEvent, ToolSpec,
};

async fn read_http_request(sock: &mut tokio::net::TcpStream) -> String {
    let mut buf = Vec::new();
    let mut tmp = [0u8; 4096];
    let mut expected_total: Option<usize> = None;
    loop {
        let n = sock.read(&mut tmp).await.unwrap_or(0);
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&tmp[..n]);
        if expected_total.is_none() {
            if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                let hdrs = String::from_utf8_lossy(&buf[..pos]).to_ascii_lowercase();
                let cl = hdrs
                    .lines()
                    .find_map(|l| l.strip_prefix("content-length:"))
                    .and_then(|v| v.trim().parse::<usize>().ok())
                    .unwrap_or(0);
                expected_total = Some(pos + 4 + cl);
            }
        }
        if let Some(tot) = expected_total {
            if buf.len() >= tot {
                break;
            }
        }
    }
    String::from_utf8_lossy(&buf).into_owned()
}

#[tokio::test]
async fn test_openai_compat_sse_text_think_and_parallel_tools() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let _ = read_http_request(&mut sock).await;
            let sse = concat!(
                "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"Проверю нормы.\"}}]}\n\n",
                "data: {\"choices\":[{\"delta\":{\"content\":\"<think>Доп мысль</think>Ответ готов.\"}}]}\n\n",
                "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"id\":\"c1\",\"type\":\"function\",\"extra_content\":{\"google\":{\"thought_signature\":\"sig1\"}},\"function\":{\"name\":\"web_search\",\"arguments\":\"{\\\"query\\\":\\\"395\\\"}\"}}]}}]}\n\n",
                "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"id\":\"c2\",\"type\":\"function\",\"function\":{\"name\":\"search_laws\",\"arguments\":\"{\\\"query\\\":\\\"ГК\\\"}\"}}]}}]}\n\n",
                "data: [DONE]\n\n"
            );
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{sse}",
                sse.len()
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::OpenAiCompat),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-test".into(),
        model: "gpt-4o-mini".into(),
        ..AiConfig::default()
    };
    let req = ProviderRequest {
        system: "Ты юрист".into(),
        messages: vec![CanonicalMessage::user_text("Привет")],
        tools: vec![ToolSpec {
            name: "web_search".into(),
            description: "Поиск".into(),
            parameters: json!({"type":"object","properties":{"query":{"type":"string"}},"required":["query"]}),
        }],
        stream: true,
        ..ProviderRequest::default()
    };
    let mut events = Vec::new();
    let res = stream_provider_round(&cfg, &req, never_cancel_rx(), |ev| events.push(ev))
        .await
        .expect("openai sse ok");
    assert_eq!(res.joined_text(), "Ответ готов.");
    assert!(res.joined_thinking().contains("Проверю нормы."));
    assert!(res.joined_thinking().contains("Доп мысль"));
    let calls = res.tool_calls();
    assert_eq!(calls.len(), 2);
    assert_eq!(calls[0].1, "web_search");
    assert_eq!(calls[0].3.as_ref().and_then(|v| v["google"]["thought_signature"].as_str()), Some("sig1"));
    assert_eq!(calls[1].1, "search_laws");
    assert!(events.iter().any(|e| matches!(e, ProviderStreamEvent::TextDelta(t) if t.contains("Ответ готов."))));
}

#[tokio::test]
async fn test_openai_compat_400_non_stream_fallback_and_429_retry() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let seen = Arc::new(Mutex::new(Vec::<String>::new()));
    let seen_bg = Arc::clone(&seen);
    tokio::spawn(async move {
        for step in 0..3 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let raw = read_http_request(&mut sock).await;
            seen_bg.lock().expect("lock").push(raw);
            let resp = match step {
                0 => "HTTP/1.1 429 Too Many Requests\r\nRetry-After: 1\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}".to_string(),
                1 => "HTTP/1.1 400 Bad Request\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}".to_string(),
                _ => {
                    let body = r#"{"choices":[{"message":{"role":"assistant","content":"Успех после фолбэка"}}]}"#;
                    format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
                }
            };
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::OpenAiCompat),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-test".into(),
        model: "gpt-4o-mini".into(),
        ..AiConfig::default()
    };
    let req = ProviderRequest {
        system: "SYS".into(),
        messages: vec![CanonicalMessage::user_text("Тест")],
        stream: true,
        ..ProviderRequest::default()
    };
    let res = stream_provider_round(&cfg, &req, never_cancel_rx(), |_| {}).await.expect("fallback ok");
    assert_eq!(res.joined_text(), "Успех после фолбэка");
    assert_eq!(seen.lock().expect("lock").len(), 3);
}

#[tokio::test]
async fn test_openai_compat_vision_and_test_connection_fallback() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let captured = Arc::new(Mutex::new(Vec::<String>::new()));
    let cap_bg = Arc::clone(&captured);
    tokio::spawn(async move {
        for _ in 0..3 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let raw = read_http_request(&mut sock).await;
            cap_bg.lock().expect("lock").push(raw.clone());
            let resp = if raw.starts_with("GET ") {
                "HTTP/1.1 404 Not Found\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}".to_string()
            } else {
                let body = r#"{"choices":[{"message":{"role":"assistant","content":"Распознано"}}]}"#;
                format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
            };
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::OpenAiCompat),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-v".into(),
        model: "gpt-4o".into(),
        ..AiConfig::default()
    };
    let vision_req = ProviderRequest {
        system: String::new(),
        messages: vec![CanonicalMessage {
            role: CanonicalRole::User,
            parts: vec![
                CanonicalPart::Text { text: "OCR".into() },
                CanonicalPart::ImageBase64 { mime: "image/png".into(), data: "AAAA".into() },
            ],
        }],
        stream: false,
        ..ProviderRequest::default()
    };
    let res = complete_provider_once(&cfg, &vision_req, never_cancel_rx()).await.expect("vision ok");
    assert_eq!(res.joined_text(), "Распознано");
    assert!(captured.lock().expect("lock")[0].contains("data:image/png;base64,AAAA"));

    let ping = test_provider_connection(&cfg).await.expect("ping fallback ok");
    assert!(ping.contains("успешно"));
}

#[tokio::test]
async fn test_anthropic_sse_thinking_signature_and_tool_use() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let captured = Arc::new(Mutex::new(String::new()));
    let cap_bg = Arc::clone(&captured);
    tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let raw = read_http_request(&mut sock).await;
            *cap_bg.lock().expect("lock") = raw;
            let sse = concat!(
                "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"thinking\",\"thinking\":\"\"}}\n\n",
                "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"thinking_delta\",\"thinking\":\"Анализ ст. 395\"}}\n\n",
                "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"signature_delta\",\"signature\":\"sig-1\"}}\n\n",
                "event: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":0}\n\n",
                "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":1,\"content_block\":{\"type\":\"tool_use\",\"id\":\"toolu_1\",\"name\":\"get_article\",\"input\":{}}}\n\n",
                "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":1,\"delta\":{\"type\":\"input_json_delta\",\"partial_json\":\"{\\\"code_id\\\":\\\"\"}}\n\n",
                "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":1,\"delta\":{\"type\":\"input_json_delta\",\"partial_json\":\"GK_RF\\\",\\\"article_num\\\":\\\"395\\\"}\"}}\n\n",
                "event: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":1}\n\n",
                "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n"
            );
            let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{sse}", sse.len());
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::Anthropic),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-ant-test".into(),
        model: "claude-sonnet-4-20250514".into(),
        ..AiConfig::default()
    };
    let req = ProviderRequest {
        system: "Юрист".into(),
        messages: vec![CanonicalMessage::user_text("Ст. 395 ГК РФ")],
        tools: vec![ToolSpec {
            name: "get_article".into(),
            description: "Статья".into(),
            parameters: json!({"type":"object","properties":{"code_id":{"type":"string"},"article_num":{"type":"string"}},"required":["code_id","article_num"]}),
        }],
        stream: true,
        ..ProviderRequest::default()
    };
    let mut saw_think = false;
    let res = stream_provider_round(&cfg, &req, never_cancel_rx(), |ev| {
        if let ProviderStreamEvent::ThinkingDelta(t) = ev {
            if t.contains("395") { saw_think = true; }
        }
    }).await.expect("anthropic sse ok");

    let raw_req = captured.lock().expect("lock").clone();
    assert!(raw_req.to_ascii_lowercase().contains("x-api-key: sk-ant-test"));
    assert!(raw_req.to_ascii_lowercase().contains("anthropic-version: 2023-06-01"));
    assert!(raw_req.contains("\"input_schema\""));
    assert!(saw_think);
    assert!(res.parts.iter().any(|p| matches!(p, CanonicalPart::Thinking { text, signature } if text == "Анализ ст. 395" && signature.as_deref() == Some("sig-1"))));
    let calls = res.tool_calls();
    assert_eq!(calls.len(), 1);
    assert_eq!(calls[0].0, "toolu_1");
    assert_eq!(calls[0].1, "get_article");
    assert_eq!(calls[0].2["article_num"], "395");
}

#[tokio::test]
async fn test_anthropic_next_turn_preserves_thinking_signature_and_tool_result() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let captured = Arc::new(Mutex::new(String::new()));
    let cap_bg = Arc::clone(&captured);
    tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            *cap_bg.lock().expect("lock") = read_http_request(&mut sock).await;
            let body = r#"{"content":[{"type":"text","text":"Итоговый ответ Claude."}]}"#;
            let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::Anthropic),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-ant".into(),
        model: "claude-sonnet-4-20250514".into(),
        ..AiConfig::default()
    };
    let req = ProviderRequest {
        system: "Юрист".into(),
        messages: vec![
            CanonicalMessage::user_text("Вопрос"),
            CanonicalMessage {
                role: CanonicalRole::Assistant,
                parts: vec![
                    CanonicalPart::Thinking { text: "Мысль".into(), signature: Some("sig-xyz".into()) },
                    CanonicalPart::ToolCall { id: "toolu_1".into(), name: "get_article".into(), arguments: json!({"article_num":"395"}), provider_meta: None },
                ],
            },
            CanonicalMessage {
                role: CanonicalRole::Tool,
                parts: vec![CanonicalPart::ToolResult { call_id: "toolu_1".into(), name: "get_article".into(), content: "Текст статьи".into(), is_error: false }],
            },
        ],
        stream: false,
        ..ProviderRequest::default()
    };
    let res = complete_provider_once(&cfg, &req, never_cancel_rx()).await.expect("ok");
    assert_eq!(res.joined_text(), "Итоговый ответ Claude.");
    let raw = captured.lock().expect("lock").clone();
    assert!(raw.contains("\"signature\":\"sig-xyz\""));
    assert!(raw.contains("\"type\":\"tool_result\""));
    assert!(raw.contains("\"tool_use_id\":\"toolu_1\""));
}

#[tokio::test]
async fn test_anthropic_deep_research_thinking_and_400_fallback() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let seen = Arc::new(Mutex::new(Vec::<String>::new()));
    let seen_bg = Arc::clone(&seen);
    tokio::spawn(async move {
        for step in 0..2 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let raw = read_http_request(&mut sock).await;
            seen_bg.lock().expect("lock").push(raw);
            let resp = if step == 0 {
                let err = r#"{"error":{"type":"invalid_request_error","message":"thinking is not supported"}}"#;
                format!("HTTP/1.1 400 Bad Request\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{err}", err.len())
            } else {
                let body = r#"{"content":[{"type":"text","text":"Ответ без thinking"}]}"#;
                format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
            };
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::Anthropic),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-ant".into(),
        model: "claude-sonnet-4-20250514".into(),
        ..AiConfig::default()
    };
    let req = ProviderRequest {
        system: "SYS".into(),
        messages: vec![CanonicalMessage::user_text("Deep")],
        temperature: Some(0.2),
        stream: false,
        enable_thinking: true,
        ..ProviderRequest::default()
    };
    let res = complete_provider_once(&cfg, &req, never_cancel_rx()).await.expect("fallback ok");
    assert_eq!(res.joined_text(), "Ответ без thinking");
    let reqs = seen.lock().expect("lock");
    assert_eq!(reqs.len(), 2);
    assert!(reqs[0].contains("\"thinking\""));
    assert!(!reqs[0].contains("\"temperature\""));
    assert!(!reqs[1].contains("\"thinking\""));
}

#[tokio::test]
async fn test_anthropic_vision_and_test_connection() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let seen = Arc::new(Mutex::new(Vec::<String>::new()));
    let seen_bg = Arc::clone(&seen);
    tokio::spawn(async move {
        for _ in 0..2 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let raw = read_http_request(&mut sock).await;
            seen_bg.lock().expect("lock").push(raw.clone());
            let resp = if raw.starts_with("GET ") {
                let body = r#"{"data":[{"id":"claude-sonnet-4-20250514"}]}"#;
                format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
            } else {
                let body = r#"{"content":[{"type":"text","text":"Текст со скана"}]}"#;
                format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
            };
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::Anthropic),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-ant-v".into(),
        model: "claude-sonnet-4-20250514".into(),
        ..AiConfig::default()
    };
    let req = ProviderRequest {
        messages: vec![CanonicalMessage {
            role: CanonicalRole::User,
            parts: vec![
                CanonicalPart::Text { text: "OCR".into() },
                CanonicalPart::ImageBase64 { mime: "image/jpeg".into(), data: "BBBB".into() },
            ],
        }],
        stream: false,
        ..ProviderRequest::default()
    };
    let res = complete_provider_once(&cfg, &req, never_cancel_rx()).await.expect("vision ok");
    assert_eq!(res.joined_text(), "Текст со скана");
    let ping = test_provider_connection(&cfg).await.expect("ping ok");
    assert!(ping.contains("Anthropic") || ping.contains("успешно"));
    let reqs = seen.lock().expect("lock");
    assert!(reqs[0].contains("\"media_type\":\"image/jpeg\""));
    assert!(reqs[1].to_ascii_lowercase().contains("x-api-key: sk-ant-v"));
}

#[tokio::test]
async fn test_gemini_sse_streaming_and_thought_signature_roundtrip() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let seen = Arc::new(Mutex::new(Vec::<String>::new()));
    let seen_bg = Arc::clone(&seen);
    tokio::spawn(async move {
        for step in 0..2 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let raw = read_http_request(&mut sock).await;
            seen_bg.lock().expect("lock").push(raw);
            let sse = if step == 0 {
                concat!(
                    "data: {\"candidates\":[{\"content\":{\"role\":\"model\",\"parts\":[{\"thought\":true,\"text\":\"Проверю ст. 395\"}]}}]}\n\n",
                    "data: {\"candidates\":[{\"content\":{\"role\":\"model\",\"parts\":[{\"thoughtSignature\":\"sig_xyz\",\"functionCall\":{\"name\":\"get_article\",\"args\":{\"code_id\":\"GK_RF\",\"article_num\":\"395\"}}}]}}]}\n\n"
                )
            } else {
                "data: {\"candidates\":[{\"content\":{\"role\":\"model\",\"parts\":[{\"text\":\"Проценты по ст. 395 ГК РФ.\"}]}}]}\n\n"
            };
            let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{sse}", sse.len());
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::Gemini),
        base_url: format!("http://{addr}/v1beta/openai"),
        api_key: "gem-key".into(),
        model: "gemini-2.5-flash".into(),
        ..AiConfig::default()
    };
    let req1 = ProviderRequest {
        system: "Юрист".into(),
        messages: vec![CanonicalMessage::user_text("Ст. 395")],
        tools: vec![ToolSpec {
            name: "get_article".into(),
            description: "Статья".into(),
            parameters: json!({"type":"object","properties":{"code_id":{"type":"string"},"article_num":{"type":"string"}},"required":["code_id","article_num"]}),
        }],
        stream: true,
        ..ProviderRequest::default()
    };
    let mut thoughts = String::new();
    let res1 = stream_provider_round(&cfg, &req1, never_cancel_rx(), |ev| {
        if let ProviderStreamEvent::ThinkingDelta(d) = ev { thoughts.push_str(&d); }
    }).await.expect("gemini round 1 ok");
    assert!(thoughts.contains("395"));
    let calls = res1.tool_calls();
    assert_eq!(calls.len(), 1);
    assert_eq!(calls[0].3.as_ref().and_then(|v| v["thoughtSignature"].as_str()), Some("sig_xyz"));

    let req2 = ProviderRequest {
        system: "Юрист".into(),
        messages: vec![
            CanonicalMessage::user_text("Ст. 395"),
            CanonicalMessage { role: CanonicalRole::Assistant, parts: res1.parts },
            CanonicalMessage {
                role: CanonicalRole::Tool,
                parts: vec![CanonicalPart::ToolResult {
                    call_id: calls[0].0.clone(),
                    name: "get_article".into(),
                    content: r#"{"title":"Ответственность за неисполнение"}"#.into(),
                    is_error: false,
                }],
            },
        ],
        stream: true,
        ..ProviderRequest::default()
    };
    let res2 = stream_provider_round(&cfg, &req2, never_cancel_rx(), |_| {}).await.expect("gemini round 2 ok");
    assert_eq!(res2.joined_text(), "Проценты по ст. 395 ГК РФ.");

    let reqs = seen.lock().expect("lock");
    assert!(reqs[0].contains(":streamGenerateContent?alt=sse"));
    assert!(reqs[0].to_ascii_lowercase().contains("x-goog-api-key: gem-key"));
    assert!(reqs[1].contains("\"thoughtSignature\":\"sig_xyz\""));
    assert!(reqs[1].contains("\"functionResponse\""));
}

#[tokio::test]
async fn test_gemini_schema_uppercase_vision_inline_data_and_test_connection() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let seen = Arc::new(Mutex::new(Vec::<String>::new()));
    let seen_bg = Arc::clone(&seen);
    tokio::spawn(async move {
        for _ in 0..2 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let raw = read_http_request(&mut sock).await;
            seen_bg.lock().expect("lock").push(raw.clone());
            let resp = if raw.starts_with("GET ") {
                let body = r#"{"models":[{"name":"models/gemini-2.5-flash"}]}"#;
                format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
            } else {
                let body = r#"{"candidates":[{"content":{"role":"model","parts":[{"text":"OCR Gemini"}]}}]}"#;
                format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
            };
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::Gemini),
        base_url: format!("http://{addr}/v1beta"),
        api_key: "gem-v".into(),
        model: "gemini-2.5-pro".into(),
        ..AiConfig::default()
    };
    let req = ProviderRequest {
        messages: vec![CanonicalMessage {
            role: CanonicalRole::User,
            parts: vec![
                CanonicalPart::Text { text: "OCR".into() },
                CanonicalPart::ImageBase64 { mime: "image/png".into(), data: "CCCC".into() },
            ],
        }],
        tools: vec![ToolSpec {
            name: "create_document".into(),
            description: "Создать".into(),
            parameters: json!({
                "type": "object",
                "properties": { "blocks": { "type": "array", "items": { "type": "string" } } },
                "required": []
            }),
        }],
        stream: false,
        ..ProviderRequest::default()
    };
    let res = complete_provider_once(&cfg, &req, never_cancel_rx()).await.expect("gemini vision ok");
    assert_eq!(res.joined_text(), "OCR Gemini");
    let ping = test_provider_connection(&cfg).await.expect("gemini ping ok");
    assert!(ping.contains("Gemini") || ping.contains("успешно"));

    let reqs = seen.lock().expect("lock");
    assert!(reqs[0].contains("\"inlineData\""));
    assert!(reqs[0].contains("\"type\":\"OBJECT\""));
    assert!(reqs[0].contains("\"type\":\"ARRAY\""));
    assert!(!reqs[0].contains("\"required\":[]"));
    assert!(reqs[1].contains("GET /v1beta/models"));
}

#[tokio::test]
async fn test_gemini_sse_preserves_spaces_and_split_think_tags() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let _ = read_http_request(&mut sock).await;
            let sse = concat!(
                "data: {\"candidates\":[{\"content\":{\"role\":\"model\",\"parts\":[{\"text\":\"<thi\"}]}}]}\n\n",
                "data: {\"candidates\":[{\"content\":{\"role\":\"model\",\"parts\":[{\"text\":\"nk>Скрытая мысль</think>Привет, \"}]}}]}\n\n",
                "data: {\"candidates\":[{\"content\":{\"role\":\"model\",\"parts\":[{\"text\":\"мир \"}]}}]}\n\n",
                "data: {\"candidates\":[{\"content\":{\"role\":\"model\",\"parts\":[{\"text\":\"и закон!\"}]}}]}\n\n"
            );
            let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{sse}", sse.len());
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::Gemini),
        base_url: format!("http://{addr}/v1beta"),
        api_key: "gem-k".into(),
        model: "gemini-2.5-flash".into(),
        ..AiConfig::default()
    };
    let req = ProviderRequest { messages: vec![CanonicalMessage::user_text("Тест")], stream: true, ..ProviderRequest::default() };
    let mut streamed_text = String::new();
    let mut streamed_think = String::new();
    let res = stream_provider_round(&cfg, &req, never_cancel_rx(), |ev| match ev {
        ProviderStreamEvent::TextDelta(d) => streamed_text.push_str(&d),
        ProviderStreamEvent::ThinkingDelta(d) => streamed_think.push_str(&d),
    }).await.expect("gemini sse ok");

    assert_eq!(streamed_text, "Привет, мир и закон!");
    assert_eq!(res.joined_text(), "Привет, мир и закон!");
    assert_eq!(streamed_think.trim(), "Скрытая мысль");
    assert!(!res.joined_text().contains("<think>"));
}

#[tokio::test]
async fn test_anthropic_sse_error_event_returns_network_error() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let _ = read_http_request(&mut sock).await;
            let sse = "event: error\ndata: {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\",\"message\":\"Anthropic overloaded\"}}\n\n";
            let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{sse}", sse.len());
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::Anthropic),
        base_url: format!("http://{addr}/v1"),
        api_key: "sk-ant".into(),
        model: "claude-sonnet-4-20250514".into(),
        ..AiConfig::default()
    };
    let req = ProviderRequest { messages: vec![CanonicalMessage::user_text("Тест")], stream: true, ..ProviderRequest::default() };
    let err = stream_provider_round(&cfg, &req, never_cancel_rx(), |_| {}).await.expect_err("must return Network error on SSE error event");
    assert!(err.to_string().contains("Anthropic overloaded"), "err={err}");
}
