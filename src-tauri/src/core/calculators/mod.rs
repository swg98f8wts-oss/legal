mod penalty;
mod state_duty;
mod state_duty_fixed;

#[cfg(test)]
mod tests;

use serde::{Deserialize, Serialize};

use crate::core::AppError;

pub use penalty::calculate_penalty;
pub use state_duty::calculate_state_duty;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CourtType {
    Soyu,
    Arbitrazh,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ClaimKind {
    Property,
    NonProperty,
    CourtOrder,
    Appeal,
    Cassation,
    SupremeCassation,
    Supervisory,
    Bankruptcy,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PartyKind {
    Individual,
    Organization,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StateDutyRequest {
    pub court_type: CourtType,
    pub claim_kind: ClaimKind,
    pub party_kind: PartyKind,
    pub claim_amount_kopecks: Option<i64>,
    #[serde(default)]
    pub is_consumer_zozpp: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StateDutyResult {
    pub duty_kopecks: i64,
    pub formula_text: String,
    pub legal_basis: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PenaltyMode {
    Gk395,
    DailyPercent,
    KeyRateFraction,
    #[serde(rename = "zozpp_1pct")]
    Zozpp1pct,
    #[serde(rename = "zozpp_3pct")]
    Zozpp3pct,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PenaltyRequest {
    pub mode: PenaltyMode,
    pub principal_kopecks: i64,
    pub date_from: String,
    pub date_to: String,
    pub rate: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PenaltyPeriodRow {
    pub from: String,
    pub to: String,
    pub days: i64,
    pub year_days: i64,
    pub rate_percent: f64,
    pub amount_kopecks: i64,
    pub formula: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PenaltyResult {
    pub total_kopecks: i64,
    pub total_days: i64,
    pub periods: Vec<PenaltyPeriodRow>,
    pub legal_basis: String,
}

pub(super) fn div_half_up(num: i128, den: i128) -> Result<i128, AppError> {
    if den <= 0 {
        return Err(AppError::Validation("Знаменатель расчёта должен быть больше 0".to_string()));
    }
    num.checked_add(den / 2).map(|v| v / den).ok_or_else(overflow_err)
}

pub(super) fn to_i64(val: i128) -> Result<i64, AppError> {
    i64::try_from(val).map_err(|_| overflow_err())
}

pub(super) fn overflow_err() -> AppError {
    AppError::Validation("Переполнение при выполнении расчёта".to_string())
}

pub(super) fn fmt_rub(kop: i128) -> String {
    let rub = kop / 100;
    let rem = (kop % 100).abs();
    if rem == 0 {
        format!("{rub} ₽")
    } else {
        format!("{rub},{rem:02} ₽")
    }
}
