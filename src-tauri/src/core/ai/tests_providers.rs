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
