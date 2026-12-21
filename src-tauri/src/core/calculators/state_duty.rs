use super::state_duty_fixed::calculate_fixed_duty;
use super::{fmt_rub, overflow_err, to_i64, ClaimKind, CourtType, StateDutyRequest, StateDutyResult};
use crate::core::AppError;

const R: i128 = 100;
const ZOZPP_THRESHOLD_KOP: i128 = 1_000_000 * R;
const SOYU_CAP_KOP: i128 = 900_000 * R;
const ARB_CAP_KOP: i128 = 10_000_000 * R;
const SOYU_ORDER_MIN_KOP: i128 = 2_000 * R;
const ARB_ORDER_MIN_KOP: i128 = 8_000 * R;

struct Bracket {
    upper_rub: i128,
    base_rub: i128,
    threshold_rub: i128,
    rate_bp: i128,
    rate_label: &'static str,
}

const SOYU_BRACKETS: &[Bracket] = &[
    Bracket { upper_rub: 100_000, base_rub: 4_000, threshold_rub: 0, rate_bp: 0, rate_label: "0%" },
    Bracket { upper_rub: 300_000, base_rub: 4_000, threshold_rub: 100_000, rate_bp: 300, rate_label: "3%" },
    Bracket { upper_rub: 500_000, base_rub: 10_000, threshold_rub: 300_000, rate_bp: 250, rate_label: "2,5%" },
    Bracket { upper_rub: 1_000_000, base_rub: 15_000, threshold_rub: 500_000, rate_bp: 200, rate_label: "2%" },
    Bracket { upper_rub: 3_000_000, base_rub: 25_000, threshold_rub: 1_000_000, rate_bp: 100, rate_label: "1%" },
    Bracket { upper_rub: 8_000_000, base_rub: 45_000, threshold_rub: 3_000_000, rate_bp: 70, rate_label: "0,7%" },
    Bracket { upper_rub: 24_000_000, base_rub: 80_000, threshold_rub: 8_000_000, rate_bp: 35, rate_label: "0,35%" },
    Bracket { upper_rub: 50_000_000, base_rub: 136_000, threshold_rub: 24_000_000, rate_bp: 30, rate_label: "0,3%" },
    Bracket { upper_rub: 100_000_000, base_rub: 214_000, threshold_rub: 50_000_000, rate_bp: 20, rate_label: "0,2%" },
    Bracket { upper_rub: i128::MAX / R, base_rub: 314_000, threshold_rub: 100_000_000, rate_bp: 15, rate_label: "0,15%" },
];

const ARB_BRACKETS: &[Bracket] = &[
    Bracket { upper_rub: 100_000, base_rub: 10_000, threshold_rub: 0, rate_bp: 0, rate_label: "0%" },
    Bracket { upper_rub: 1_000_000, base_rub: 10_000, threshold_rub: 100_000, rate_bp: 500, rate_label: "5%" },
    Bracket { upper_rub: 10_000_000, base_rub: 55_000, threshold_rub: 1_000_000, rate_bp: 300, rate_label: "3%" },
    Bracket { upper_rub: 50_000_000, base_rub: 325_000, threshold_rub: 10_000_000, rate_bp: 100, rate_label: "1%" },
    Bracket { upper_rub: i128::MAX / R, base_rub: 725_000, threshold_rub: 50_000_000, rate_bp: 50, rate_label: "0,5%" },
];

pub fn calculate_state_duty(req: StateDutyRequest) -> Result<StateDutyResult, AppError> {
    match req.claim_kind {
        ClaimKind::Property => calculate_property_duty(req.court_type, req.claim_amount_kopecks, req.is_consumer_zozpp),
        ClaimKind::CourtOrder => calculate_court_order_duty(req.court_type, req.claim_amount_kopecks),
        _ => calculate_fixed_duty(req.court_type, req.claim_kind, req.party_kind),
    }
}

fn require_positive_amount(amount: Option<i64>) -> Result<i128, AppError> {
    match amount {
        Some(v) if v > 0 => Ok(i128::from(v)),
        _ => Err(AppError::Validation("Цена иска должна быть положительной суммой (больше 0 ₽)".to_string())),
    }
}

