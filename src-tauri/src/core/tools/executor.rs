use serde_json::{json, Value};

use crate::core::ai::config::WebSearchConfig;
use crate::core::ai::ChatContext;
use crate::core::tools::policy::ToolPolicy;
use crate::core::tools::read_laws::{
    tool_check_citations, tool_get_article, tool_list_templates, tool_search_laws,
    tool_search_practice,
};
use crate::core::tools::read_workspace::{
    tool_get_client, tool_list_clients, tool_list_documents, tool_read_document,
    tool_search_client_files, tool_search_vaults,
};
use crate::core::tools::web_fetch::run_fetch_webpage;
use crate::core::tools::web_search::{run_hybrid_web_search, run_search_pravo_live};
use crate::core::tools::write_tools::{
    tool_assign_document_client, tool_create_document, tool_update_document,
};
use crate::core::{
    calculate_penalty, calculate_state_duty, AppError, ClaimKind, CourtType, PartyKind,
    PenaltyMode, PenaltyRequest, StateDutyRequest,
};
use crate::db::Database;

fn rub_or_kopecks(args: &Value, kopecks_key: &str, rub_key: &str) -> Option<i64> {
    if let Some(k) = args.get(kopecks_key).and_then(Value::as_i64) {
        return Some(k);
    }
    args.get(rub_key).and_then(Value::as_f64).map(|r| (r * 100.0).round() as i64)
}

fn tool_calc_state_duty(args: &Value) -> Result<Value, AppError> {
    let court_type: CourtType = serde_json::from_value(
        args.get("court_type").cloned().unwrap_or_else(|| json!("soyu")),
    )?;
    let claim_kind: ClaimKind = serde_json::from_value(
        args.get("claim_kind").cloned().unwrap_or_else(|| json!("property")),
    )?;
    let party_kind: PartyKind = serde_json::from_value(
        args.get("party_kind").cloned().unwrap_or_else(|| json!("organization")),
    )?;
    let claim_amount_kopecks = rub_or_kopecks(args, "claim_amount_kopecks", "claim_amount");
    let is_consumer_zozpp = args
        .get("is_consumer_zozpp")
        .and_then(Value::as_bool)
        .unwrap_or(false);

    let res = calculate_state_duty(StateDutyRequest {
        court_type,
        claim_kind,
        party_kind,
        claim_amount_kopecks,
        is_consumer_zozpp,
    })?;
    Ok(serde_json::to_value(res)?)
}

fn tool_calc_penalty(db: &Database, args: &Value) -> Result<Value, AppError> {
    let mode: PenaltyMode = serde_json::from_value(
        args.get("mode").cloned().unwrap_or_else(|| json!("gk395")),
    )?;
    let principal_kopecks = rub_or_kopecks(args, "principal_kopecks", "principal")
        .ok_or_else(|| AppError::Validation("Требуется параметр principal".into()))?;
    let date_from = args
        .get("date_from")
        .and_then(Value::as_str)
        .ok_or_else(|| AppError::Validation("Требуется параметр date_from (YYYY-MM-DD)".into()))?
        .to_string();
    let date_to = args
        .get("date_to")
        .and_then(Value::as_str)
        .ok_or_else(|| AppError::Validation("Требуется параметр date_to (YYYY-MM-DD)".into()))?
        .to_string();
    let rate = args.get("rate").and_then(Value::as_f64);

    let res = calculate_penalty(
        db,
        PenaltyRequest {
            mode,
            principal_kopecks,
            date_from,
            date_to,
            rate,
        },
    )?;
    Ok(serde_json::to_value(res)?)
}

/// Unified Agent Tool Bus dispatcher shared by Local Demo Agent and external OpenAI-compatible models.
pub fn execute_tool(db: &Database, name: &str, args: Value) -> Result<Value, AppError> {
    match name {
        "search_laws" => tool_search_laws(db, &args),
        "get_article" => tool_get_article(db, &args),
        "check_citations" => tool_check_citations(db, &args),
        "search_practice" => tool_search_practice(db, &args),
        "list_clients" => tool_list_clients(db, &args),
        "get_client" => tool_get_client(db, &args),
        "list_documents" => tool_list_documents(db, &args),
        "read_document" => tool_read_document(db, &args),
        "search_client_files" => tool_search_client_files(db, &args),
        "search_vaults" => tool_search_vaults(db, &args, None),
        "list_templates" => tool_list_templates(db, &args),
        "create_document" => tool_create_document(db, &args),
        "update_document" => tool_update_document(db, &args),
        "assign_document_client" => tool_assign_document_client(db, &args),
        "calculate_state_duty" => tool_calc_state_duty(&args),
        "calculate_penalty" => tool_calc_penalty(db, &args),
        other => Err(AppError::Validation(format!("Неизвестный инструмент агента: {other}"))),
    }
}

/// Async policy-enforced Tool Bus dispatcher used by `AgentOrchestrator`.
/// Rejects disabled sources even if an LLM hallucinates a call, and enforces client vault isolation.
pub async fn execute_tool_with_policy(
    db: &Database,
    policy: &ToolPolicy,
    ctx: &ChatContext,
    web_cfg: &WebSearchConfig,
    name: &str,
    args: Value,
) -> Result<Value, AppError> {
    if !policy.is_tool_allowed(name) {
        return Err(AppError::Validation(policy.disabled_reason(name)));
    }
    match name {
        "web_search" => {
            let q = args.get("query").and_then(Value::as_str).unwrap_or("");
            let lim = args.get("limit").and_then(Value::as_u64).unwrap_or(5) as usize;
            run_hybrid_web_search(web_cfg, q, lim, ctx.deep_research, false).await
        }
        "fetch_webpage" => {
            let url = args.get("url").and_then(Value::as_str).unwrap_or("");
            let max_chars = args.get("max_chars").and_then(Value::as_u64).unwrap_or(10_000) as usize;
            run_fetch_webpage(url, max_chars).await
        }
        "search_pravo_live" => {
            let q = args.get("query").and_then(Value::as_str).unwrap_or("");
            let lim = args.get("limit").and_then(Value::as_u64).unwrap_or(5).clamp(1, 8) as usize;
            let items = run_search_pravo_live(q, lim).await?;
            Ok(json!({ "query": q, "items": items }))
        }
        "search_vaults" => tool_search_vaults(db, &args, ctx.client_id.as_deref()),
        "read_document" if !policy.use_files => {
            let requested = args.get("doc_id").and_then(Value::as_str).unwrap_or("").trim();
            if ctx.active_doc_id.as_deref() != Some(requested) {
                return Err(AppError::Validation(policy.disabled_reason(name)));
            }
            tool_read_document(db, &args)
        }
        _ => execute_tool(db, name, args),
    }
}
