use serde_json::{json, Value};

use crate::core::ai::prompt_modules::{
    needs_calculators, needs_doc_mutation_tools, TaskKind,
};
use crate::core::ai::types::ToolSpec;
use crate::core::ai::ChatContext;
use crate::core::tools::policy::ToolPolicy;

fn fn_tool(name: &str, description: &str, properties: Value, required: &[&str]) -> Value {
    let mut params = serde_json::Map::new();
    params.insert("type".into(), json!("object"));
    params.insert("properties".into(), properties);
    if !required.is_empty() {
        params.insert("required".into(), json!(required));
    }
    json!({
        "type": "function",
        "function": { "name": name, "description": description, "parameters": Value::Object(params) }
    })
}

/// Returns OpenAI/Gemini-compatible JSON Schema definitions for Legal Agent Tool Bus tools.
pub fn tool_schemas() -> Vec<Value> {
    tool_schemas_with_web(false)
}

pub fn tool_schemas_with_web(allow_web_search: bool) -> Vec<Value> {
    let block_item_schema = json!({
        "type": "object",
        "properties": {
            "type": { "type": "string", "enum": ["heading", "paragraph"] },
            "level": { "type": "integer", "description": "1-3" },
            "text": { "type": "string" }
        },
        "required": ["text"]
    });

    let mut list = vec![
        fn_tool("search_laws", "Поиск статей в кодексах РФ", json!({
            "query": { "type": "string" },
            "code_id": { "type": "string", "description": "GK_RF, APK_RF, GPK_RF, NK_RF, ZOZPP и др." },
            "limit": { "type": "integer" }
        }), &["query"]),
        fn_tool("get_article", "Текст статьи кодекса РФ", json!({
            "code_id": { "type": "string", "description": "GK_RF, APK_RF, GPK_RF и др." },
            "article_num": { "type": "string", "description": "Напр. 395" },
            "clause_num": { "type": "string" }
        }), &["code_id", "article_num"]),
        fn_tool("search_practice", "Поиск судебной практики и Пленумов ВС/КС РФ", json!({
            "query": { "type": "string" },
            "article_ref": { "type": "string", "description": "Напр. 395 ГК РФ" },
            "court_level": { "type": "string", "enum": ["supreme", "plenum", "cassation", "appeal", "first_instance"] },
            "limit": { "type": "integer" }
        }), &["query"]),
        fn_tool("list_clients", "Список доверителей", json!({ "query": { "type": "string" } }), &[]),
        fn_tool("get_client", "Карточка доверителя по ID", json!({ "client_id": { "type": "string" } }), &["client_id"]),
        fn_tool("list_documents", "Список документов в базе", json!({ "client_id": { "type": "string" }, "query": { "type": "string" } }), &[]),
        fn_tool("read_document", "Прочитать документ по doc_id", json!({ "doc_id": { "type": "string" } }), &["doc_id"]),
        fn_tool("search_client_files", "Поиск по загруженным файлам доверителя", json!({
            "client_id": { "type": "string" },
            "query": { "type": "string" }
        }), &["query"]),
        fn_tool("list_templates", "Шаблоны документов", json!({
            "category": { "type": "string", "enum": ["contract", "claim", "pretension", "other"] }
        }), &[]),
        fn_tool("create_document", "Создать юридический документ в базе", json!({
            "title": { "type": "string" },
            "doc_type": { "type": "string", "enum": ["contract", "claim", "pretension", "other"] },
            "client_id": { "type": "string" },
            "template_id": { "type": "string" },
            "content_blocks": { "type": "array", "items": block_item_schema },
            "claim_amount": { "type": "number" },
            "court_type": { "type": "string", "enum": ["soyu", "arbitrazh"] }
        }), &["title", "doc_type", "content_blocks"]),
        fn_tool("update_document", "Обновить текст документа (с откатом версии)", json!({
            "doc_id": { "type": "string" },
            "content_blocks": { "type": "array", "items": block_item_schema }
        }), &["doc_id", "content_blocks"]),
        fn_tool("assign_document_client", "Привязать документ к доверителю", json!({
            "doc_id": { "type": "string" },
            "client_id": { "type": "string" }
        }), &["doc_id", "client_id"]),
        fn_tool("calculate_state_duty", "Расчёт госпошлины НК РФ (259-ФЗ)", json!({
            "court_type": { "type": "string", "enum": ["soyu", "arbitrazh"] },
            "claim_kind": { "type": "string", "enum": ["property", "non_property", "court_order", "appeal", "cassation", "supreme_cassation", "supervisory", "bankruptcy"] },
            "party_kind": { "type": "string", "enum": ["individual", "organization"] },
            "claim_amount": { "type": "number" },
            "is_consumer_zozpp": { "type": "boolean" }
        }), &["court_type", "claim_kind", "party_kind"]),
        fn_tool("calculate_penalty", "Расчёт процентов ст. 395 ГК РФ / неустойки", json!({
            "mode": { "type": "string", "enum": ["gk395", "daily_percent", "key_rate_fraction", "zozpp_1pct", "zozpp_3pct"] },
            "principal": { "type": "number" },
            "date_from": { "type": "string", "description": "YYYY-MM-DD" },
            "date_to": { "type": "string", "description": "YYYY-MM-DD" },
            "rate": { "type": "number" }
        }), &["mode", "principal", "date_from", "date_to"]),
    ];

    if allow_web_search {
        list.push(fn_tool("web_search", "Поиск в интернете (актуальные нормы, ставки, новости)", json!({
            "query": { "type": "string" },
            "limit": { "type": "integer" }
        }), &["query"]));
        list.push(fn_tool("fetch_webpage", "Прочитать текст веб-страницы по URL", json!({
            "url": { "type": "string" },
            "max_chars": { "type": "integer" }
        }), &["url"]));
        list.push(fn_tool("search_pravo_live", "Поиск свежих актов на pravo.gov.ru", json!({
            "query": { "type": "string" },
            "limit": { "type": "integer" }
        }), &["query"]));
    }

    list.push(fn_tool("check_citations", "Проверить ссылки на статьи кодексов РФ в тексте", json!({
        "text": { "type": "string" }
    }), &["text"]));
    list.push(fn_tool("search_vaults", "Поиск по ИИ-Архивам (возвращает [[vault:...]])", json!({
        "query": { "type": "string" },
        "limit": { "type": "integer" }
    }), &["query"]));

    list
}

