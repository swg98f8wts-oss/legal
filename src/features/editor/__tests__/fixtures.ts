export const SAMPLE_DOC_JSON = JSON.stringify({
  type: "doc",
  content: [
    { type: "paragraph", attrs: { textAlign: "right" }, content: [{ type: "text", text: "Истец: {{client.name}}, ИНН {{client.inn}}" }] },
    { type: "paragraph", content: [{ type: "text", text: "На основании п. 2 ст. 395 ГК РФ, ст. 139 ГК РФ и ст. 999 ГК РФ." }] },
  ],
});

export const SAMPLE_CLIENT = {
  id: "c-1", kind: "org", name: "ООО «Альфа»", short_name: "ООО «Альфа»",
  inn: "7701234567", ogrn: "1027700123456", kpp: "770101001",
  address: "г. Москва, ул. Тверская, д. 1", phone: "+7 (495) 000-00-01",
  email: "info@alfa.ru", contact_person: "", matter_summary: "", created_at: "", updated_at: "",
};

export const SAMPLE_SETTINGS = {
  theme: "light" as const, reduced_motion: false,
  ai: { mode: "local_demo" as const, base_url: "", api_key: "", model: "" },
  lawyer: { full_name: "Иванов И.И.", status: "Адвокат", firm_name: "КА «Защита»", phone: "", email: "", address: "" },
  practice_provider: { mode: "local_sqlite" as const, base_url: "", bearer_token: "" },
};

export const SAMPLE_CITATIONS = [
  { citation: { raw: "п. 2 ст. 395 ГК РФ", start: 0, end: 18, char_start: 0, char_end: 18, code_id: "GK_RF", article_num: "395", clause_num: "2", subclause_num: null }, status: "active", article_id: "GK_RF:395", article_title: "Ответственность за неисполнение денежного обязательства" },
  { citation: { raw: "ст. 139 ГК РФ", start: 20, end: 33, char_start: 20, char_end: 33, code_id: "GK_RF", article_num: "139", clause_num: null, subclause_num: null }, status: "repealed", article_id: "GK_RF:139", article_title: "Служебная и коммерческая тайна" },
  { citation: { raw: "ст. 999 ГК РФ", start: 35, end: 48, char_start: 35, char_end: 48, code_id: "GK_RF", article_num: "999", clause_num: null, subclause_num: null }, status: "not_in_compact_db", article_id: null, article_title: null },
];

export function makeFreshDoc(overrides: Record<string, unknown> = {}) {
  return {
    id: "doc-1", title: "Исковое заявление", doc_type: "claim", client_id: null, template_id: null,
    content_json: SAMPLE_DOC_JSON, plain_text: "", claim_amount_kopecks: 50000000,
    state_duty_kopecks: 1500000, court_type: "arbitrazh", created_at: "", updated_at: "2026-12-21T10:00:00Z",
    ...overrides,
  };
}
