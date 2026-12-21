use super::*;
use crate::core::AppError;
use crate::db::{seed::seed_if_empty, Database};

const R: i64 = 100;

fn prop_req(court_type: CourtType, rub: i64, zozpp: bool) -> StateDutyRequest {
    StateDutyRequest { court_type, claim_kind: ClaimKind::Property, party_kind: PartyKind::Individual, claim_amount_kopecks: Some(rub * R), is_consumer_zozpp: zozpp }
}
fn order_req(court_type: CourtType, rub: i64) -> StateDutyRequest {
    StateDutyRequest { court_type, claim_kind: ClaimKind::CourtOrder, party_kind: PartyKind::Individual, claim_amount_kopecks: Some(rub * R), is_consumer_zozpp: false }
}
fn fixed_req(court_type: CourtType, claim_kind: ClaimKind, party_kind: PartyKind) -> StateDutyRequest {
    StateDutyRequest { court_type, claim_kind, party_kind, claim_amount_kopecks: None, is_consumer_zozpp: false }
}

#[test]
fn test_soyu_property_259fz_all_brackets() {
    let cases = [
        (50_000, 4_000), (200_000, 7_000), (400_000, 12_500), (800_000, 21_000),
        (2_000_000, 35_000), (5_000_000, 59_000), (10_000_000, 87_000),
        (30_000_000, 154_000), (60_000_000, 234_000), (1_000_000_000, 900_000),
    ];
    for (claim_rub, expected_rub) in cases {
        let res = calculate_state_duty(prop_req(CourtType::Soyu, claim_rub, false)).unwrap();
        assert_eq!(res.duty_kopecks, expected_rub * R, "SOYU claim={claim_rub}");
        assert!(!res.formula_text.is_empty());
        assert!(res.legal_basis.contains("333.19"));
    }
}

#[test]
fn test_arbitrazh_property_259fz_brackets() {
    let cases = [
        (50_000, 10_000), (500_000, 30_000), (5_000_000, 175_000),
        (10_000_000, 325_000), (3_000_000_000, 10_000_000),
    ];
    for (claim_rub, expected_rub) in cases {
        let res = calculate_state_duty(prop_req(CourtType::Arbitrazh, claim_rub, false)).unwrap();
        assert_eq!(res.duty_kopecks, expected_rub * R, "ARB claim={claim_rub}");
        assert!(res.legal_basis.contains("333.21"));
    }
}

#[test]
fn test_zozpp_exemption_and_validation() {
    let exempt = calculate_state_duty(prop_req(CourtType::Soyu, 1_000_000, true)).unwrap();
    assert_eq!(exempt.duty_kopecks, 0);
    assert!(exempt.legal_basis.contains("333.36"));

    let excess = calculate_state_duty(prop_req(CourtType::Soyu, 1_500_000, true)).unwrap();
    assert_eq!(excess.duty_kopecks, 15_000 * R);
    assert!(excess.legal_basis.contains("333.36"));

    for bad in [0, -100] {
        let err = calculate_state_duty(prop_req(CourtType::Soyu, bad, false)).unwrap_err();
        assert!(matches!(err, AppError::Validation(_)));
    }
}

#[test]
fn test_non_property_orders_appeals_bankruptcy() {
    let fixed_cases = [
        (CourtType::Soyu, ClaimKind::NonProperty, PartyKind::Individual, 3_000),
        (CourtType::Soyu, ClaimKind::NonProperty, PartyKind::Organization, 20_000),
        (CourtType::Arbitrazh, ClaimKind::NonProperty, PartyKind::Individual, 15_000),
        (CourtType::Arbitrazh, ClaimKind::NonProperty, PartyKind::Organization, 50_000),
        (CourtType::Soyu, ClaimKind::Appeal, PartyKind::Individual, 3_000),
        (CourtType::Soyu, ClaimKind::Appeal, PartyKind::Organization, 15_000),
        (CourtType::Arbitrazh, ClaimKind::Appeal, PartyKind::Individual, 10_000),
        (CourtType::Arbitrazh, ClaimKind::Appeal, PartyKind::Organization, 30_000),
        (CourtType::Soyu, ClaimKind::Cassation, PartyKind::Individual, 5_000),
        (CourtType::Arbitrazh, ClaimKind::Cassation, PartyKind::Organization, 50_000),
        (CourtType::Arbitrazh, ClaimKind::Bankruptcy, PartyKind::Individual, 10_000),
        (CourtType::Arbitrazh, ClaimKind::Bankruptcy, PartyKind::Organization, 100_000),
    ];
    for (court, kind, party, expected_rub) in fixed_cases {
        let res = calculate_state_duty(fixed_req(court, kind, party)).unwrap();
        assert_eq!(res.duty_kopecks, expected_rub * R);
    }

    assert_eq!(calculate_state_duty(order_req(CourtType::Soyu, 50_000)).unwrap().duty_kopecks, 2_000 * R);
    assert_eq!(calculate_state_duty(order_req(CourtType::Arbitrazh, 50_000)).unwrap().duty_kopecks, 8_000 * R);
    assert_eq!(calculate_state_duty(order_req(CourtType::Arbitrazh, 500_000)).unwrap().duty_kopecks, 15_000 * R);
}