fn calculate_property_duty(court_type: CourtType, amount: Option<i64>, is_zozpp: bool) -> Result<StateDutyResult, AppError> {
    let claim_kop = require_positive_amount(amount)?;
    if is_zozpp {
        if claim_kop <= ZOZPP_THRESHOLD_KOP {
            return Ok(StateDutyResult {
                duty_kopecks: 0,
                formula_text: format!("Освобождение по ЗоЗПП: цена иска {} ≤ 1 000 000 ₽ → 0 ₽", fmt_rub(claim_kop)),
                legal_basis: "пп. 4 п. 2, п. 3 ст. 333.36 НК РФ".to_string(),
            });
        }
        let excess_kop = claim_kop - ZOZPP_THRESHOLD_KOP;
        let (duty_kop, inner_formula, inner_basis) = compute_brackets(court_type, excess_kop)?;
        return Ok(StateDutyResult {
            duty_kopecks: to_i64(duty_kop)?,
            formula_text: format!("ЗоЗПП (превышение свыше 1 000 000 ₽: {}): {inner_formula}", fmt_rub(excess_kop)),
            legal_basis: format!("п. 3 ст. 333.36 НК РФ; {inner_basis}"),
        });
    }
    let (duty_kop, formula_text, legal_basis) = compute_brackets(court_type, claim_kop)?;
    Ok(StateDutyResult { duty_kopecks: to_i64(duty_kop)?, formula_text, legal_basis })
}

fn calculate_court_order_duty(court_type: CourtType, amount: Option<i64>) -> Result<StateDutyResult, AppError> {
    let claim_kop = require_positive_amount(amount)?;
    let (prop_kop, _, _) = compute_brackets(court_type, claim_kop)?;
    let half_kop = round_full_rubles((prop_kop + 1) / 2)?;
    let (min_kop, basis) = match court_type {
        CourtType::Soyu => (SOYU_ORDER_MIN_KOP, "пп. 2 п. 1 ст. 333.19 НК РФ (ред. 259-ФЗ)"),
        CourtType::Arbitrazh => (ARB_ORDER_MIN_KOP, "пп. 4.1 п. 1 ст. 333.21 НК РФ (ред. 259-ФЗ)"),
    };
    let duty_kop = half_kop.max(min_kop);
    let formula_text = format!(
        "Судебный приказ: max(50% от {}, мин. {}) = {}",
        fmt_rub(prop_kop), fmt_rub(min_kop), fmt_rub(duty_kop)
    );
    Ok(StateDutyResult { duty_kopecks: to_i64(duty_kop)?, formula_text, legal_basis: basis.to_string() })
}

fn compute_brackets(court_type: CourtType, amount_kop: i128) -> Result<(i128, String, String), AppError> {
    let (brackets, cap_kop, basis) = match court_type {
        CourtType::Soyu => (SOYU_BRACKETS, SOYU_CAP_KOP, "пп. 1 п. 1 ст. 333.19 НК РФ (ред. 259-ФЗ)"),
        CourtType::Arbitrazh => (ARB_BRACKETS, ARB_CAP_KOP, "пп. 1 п. 1 ст. 333.21 НК РФ (ред. 259-ФЗ)"),
    };
    let b = brackets
        .iter()
        .find(|br| amount_kop <= br.upper_rub.saturating_mul(R))
        .ok_or_else(|| AppError::Validation("Сумма иска превышает допустимый диапазон".to_string()))?;

    let base_kop = b.base_rub.checked_mul(R).ok_or_else(overflow_err)?;
    let raw_kop = if b.rate_bp == 0 {
        base_kop
    } else {
        let thresh_kop = b.threshold_rub.checked_mul(R).ok_or_else(overflow_err)?;
        let var_kop = (amount_kop - thresh_kop)
            .checked_mul(b.rate_bp)
            .and_then(|v| v.checked_add(5_000))
            .map(|v| v / 10_000)
            .ok_or_else(overflow_err)?;
        base_kop.checked_add(var_kop).ok_or_else(overflow_err)?
    };

    let rounded_kop = round_full_rubles(raw_kop)?;
    let final_kop = rounded_kop.min(cap_kop);
    let formula = if b.rate_bp == 0 {
        format!("Фиксированная ставка {} (до {} ₽)", fmt_rub(final_kop), b.upper_rub)
    } else if rounded_kop > cap_kop {
        format!("{} + {} свыше {} ₽ → ограничено максимумом {}", fmt_rub(base_kop), b.rate_label, b.threshold_rub, fmt_rub(cap_kop))
    } else {
        format!("{} + {} свыше {} ₽ = {}", fmt_rub(base_kop), b.rate_label, b.threshold_rub, fmt_rub(final_kop))
    };
    Ok((final_kop, formula, basis.to_string()))
}

/// NK RF art. 52 p. 6: round state duty to full rubles (< 50 kop discarded, >= 50 kop rounded up).
fn round_full_rubles(kop: i128) -> Result<i128, AppError> {
    let rubles = kop.checked_add(50).ok_or_else(overflow_err)? / R;
    rubles.checked_mul(R).ok_or_else(overflow_err)
}
