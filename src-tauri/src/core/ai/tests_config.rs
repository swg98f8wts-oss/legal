use serde_json::json;

use crate::core::ai::cancel::CancellationRegistry;
use crate::core::ai::config::{AiConfig, ProviderKind, WebSearchProvider};
use crate::core::ai::history::{ensure_thread, load_thread_messages, save_chat_message_with_reasoning};
use crate::core::ai::ChatContext;
use crate::db::Database;

#[test]
fn test_legacy_ai_config_deserialization_and_provider_inference() {
    let gem_legacy: AiConfig = serde_json::from_value(json!({
        "mode": "openai",
        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai",
        "api_key": "gem-secret",
        "model": "gemini-2.5-flash"
    }))
    .expect("legacy gemini config deserializes");
    assert_eq!(gem_legacy.resolve_provider(), ProviderKind::Gemini);
    assert!(gem_legacy.is_api_enabled());
    assert_eq!(gem_legacy.api_key, "gem-secret");
    assert_eq!(gem_legacy.web_search.mode, WebSearchProvider::Builtin);
    assert!(gem_legacy.web_search.fallback_to_builtin);
    assert_eq!(gem_legacy.gigachat_scope, "GIGACHAT_API_PERS");

    let anth_legacy: AiConfig = serde_json::from_value(json!({
        "mode": "openai",
        "base_url": "https://api.anthropic.com/v1",
        "api_key": "sk-ant-1",
        "model": "claude-sonnet-4-20250514"
    }))
    .expect("legacy anthropic");
    assert_eq!(anth_legacy.resolve_provider(), ProviderKind::Anthropic);

    let giga_legacy: AiConfig = serde_json::from_value(json!({
        "mode": "openai",
        "base_url": "https://api.giga.chat/v1",
        "api_key": "b64-auth",
        "model": "GigaChat-2-Max"
    }))
    .expect("legacy gigachat");
    assert_eq!(giga_legacy.resolve_provider(), ProviderKind::GigaChat);

    let oai_legacy: AiConfig = serde_json::from_value(json!({
        "mode": "openai",
        "base_url": "https://api.openai.com/v1",
        "api_key": "sk-1",
        "model": "gpt-4o"
    }))
    .expect("legacy openai");
    assert_eq!(oai_legacy.resolve_provider(), ProviderKind::OpenAiCompat);

    let local_legacy: AiConfig = serde_json::from_value(json!({
        "mode": "local_demo",
        "base_url": "https://api.openai.com/v1",
        "api_key": "",
        "model": "gpt-4o-mini"
    }))
    .expect("legacy local");
    assert_eq!(local_legacy.resolve_provider(), ProviderKind::LocalDemo);
    assert!(!local_legacy.is_api_enabled());
}

#[test]
fn test_chat_context_backward_compat_defaults() {
    let legacy: ChatContext = serde_json::from_value(json!({
        "allow_web_search": true
    }))
    .expect("legacy ChatContext");
    assert!(legacy.use_web);
    assert!(legacy.use_codes);
    assert!(legacy.use_practice);
    assert!(legacy.use_files);

    let custom: ChatContext = serde_json::from_value(json!({
        "use_codes": false,
        "use_practice": true,
        "use_files": false,
        "use_web": false,
        "request_id": "req-42"
    }))
    .expect("custom ChatContext");
    assert!(!custom.use_codes);
    assert!(custom.use_practice);
    assert!(!custom.use_files);
    assert!(!custom.use_web);
    assert_eq!(custom.request_id.as_deref(), Some("req-42"));

    // Sending both use_web and legacy allow_web_search together must never fail with duplicate field
    let both: ChatContext = serde_json::from_value(json!({
        "use_codes": true,
        "use_practice": true,
        "use_files": true,
        "use_web": true,
        "allow_web_search": true,
        "request_id": "req-both"
    }))
    .expect("both use_web and allow_web_search together");
    assert!(both.use_web);

    let prefer_new: ChatContext = serde_json::from_value(json!({
        "use_web": false,
        "allow_web_search": true
    }))
    .expect("use_web overrides legacy allow_web_search");
    assert!(!prefer_new.use_web);
}

#[test]
fn test_reasoning_persisted_in_sqlite() {
    let db = Database::open_in_memory().expect("in-memory db");
    let tid = ensure_thread(&db, None, "Проверка ст. 395 ГК РФ", None).expect("thread");
    save_chat_message_with_reasoning(
        &db,
        &tid,
        "assistant",
        "Проценты начисляются по ключевой ставке ЦБ РФ.",
        "Шаг 1: проверяю ст. 395 ГК РФ\nШаг 2: смотрю Пленум № 7",
        &[],
        None,
    )
    .expect("save with reasoning");

    let rows = load_thread_messages(&db, &tid).expect("load messages");
    assert_eq!(rows.len(), 1);
    assert_eq!(
        rows[0].reasoning,
        "Шаг 1: проверяю ст. 395 ГК РФ\nШаг 2: смотрю Пленум № 7"
    );
}

#[test]
fn test_cancellation_registry_triggers_and_cleans_up() {
    let reg = CancellationRegistry::new();
    let (guard, rx) = reg.register("req-1");
    assert!(!*rx.borrow());
    assert!(reg.cancel("req-1"));
    assert!(*rx.borrow());
    drop(guard);
    assert!(!reg.cancel("req-1"));
}

#[test]
fn test_provider_kind_wire_names_match_frontend() {
    let cases = [
        ("local_demo", ProviderKind::LocalDemo),
        ("openai_compat", ProviderKind::OpenAiCompat),
        ("anthropic", ProviderKind::Anthropic),
        ("gemini", ProviderKind::Gemini),
        ("gigachat", ProviderKind::GigaChat),
    ];
    for (wire, expected) in cases {
        let parsed: ProviderKind = serde_json::from_value(json!(wire))
            .unwrap_or_else(|e| panic!("failed to deserialize {wire}: {e}"));
        assert_eq!(parsed, expected);
        let serialized = serde_json::to_value(expected).expect("serialize");
        assert_eq!(serialized, json!(wire), "serialized wire name mismatch for {expected:?}");
    }
    // Legacy / alias tolerance
    assert_eq!(serde_json::from_value::<ProviderKind>(json!("openai")).unwrap(), ProviderKind::OpenAiCompat);
    assert_eq!(serde_json::from_value::<ProviderKind>(json!("open_ai_compat")).unwrap(), ProviderKind::OpenAiCompat);
    assert_eq!(serde_json::from_value::<ProviderKind>(json!("giga_chat")).unwrap(), ProviderKind::GigaChat);
}