/// Converts Legal Agent tools to provider-agnostic `ToolSpec`s filtered strictly by `ToolPolicy`.
pub fn tool_specs_for_policy(policy: &ToolPolicy) -> Vec<ToolSpec> {
    tool_schemas_with_web(policy.use_web)
        .into_iter()
        .filter_map(|v| {
            let f = v.get("function")?;
            let name = f.get("name")?.as_str()?.to_string();
            if !policy.is_tool_allowed(&name) {
                return None;
            }
            let description = f.get("description").and_then(Value::as_str).unwrap_or("").to_string();
            let parameters = f.get("parameters").cloned().unwrap_or_else(|| json!({"type":"object","properties":{}}));
            Some(ToolSpec { name, description, parameters })
        })
        .collect()
}

/// Task-aware token-saving tool selection:
/// - `SmallTalk` sends ZERO tools (~2500-3500 tokens saved per turn).
/// - Legal queries omit heavy document-mutation and calculator schemas unless relevant.
pub fn tool_specs_for_turn(
    policy: &ToolPolicy,
    task: TaskKind,
    prompt: &str,
    ctx: &ChatContext,
) -> Vec<ToolSpec> {
    if task == TaskKind::SmallTalk && !ctx.deep_research {
        return Vec::new();
    }
    let include_doc_write = needs_doc_mutation_tools(prompt, ctx, task, ctx.deep_research);
    let include_calcs = needs_calculators(prompt, task, ctx.deep_research);

    tool_specs_for_policy(policy)
        .into_iter()
        .filter(|t| match t.name.as_str() {
            "create_document" | "update_document" | "assign_document_client" | "list_templates" => include_doc_write,
            "calculate_state_duty" | "calculate_penalty" => include_calcs,
            _ => true,
        })
        .collect()
}