#[test]
fn test_penalty_gk395_and_contractual() {
    let db = Database::open_in_memory().unwrap();
    seed_if_empty(&db).unwrap();

    // 2024-10-25..2025-01-05 crosses 2024-10-28 (19% -> 21%) AND 2024 (366) -> 2025 (365)
    let gk = calculate_penalty(&db, PenaltyRequest {
        mode: PenaltyMode::Gk395, principal_kopecks: 1_000_000 * R,
        date_from: "2024-10-25".into(), date_to: "2025-01-05".into(), rate: None,
    }).unwrap();
    assert_eq!(gk.periods.len(), 3);
    assert_eq!((gk.periods[0].days, gk.periods[0].year_days, gk.periods[0].rate_percent), (3, 366, 19.0));
    assert_eq!((gk.periods[1].days, gk.periods[1].year_days, gk.periods[1].rate_percent), (65, 366, 21.0));
    assert_eq!((gk.periods[2].days, gk.periods[2].year_days, gk.periods[2].rate_percent), (5, 365, 21.0));
    assert_eq!(gk.total_days, 73);
    assert_eq!(gk.total_kopecks, 155_738 + 3_729_508 + 287_671);

    let daily = calculate_penalty(&db, PenaltyRequest {
        mode: PenaltyMode::DailyPercent, principal_kopecks: 100_000 * R,
        date_from: "2025-01-01".into(), date_to: "2025-01-10".into(), rate: Some(0.1),
    }).unwrap();
    assert_eq!(daily.total_kopecks, 1_000 * R);

    let z1 = calculate_penalty(&db, PenaltyRequest {
        mode: PenaltyMode::Zozpp1pct, principal_kopecks: 50_000 * R,
        date_from: "2025-01-01".into(), date_to: "2025-01-10".into(), rate: None,
    }).unwrap();
    assert_eq!(z1.total_kopecks, 5_000 * R);

    let z3 = calculate_penalty(&db, PenaltyRequest {
        mode: PenaltyMode::Zozpp3pct, principal_kopecks: 50_000 * R,
        date_from: "2025-01-01".into(), date_to: "2025-01-10".into(), rate: None,
    }).unwrap();
    assert_eq!(z3.total_kopecks, 15_000 * R);

    // 2024-09-16..2024-09-25: 10 days @ 19% * 1/300 on 300_000 ₽ = 1_900 ₽
    let frac = calculate_penalty(&db, PenaltyRequest {
        mode: PenaltyMode::KeyRateFraction, principal_kopecks: 300_000 * R,
        date_from: "2024-09-16".into(), date_to: "2024-09-25".into(), rate: Some(300.0),
    }).unwrap();
    assert_eq!(frac.total_kopecks, 1_900 * R);

    let tiny = calculate_penalty(&db, PenaltyRequest {
        mode: PenaltyMode::KeyRateFraction, principal_kopecks: 300_000 * R,
        date_from: "2024-09-16".into(), date_to: "2024-09-25".into(), rate: Some(0.001),
    }).unwrap_err();
    assert!(matches!(tiny, AppError::Validation(_)));

    let modes = [
        (PenaltyMode::Gk395, "\"gk395\""), (PenaltyMode::DailyPercent, "\"daily_percent\""),
        (PenaltyMode::KeyRateFraction, "\"key_rate_fraction\""), (PenaltyMode::Zozpp1pct, "\"zozpp_1pct\""),
        (PenaltyMode::Zozpp3pct, "\"zozpp_3pct\""),
    ];
    for (m, w) in modes {
        assert_eq!(serde_json::to_string(&m).unwrap(), w);
        assert_eq!(serde_json::from_str::<PenaltyMode>(w).unwrap(), m);
    }
}
