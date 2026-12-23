use std::sync::atomic::{AtomicUsize, Ordering};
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
    CanonicalMessage, CanonicalPart, CanonicalRole, ProviderRequest, ToolSpec,
};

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
async fn test_gigachat_oauth_cache_and_401_refresh() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let oauth_hits = Arc::new(AtomicUsize::new(0));
    let api_hits = Arc::new(AtomicUsize::new(0));
    let oauth_reqs = Arc::new(Mutex::new(Vec::<String>::new()));
    let (oh, ah, oreqs) = (Arc::clone(&oauth_hits), Arc::clone(&api_hits), Arc::clone(&oauth_reqs));

    tokio::spawn(async move {
        for _ in 0..8 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let raw = read_req(&mut sock).await;
            let resp = if raw.starts_with("POST /oauth ") {
                let n = oh.fetch_add(1, Ordering::SeqCst) + 1;
                oreqs.lock().expect("lock").push(raw);
                let exp = chrono::Utc::now().timestamp_millis() + 1_800_000;
                let body = format!(r#"{{"access_token":"tok-{n}","expires_at":{exp}}}"#);
                format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
            } else {
                let a = ah.fetch_add(1, Ordering::SeqCst) + 1;
                if a == 3 && raw.contains("Bearer tok-1") {
                    "HTTP/1.1 401 Unauthorized\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}".to_string()
                } else {
                    let body = format!(r#"{{"choices":[{{"message":{{"role":"assistant","content":"Ответ {a}"}}}}]}}"#);
                    format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
                }
            };
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::GigaChat),
        base_url: format!("http://{addr}/v1"),
        api_key: "BASE64_AUTH_KEY_CACHE_TEST".into(),
        model: "GigaChat-2-Max".into(),
        gigachat_scope: "GIGACHAT_API_PERS".into(),
        gigachat_oauth_url: format!("http://{addr}/oauth"),
        ..AiConfig::default()
    };
    let req = ProviderRequest { messages: vec![CanonicalMessage::user_text("Привет")], stream: false, ..ProviderRequest::default() };

    let r1 = complete_provider_once(&cfg, &req, never_cancel_rx()).await.expect("call 1");
    let r2 = complete_provider_once(&cfg, &req, never_cancel_rx()).await.expect("call 2 cached");
    assert_eq!(oauth_hits.load(Ordering::SeqCst), 1, "token must be cached across call 1 & 2");
    assert!(r1.joined_text().contains("Ответ 1") && r2.joined_text().contains("Ответ 2"));

    // Call 3 hits 401 with stale tok-1 -> refreshes to tok-2 and succeeds!
    let r3 = complete_provider_once(&cfg, &req, never_cancel_rx()).await.expect("call 3 refreshed");
    assert!(r3.joined_text().contains("Ответ 4"));
    assert_eq!(oauth_hits.load(Ordering::SeqCst), 2);
    let first_oauth = &oauth_reqs.lock().expect("lock")[0];
    assert!(first_oauth.to_ascii_lowercase().contains("authorization: basic base64_auth_key_cache_test"));
    assert!(first_oauth.to_ascii_lowercase().contains("rquid:"));
    assert!(first_oauth.contains("scope=GIGACHAT_API_PERS"));
}

#[tokio::test]
async fn test_gigachat_function_call_object_and_string_arguments_plus_tool_calls() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let seen = Arc::new(Mutex::new(Vec::<String>::new()));
    let seen_bg = Arc::clone(&seen);
    tokio::spawn(async move {
        for step in 0..3 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let raw = read_req(&mut sock).await;
            seen_bg.lock().expect("lock").push(raw);
            let sse = match step {
                0 => concat!(
                    "data: {\"choices\":[{\"delta\":{\"role\":\"assistant\",\"function_call\":{\"name\":\"search_laws\",\"arguments\":{\"query\":\"395 ГК\"}}}}]}\n\n",
                    "data: [DONE]\n\n"
                ),
                1 => concat!(
                    "data: {\"choices\":[{\"delta\":{\"role\":\"assistant\",\"tool_calls\":[{\"index\":0,\"id\":\"gc4_1\",\"type\":\"function\",\"function\":{\"name\":\"web_search\",\"arguments\":\"{\\\"query\\\":\\\"пошлина\\\"}\"}}]}}]}\n\n",
                    "data: [DONE]\n\n"
                ),
                _ => "data: {\"choices\":[{\"delta\":{\"content\":\"Готово\"}}]}\n\ndata: [DONE]\n\n",
            };
            let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{sse}", sse.len());
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    // Direct bearer mode (empty oauth_url)
    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::GigaChat),
        base_url: format!("http://{addr}/v1"),
        api_key: "direct-tok".into(),
        model: "GigaChat-4".into(),
        gigachat_oauth_url: String::new(),
        ..AiConfig::default()
    };
    let tool = ToolSpec {
        name: "search_laws".into(),
        description: "Поиск".into(),
        parameters: json!({"type":"object","properties":{"query":{"type":"string"}},"required":["query"]}),
    };
    let req0 = ProviderRequest { messages: vec![CanonicalMessage::user_text("Ст. 395")], tools: vec![tool.clone()], stream: true, ..ProviderRequest::default() };
    let res0 = stream_provider_round(&cfg, &req0, never_cancel_rx(), |_| {}).await.expect("round 0");
    let c0 = res0.tool_calls();
    assert_eq!(c0.len(), 1);
    assert_eq!(c0[0].1, "search_laws");
    assert_eq!(c0[0].2["query"], "395 ГК");

    // Round 1 sends ToolResult back (must encode as role:"function" because round 0 used function_call!)
    let req1 = ProviderRequest {
        messages: vec![
            CanonicalMessage::user_text("Ст. 395"),
            CanonicalMessage { role: CanonicalRole::Assistant, parts: res0.parts },
            CanonicalMessage {
                role: CanonicalRole::Tool,
                parts: vec![CanonicalPart::ToolResult { call_id: c0[0].0.clone(), name: "search_laws".into(), content: r#"{"items":[]}"#.into(), is_error: false }],
            },
        ],
        tools: vec![tool],
        stream: true,
        ..ProviderRequest::default()
    };
    let res1 = stream_provider_round(&cfg, &req1, never_cancel_rx(), |_| {}).await.expect("round 1");
    let c1 = res1.tool_calls();
    assert_eq!(c1.len(), 1);
    assert_eq!(c1[0].1, "web_search");
    assert_eq!(c1[0].2["query"], "пошлина");

    // Round 2 sends tool_calls result back (must encode as role:"tool")
    let req2 = ProviderRequest {
        messages: vec![
            CanonicalMessage::user_text("Ст. 395"),
            CanonicalMessage { role: CanonicalRole::Assistant, parts: res1.parts },
            CanonicalMessage {
                role: CanonicalRole::Tool,
                parts: vec![CanonicalPart::ToolResult { call_id: c1[0].0.clone(), name: "web_search".into(), content: r#"{"items":[]}"#.into(), is_error: false }],
            },
        ],
        stream: true,
        ..ProviderRequest::default()
    };
    let res2 = stream_provider_round(&cfg, &req2, never_cancel_rx(), |_| {}).await.expect("round 2");
    assert_eq!(res2.joined_text(), "Готово");

    let reqs = seen.lock().expect("lock");
    assert!(reqs[0].contains("\"functions\""));
    assert!(reqs[1].contains("\"role\":\"function\""));
    assert!(reqs[2].contains("\"role\":\"tool\""));
}

#[tokio::test]
async fn test_gigachat_vision_files_upload_and_test_connection() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let seen = Arc::new(Mutex::new(Vec::<String>::new()));
    let seen_bg = Arc::clone(&seen);
    tokio::spawn(async move {
        for _ in 0..3 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let raw = read_req(&mut sock).await;
            seen_bg.lock().expect("lock").push(raw.clone());
            let resp = if raw.starts_with("POST /v1/files ") {
                let body = r#"{"id":"file-giga-1"}"#;
                format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
            } else if raw.starts_with("GET /v1/models ") {
                let body = r#"{"data":[{"id":"GigaChat"},{"id":"GigaChat-2-Max"}]}"#;
                format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
            } else {
                let body = r#"{"choices":[{"message":{"role":"assistant","content":"Скан GigaChat"}}]}"#;
                format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
            };
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::GigaChat),
        base_url: format!("http://{addr}/v1"),
        api_key: "direct-tok".into(),
        model: "GigaChat-2-Max".into(),
        gigachat_oauth_url: String::new(),
        ..AiConfig::default()
    };
    let req = ProviderRequest {
        messages: vec![CanonicalMessage {
            role: CanonicalRole::User,
            parts: vec![
                CanonicalPart::Text { text: "OCR".into() },
                CanonicalPart::ImageBase64 { mime: "image/png".into(), data: "iVBORw0KGgo=".into() },
            ],
        }],
        stream: false,
        ..ProviderRequest::default()
    };
    let res = complete_provider_once(&cfg, &req, never_cancel_rx()).await.expect("giga vision ok");
    assert_eq!(res.joined_text(), "Скан GigaChat");
    let ping = test_provider_connection(&cfg).await.expect("giga ping ok");
    assert!(ping.contains("2"));
    let reqs = seen.lock().expect("lock");
    assert!(reqs[0].starts_with("POST /v1/files "));
    assert!(reqs[1].contains("\"attachments\":[\"file-giga-1\"]"));
}

#[tokio::test]
async fn test_gigachat_vision_files_401_refreshes_token_and_sse_object_tool_args() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    let oauth_hits = Arc::new(AtomicUsize::new(0));
    let files_hits = Arc::new(AtomicUsize::new(0));
    let (oh, fh) = (Arc::clone(&oauth_hits), Arc::clone(&files_hits));

    tokio::spawn(async move {
        for _ in 0..8 {
            let Ok((mut sock, _)) = listener.accept().await else { break };
            let raw = read_req(&mut sock).await;
            let resp = if raw.starts_with("POST /oauth ") {
                let n = oh.fetch_add(1, Ordering::SeqCst) + 1;
                let exp = chrono::Utc::now().timestamp_millis() + 1_800_000;
                let body = format!(r#"{{"access_token":"gtok-{n}","expires_at":{exp}}}"#);
                format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
            } else if raw.starts_with("POST /v1/files ") {
                let f = fh.fetch_add(1, Ordering::SeqCst) + 1;
                if f == 1 {
                    "HTTP/1.1 401 Unauthorized\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}".to_string()
                } else {
                    let body = r#"{"id":"file-refreshed"}"#;
                    format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
                }
            } else {
                let sse = concat!(
                    "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"gc_obj\",\"type\":\"function\",\"function\":{\"name\":\"search_laws\",\"arguments\":{\"query\":\"395\"}}}]}}]}\n\n",
                    "data: [DONE]\n\n"
                );
                format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{sse}", sse.len())
            };
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let cfg = AiConfig {
        mode: "openai".into(),
        provider: Some(ProviderKind::GigaChat),
        base_url: format!("http://{addr}/v1"),
        api_key: "B64_FILES_401_TEST".into(),
        model: "GigaChat-4".into(),
        gigachat_oauth_url: format!("http://{addr}/oauth"),
        ..AiConfig::default()
    };
    let req = ProviderRequest {
        messages: vec![CanonicalMessage {
            role: CanonicalRole::User,
            parts: vec![
                CanonicalPart::Text { text: "Проверь".into() },
                CanonicalPart::ImageBase64 { mime: "image/png".into(), data: "iVBORw0KGgo=".into() },
            ],
        }],
        stream: true,
        ..ProviderRequest::default()
    };
    let res = stream_provider_round(&cfg, &req, never_cancel_rx(), |_| {}).await.expect("401 on /files must refresh and succeed");
    assert_eq!(oauth_hits.load(Ordering::SeqCst), 2);
    let calls = res.tool_calls();
    assert_eq!(calls.len(), 1);
    assert_eq!(calls[0].2["query"], "395");
}
