use super::{ClaimKind, CourtType, PartyKind, StateDutyResult};
use crate::core::AppError;

const R: i64 = 100;

/// Fixed state duty fees per NK RF arts. 333.19 and 333.21 (259-FZ of 08.08.2024).
pub(super) fn calculate_fixed_duty(
    court_type: CourtType,
    claim_kind: ClaimKind,
    party_kind: PartyKind,
) -> Result<StateDutyResult, AppError> {
    let (rub, basis, label) = match (court_type, claim_kind, party_kind) {
        (CourtType::Soyu, ClaimKind::NonProperty, PartyKind::Individual) => {
            (3_000, "пп. 3 п. 1 ст. 333.19 НК РФ", "Неимущественный иск (СОЮ, физлицо)")
        }
        (CourtType::Soyu, ClaimKind::NonProperty, PartyKind::Organization) => {
            (20_000, "пп. 3 п. 1 ст. 333.19 НК РФ", "Неимущественный иск (СОЮ, организация)")
        }
        (CourtType::Arbitrazh, ClaimKind::NonProperty, PartyKind::Individual) => {
            (15_000, "пп. 4 п. 1 ст. 333.21 НК РФ", "Неимущественный иск (Арбитраж, физлицо)")
        }
        (CourtType::Arbitrazh, ClaimKind::NonProperty, PartyKind::Organization) => {
            (50_000, "пп. 4 п. 1 ст. 333.21 НК РФ", "Неимущественный иск (Арбитраж, организация)")
        }
        (CourtType::Soyu, ClaimKind::Appeal, PartyKind::Individual) => {
            (3_000, "пп. 19 п. 1 ст. 333.19 НК РФ", "Апелляционная жалоба (СОЮ, физлицо)")
        }
        (CourtType::Soyu, ClaimKind::Appeal, PartyKind::Organization) => {
            (15_000, "пп. 19 п. 1 ст. 333.19 НК РФ", "Апелляционная жалоба (СОЮ, организация)")
        }
        (CourtType::Arbitrazh, ClaimKind::Appeal, PartyKind::Individual) => {
            (10_000, "пп. 19 п. 1 ст. 333.21 НК РФ", "Апелляционная жалоба (Арбитраж, физлицо)")
        }
        (CourtType::Arbitrazh, ClaimKind::Appeal, PartyKind::Organization) => {
            (30_000, "пп. 19 п. 1 ст. 333.21 НК РФ", "Апелляционная жалоба (Арбитраж, организация)")
        }
        (CourtType::Soyu, ClaimKind::Cassation, PartyKind::Individual) => {
            (5_000, "пп. 20 п. 1 ст. 333.19 НК РФ", "Кассационная жалоба (СОЮ, физлицо)")
        }
        (CourtType::Soyu, ClaimKind::Cassation, PartyKind::Organization) => {
            (20_000, "пп. 20 п. 1 ст. 333.19 НК РФ", "Кассационная жалоба (СОЮ, организация)")
        }
        (CourtType::Arbitrazh, ClaimKind::Cassation, PartyKind::Individual) => {
            (20_000, "пп. 20 п. 1 ст. 333.21 НК РФ", "Кассационная жалоба (Арбитраж, физлицо)")
        }
        (CourtType::Arbitrazh, ClaimKind::Cassation, PartyKind::Organization) => {
            (50_000, "пп. 20 п. 1 ст. 333.21 НК РФ", "Кассационная жалоба (Арбитраж, организация)")
        }
        (CourtType::Soyu, ClaimKind::SupremeCassation, PartyKind::Individual) => {
            (7_000, "пп. 21 п. 1 ст. 333.19 НК РФ", "Кассационная жалоба в ВС РФ (СОЮ, физлицо)")
        }
        (CourtType::Soyu, ClaimKind::SupremeCassation, PartyKind::Organization) => {
            (25_000, "пп. 21 п. 1 ст. 333.19 НК РФ", "Кассационная жалоба в ВС РФ (СОЮ, организация)")
        }
        (CourtType::Arbitrazh, ClaimKind::SupremeCassation, PartyKind::Individual) => {
            (30_000, "пп. 21 п. 1 ст. 333.21 НК РФ", "Кассационная жалоба в ВС РФ (Арбитраж, физлицо)")
        }
        (CourtType::Arbitrazh, ClaimKind::SupremeCassation, PartyKind::Organization) => {
            (80_000, "пп. 21 п. 1 ст. 333.21 НК РФ", "Кассационная жалоба в ВС РФ (Арбитраж, организация)")
        }
        (CourtType::Soyu, ClaimKind::Supervisory, PartyKind::Individual) => {
            (7_000, "пп. 22 п. 1 ст. 333.19 НК РФ", "Надзорная жалоба (СОЮ, физлицо)")
        }
        (CourtType::Soyu, ClaimKind::Supervisory, PartyKind::Organization) => {
            (25_000, "пп. 22 п. 1 ст. 333.19 НК РФ", "Надзорная жалоба (СОЮ, организация)")
        }
        (CourtType::Arbitrazh, ClaimKind::Supervisory, PartyKind::Individual) => {
            (30_000, "пп. 22 п. 1 ст. 333.21 НК РФ", "Надзорная жалоба (Арбитраж, физлицо)")
        }
        (CourtType::Arbitrazh, ClaimKind::Supervisory, PartyKind::Organization) => {
            (80_000, "пп. 22 п. 1 ст. 333.21 НК РФ", "Надзорная жалоба (Арбитраж, организация)")
        }
        (CourtType::Arbitrazh, ClaimKind::Bankruptcy, PartyKind::Individual) => {
            (10_000, "пп. 5 п. 1 ст. 333.21 НК РФ", "Заявление о банкротстве (физлицо)")
        }
        (CourtType::Arbitrazh, ClaimKind::Bankruptcy, PartyKind::Organization) => {
            (100_000, "пп. 5 п. 1 ст. 333.21 НК РФ", "Заявление о банкротстве (организация)")
        }
        (CourtType::Soyu, ClaimKind::Bankruptcy, _) => {
            return Err(AppError::Validation(
                "Дела о банкротстве подведомственны исключительно арбитражным судам".to_string(),
            ));
        }
        (_, ClaimKind::Property | ClaimKind::CourtOrder, _) => {
            return Err(AppError::Internal(
                "Property and court order fees are handled by bracket calculator".to_string(),
            ));
        }
    };

    Ok(StateDutyResult {
        duty_kopecks: rub * R,
        formula_text: format!("{label}: фиксированная пошлина {rub} ₽"),
        legal_basis: format!("{basis} (ред. 259-ФЗ от 08.08.2024)"),
    })
}
