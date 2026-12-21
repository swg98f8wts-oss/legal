export type CourtType = "soyu" | "arbitrazh";

export type ClaimKind =
  | "property"
  | "non_property"
  | "court_order"
  | "appeal"
  | "cassation"
  | "supreme_cassation"
  | "supervisory"
  | "bankruptcy";

export type PartyKind = "individual" | "organization";

export interface StateDutyRequest {
  court_type: CourtType;
  claim_kind: ClaimKind;
  party_kind: PartyKind;
  claim_amount_kopecks?: number | null;
  is_consumer_zozpp?: boolean;
}

export interface StateDutyResult {
  duty_kopecks: number;
  formula_text: string;
  legal_basis: string;
}

export type PenaltyMode =
  | "gk395"
  | "daily_percent"
  | "key_rate_fraction"
  | "zozpp_1pct"
  | "zozpp_3pct";

export interface PenaltyRequest {
  mode: PenaltyMode;
  principal_kopecks: number;
  date_from: string;
  date_to: string;
  rate?: number | null;
}

export interface PenaltyPeriodRow {
  from: string;
  to: string;
  days: number;
  year_days: number;
  rate_percent: number;
  amount_kopecks: number;
  formula: string;
}

export interface PenaltyResult {
  total_kopecks: number;
  total_days: number;
  periods: PenaltyPeriodRow[];
  legal_basis: string;
}
