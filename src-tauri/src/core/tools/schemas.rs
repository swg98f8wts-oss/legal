use serde_json::{json, Value};

use crate::core::ai::types::ToolSpec;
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
        "function": {
            "name": name,
            "description": description,
            "parameters": Value::Object(params)
        }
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
            "level": { "type": "integer", "description": "Уровень заголовка (1-3)" },
            "text": { "type": "string", "description": "Текст абзаца или заголовка" }
        },
        "required": ["text"]
    });

    let mut list = vec![
        fn_tool(
            "search_laws",
            "Морфологический поиск статей в базе кодексов и законов РФ",
            json!({
                "query": { "type": "string", "description": "Поисковый запрос на русском языке" },
                "code_id": { "type": "string", "description": "Необязательный ID кодекса (GK_RF, APK_RF, GPK_RF, ZOZPP и др.)" },
                "limit": { "type": "integer", "description": "Максимум результатов (по умолчанию 10)" }
            }),
            &["query"],
        ),
        fn_tool(
            "get_article",
            "Получить полный текст статьи кодекса РФ с пунктами",
            json!({
                "code_id": { "type": "string", "description": "Код акта, например GK_RF, APK_RF, GPK_RF, NK_RF, ZOZPP" },
                "article_num": { "type": "string", "description": "Номер статьи, например 395 или 333.19" },
                "clause_num": { "type": "string", "description": "Необязательный номер пункта/части" }
            }),
            &["code_id", "article_num"],
        ),
        fn_tool(
            "search_practice",
            "Поиск судебной практики и постановлений Пленума ВС РФ",
            json!({
                "query": { "type": "string", "description": "Ключевые слова или фабула спора" },
                "article_ref": { "type": "string", "description": "Ссылка на статью, например 395 ГК РФ" },
                "court_level": { "type": "string", "enum": ["supreme", "plenum", "cassation", "appeal", "first_instance"], "description": "Уровень суда: supreme (ВС РФ), plenum, cassation, appeal, first_instance" },
                "limit": { "type": "integer" }
            }),
            &["query"],
        ),
        fn_tool(
            "list_clients",
            "Список доверителей (клиентов) с опциональным поиском по названию, ИНН или фабуле",
            json!({ "query": { "type": "string" } }),
            &[],
        ),
        fn_tool(
            "get_client",
            "Получить карточку доверителя со всеми реквизитами (ИНН, ОГРН, адрес, суть дела)",
            json!({ "client_id": { "type": "string" } }),
            &["client_id"],
        ),
        fn_tool(
            "list_documents",
            "Список документов в рабочем пространстве (с фильтром по доверителю и запросу)",
            json!({ "client_id": { "type": "string" }, "query": { "type": "string" } }),
            &[],
        ),
        fn_tool(
            "read_document",
            "Прочитать содержимое документа по его идентификатору",
            json!({ "doc_id": { "type": "string" } }),
            &["doc_id"],
        ),
        fn_tool(
            "search_client_files",
            "Поиск по загруженным файлам доверителя (.docx, .txt, .md, .pdf)",
            json!({
                "client_id": { "type": "string" },
                "query": { "type": "string" }
            }),
            &["query"],
        ),
        fn_tool(
            "list_templates",
            "Список шаблонов юридических документов по категории",
            json!({ "category": { "type": "string", "enum": ["contract", "claim", "pretension", "other"] } }),
            &[],
        ),
        fn_tool(
            "create_document",
            "Создать новый юридический документ в базе и вернуть его ID",
            json!({
                "title": { "type": "string" },
                "doc_type": { "type": "string", "enum": ["contract", "claim", "pretension", "other"] },
                "client_id": { "type": "string" },
                "template_id": { "type": "string" },
                "content_blocks": { "type": "array", "items": block_item_schema, "description": "Массив блоков документа (heading/paragraph)" },
                "claim_amount": { "type": "number", "description": "Цена иска в рублях" },
                "court_type": { "type": "string", "enum": ["soyu", "arbitrazh"] }
            }),
            &["title", "doc_type", "content_blocks"],
        ),
        fn_tool(
            "update_document",
            "Обновить текст документа (предварительно сохраняет снимок отката в document_versions)",
            json!({
                "doc_id": { "type": "string" },
                "content_blocks": { "type": "array", "items": block_item_schema, "description": "Новый массив блоков документа" }
            }),
            &["doc_id", "content_blocks"],
        ),
        fn_tool(
            "assign_document_client",
            "Привязать существующий документ к карточке доверителя",
            json!({ "doc_id": { "type": "string" }, "client_id": { "type": "string" } }),
            &["doc_id", "client_id"],
        ),
        fn_tool(
            "calculate_state_duty",
            "Рассчитать госпошлину по НК РФ в ред. 259-ФЗ (ст. 333.19 / 333.21 / льгота ЗоЗПП)",
            json!({
                "court_type": { "type": "string", "enum": ["soyu", "arbitrazh"] },
                "claim_kind": { "type": "string", "enum": ["property", "non_property", "court_order", "appeal", "cassation", "supreme_cassation", "supervisory", "bankruptcy"] },
                "party_kind": { "type": "string", "enum": ["individual", "organization"] },
                "claim_amount": { "type": "number", "description": "Цена иска в рублях" },
                "is_consumer_zozpp": { "type": "boolean" }
            }),
            &["court_type", "claim_kind", "party_kind"],
        ),
        fn_tool(
            "calculate_penalty",
            "Рассчитать проценты по ст. 395 ГК РФ или договорную/законную неустойку",
            json!({
                "mode": { "type": "string", "enum": ["gk395", "daily_percent", "key_rate_fraction", "zozpp_1pct", "zozpp_3pct"] },
                "principal": { "type": "number", "description": "Сумма долга в рублях" },
                "date_from": { "type": "string", "description": "Дата начала просрочки YYYY-MM-DD" },
                "date_to": { "type": "string", "description": "Дата окончания просрочки YYYY-MM-DD" },
                "rate": { "type": "number", "description": "Ставка (для daily_percent или знаменатель для key_rate_fraction)" }
            }),
            &["mode", "principal", "date_from", "date_to"],
        ),
    ];

    if allow_web_search {
        list.push(fn_tool(
            "web_search",
            "Поиск актуальной информации в интернете (тарифы, новости законодательства РФ, официальные сайты, разъяснения)",
            json!({
                "query": { "type": "string", "description": "Поисковый запрос на русском языке" },
                "limit": { "type": "integer", "description": "Количество результатов (1-8)" }
            }),
            &["query"],
        ));
        list.push(fn_tool(
            "fetch_webpage",
            "Загрузить и прочитать текстовое содержимое веб-страницы по URL из результатов поиска",
            json!({
                "url": { "type": "string", "description": "Публичный http/https URL страницы" },
                "max_chars": { "type": "integer", "description": "Максимум символов (500-12000)" }
            }),
            &["url"],
        ));
        list.push(fn_tool(
            "search_pravo_live",
            "Прямой онлайн-поиск свежих официальных актов на publication.pravo.gov.ru (ФЗ, указы, постановления Правительства и КС РФ)",
            json!({
                "query": { "type": "string", "description": "Название или реквизиты нормативного акта" },
                "limit": { "type": "integer", "description": "Максимум результатов (1-8)" }
            }),
            &["query"],
        ));
    }

    list.push(fn_tool(
        "check_citations",
        "Проверить упоминания статей кодексов РФ в тексте (действует, утратила силу или не найдена)",
        json!({
            "text": { "type": "string", "description": "Текст документа или ответа для проверки ссылок" }
        }),
        &["text"],
    ));
    list.push(fn_tool(
        "search_vaults",
        "Поиск по документам загруженных «ИИ-Архивов» (возвращает цитаты и метки [[vault:...]])",
        json!({
            "query": { "type": "string", "description": "Поисковый запрос по материалам архивов" },
            "limit": { "type": "integer", "description": "Максимум фрагментов (1-15)" }
        }),
        &["query"],
    ));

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
