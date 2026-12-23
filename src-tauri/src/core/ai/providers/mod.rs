pub mod anthropic;
pub mod anthropic_sse;
pub mod gemini;
pub mod gemini_wire;
pub mod http;
pub mod openai_compat;

use crate::core::ai::cancel::CancelRx;
use crate::core::ai::config::{AiConfig, ProviderKind};
use crate::core::ai::types::{ProviderRequest, ProviderResponse, ProviderStreamEvent};
use crate::core::AppError;

pub async fn stream_provider_round<F>(
    cfg: &AiConfig,
    req: &ProviderRequest,
    cancel_rx: CancelRx,
    emit: F,
) -> Result<ProviderResponse, AppError>
where
    F: FnMut(ProviderStreamEvent),
{
    match cfg.resolve_provider() {
        ProviderKind::OpenAiCompat => openai_compat::stream_round(cfg, req, cancel_rx, emit).await,
        ProviderKind::Anthropic => anthropic::stream_round(cfg, req, cancel_rx, emit).await,
        ProviderKind::Gemini => gemini::stream_round(cfg, req, cancel_rx, emit).await,
        ProviderKind::LocalDemo => Err(AppError::Validation(
            "Локальный режим не использует внешний провайдер".into(),
        )),
        other => Err(AppError::Validation(format!(
            "Провайдер {other:?} ещё не подключён"
        ))),
    }
}

pub async fn complete_provider_once(
    cfg: &AiConfig,
    req: &ProviderRequest,
    cancel_rx: CancelRx,
) -> Result<ProviderResponse, AppError> {
    let mut non_stream = req.clone();
    non_stream.stream = false;
    stream_provider_round(cfg, &non_stream, cancel_rx, |_| {}).await
}

pub async fn test_provider_connection(cfg: &AiConfig) -> Result<String, AppError> {
    match cfg.resolve_provider() {
        ProviderKind::LocalDemo => Ok("Локальный офлайн-режим активен (интернет и API-ключ не требуются)".into()),
        ProviderKind::OpenAiCompat => openai_compat::test_connection(cfg).await,
        ProviderKind::Anthropic => anthropic::test_connection(cfg).await,
        ProviderKind::Gemini => gemini::test_connection(cfg).await,
        other => Err(AppError::Validation(format!(
            "Проверка провайдера {other:?} ещё не подключена"
        ))),
    }
}
