use chrono::{Datelike, Duration, NaiveDate};

use super::{div_half_up, fmt_rub, overflow_err, to_i64, PenaltyMode, PenaltyPeriodRow, PenaltyRequest, PenaltyResult};
use crate::core::AppError;
use crate::db::Database;

pub fn calculate_penalty(db: &Database, req: PenaltyRequest) -> Result<PenaltyResult, AppError> {
    if req.principal_kopecks <= 0 {
        return Err(AppError::Validation("Сумма долга должна быть больше 0 ₽".to_string()));
    }
    let start = parse_date(&req.date_from)?;
    let end = parse_date(&req.date_to)?;
    if end < start {
        return Err(AppError::Validation("Дата окончания не может быть раньше даты начала".to_string()));
    }

    let principal = i128::from(req.principal_kopecks);
    match req.mode {
        PenaltyMode::Gk395 => calc_key_rate_based(db, principal, start, end, None),
        PenaltyMode::KeyRateFraction => {
            let denom = req.rate.unwrap_or(300.0);
            let denom_x100 = (denom * 100.0).round() as i128;
            if !denom.is_finite() || denom <= 0.0 || denom_x100 <= 0 {
                return Err(AppError::Validation("Знаменатель доли ключевой ставки должен быть ≥ 0.01".to_string()));
            }
            calc_key_rate_based(db, principal, start, end, Some((denom, denom_x100)))
        }
        PenaltyMode::DailyPercent => {
            let rate = req.rate.ok_or_else(|| {
                AppError::Validation("Для договорной неустойки укажите дневную ставку (%)".to_string())
            })?;
            if !rate.is_finite() || rate <= 0.0 {
                return Err(AppError::Validation("Дневная ставка неустойки должна быть больше 0%".to_string()));
            }
            calc_flat_daily(principal, start, end, rate, "ст. 330 ГК РФ (договорная неустойка)")
        }
        PenaltyMode::Zozpp1pct => {
            calc_flat_daily(principal, start, end, 1.0, "п. 1 ст. 23 Закона о защите прав потребителей (1%/день)")
        }
        PenaltyMode::Zozpp3pct => {
            calc_flat_daily(principal, start, end, 3.0, "п. 5 ст. 28 Закона о защите прав потребителей (3%/день)")
        }
    }
}

fn calc_flat_daily(
    principal: i128,
    start: NaiveDate,
    end: NaiveDate,
    daily_rate_pct: f64,
    legal_basis: &str,
) -> Result<PenaltyResult, AppError> {
    let days = (end - start).num_days() + 1;
    let rate_ppm = (daily_rate_pct * 10_000.0).round() as i128;
    let num = principal.checked_mul(i128::from(days)).and_then(|v| v.checked_mul(rate_ppm)).ok_or_else(overflow_err)?;
    let amount_i64 = to_i64(div_half_up(num, 1_000_000)?)?;
    let row = PenaltyPeriodRow {
        from: start.format("%Y-%m-%d").to_string(),
        to: end.format("%Y-%m-%d").to_string(),
        days,
        year_days: year_days(start.year()),
        rate_percent: daily_rate_pct,
        amount_kopecks: amount_i64,
        formula: format!("{} × {} дн. × {}%", fmt_rub(principal), days, daily_rate_pct),
    };
    Ok(PenaltyResult { total_kopecks: amount_i64, total_days: days, periods: vec![row], legal_basis: legal_basis.to_string() })
}

fn calc_key_rate_based(
    db: &Database,
    principal: i128,
    start: NaiveDate,
    end: NaiveDate,
    fraction: Option<(f64, i128)>,
) -> Result<PenaltyResult, AppError> {
    let rates = load_key_rates(db)?;
    let mut splits: Vec<NaiveDate> = rates.iter().map(|(d, _)| *d).filter(|d| *d > start && *d <= end).collect();
    for year in (start.year() + 1)..=end.year() {
        if let Some(jan1) = NaiveDate::from_ymd_opt(year, 1, 1).filter(|d| *d > start && *d <= end) {
            splits.push(jan1);
        }
    }
    splits.sort_unstable();
    splits.dedup();

    let (mut periods, mut total_kop, mut total_days, mut cur) = (Vec::with_capacity(splits.len() + 1), 0_i128, 0_i64, start);

    for idx in 0..=splits.len() {
        let seg_end = if idx < splits.len() { splits[idx] - Duration::days(1) } else { end };
        if seg_end < cur { continue; }
        let rate_pct = rates.iter().rfind(|(d, _)| *d <= cur).map(|(_, r)| *r).ok_or_else(|| {
            AppError::Validation(format!("Нет ключевой ставки ЦБ РФ на дату {}", cur.format("%Y-%m-%d")))
        })?;
        let (days, y_days) = ((seg_end - cur).num_days() + 1, year_days(cur.year()));
        let rate_bp = (rate_pct * 100.0).round() as i128;
        let num = principal.checked_mul(i128::from(days)).and_then(|v| v.checked_mul(rate_bp)).ok_or_else(overflow_err)?;

        let (amount, formula) = match fraction {
            None => {
                let den = 10_000_i128.checked_mul(i128::from(y_days)).ok_or_else(overflow_err)?;
                (div_half_up(num, den)?, format!("{} × {} / {} × {}%", fmt_rub(principal), days, y_days, rate_pct))
            }
            Some((denom, denom_x100)) => {
                let den = 100_i128.checked_mul(denom_x100).ok_or_else(overflow_err)?;
                (div_half_up(num, den)?, format!("{} × {} дн. × 1/{} × {}%", fmt_rub(principal), days, denom, rate_pct))
            }
        };

        total_kop = total_kop.checked_add(amount).ok_or_else(overflow_err)?;
        total_days += days;
        periods.push(PenaltyPeriodRow {
            from: cur.format("%Y-%m-%d").to_string(),
            to: seg_end.format("%Y-%m-%d").to_string(),
            days, year_days: y_days, rate_percent: rate_pct, amount_kopecks: to_i64(amount)?, formula,
        });
        if idx < splits.len() { cur = splits[idx]; }
    }

    let basis = match fraction {
        None => "ст. 395 ГК РФ (ключевая ставка ЦБ РФ)".to_string(),
        Some((d, _)) => format!("Неустойка 1/{d} ключевой ставки ЦБ РФ за день просрочки"),
    };
    Ok(PenaltyResult { total_kopecks: to_i64(total_kop)?, total_days, periods, legal_basis: basis })
}

fn load_key_rates(db: &Database) -> Result<Vec<(NaiveDate, f64)>, AppError> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare("SELECT effective_from, rate_percent FROM key_rates ORDER BY effective_from ASC")?;
        let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, f64>(1)?)))?;
        rows.map(|item| {
            let (date_str, rate) = item?;
            Ok((parse_date(&date_str)?, rate))
        })
        .collect()
    })
}

fn parse_date(s: &str) -> Result<NaiveDate, AppError> {
    NaiveDate::parse_from_str(s, "%Y-%m-%d")
        .map_err(|_| AppError::Validation(format!("Некорректный формат даты '{s}' (ожидается YYYY-MM-DD)")))
}

fn year_days(year: i32) -> i64 {
    if (year % 4 == 0 && year % 100 != 0) || year % 400 == 0 { 366 } else { 365 }
}
