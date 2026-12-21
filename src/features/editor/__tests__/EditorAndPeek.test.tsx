import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDocument: vi.fn(),
  saveDocument: vi.fn(),
  assignDocumentClient: vi.fn(),
  listClients: vi.fn(),
  getSettings: vi.fn(),
  getArticle: vi.fn(),
  searchPractice: vi.fn(),
  checkDocumentCitations: vi.fn(),
  calculateStateDuty: vi.fn(),
  calculatePenalty: vi.fn(),
  exportDocx: vi.fn(),
  importDocx: vi.fn(),
  listDocuments: vi.fn(),
  listChatThreads: vi.fn(),
  dialogOpen: vi.fn(),
  dialogSave: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: mocks.dialogOpen, save: mocks.dialogSave }));
vi.mock("@/lib/ipc", () => ({ ipc: mocks }));

import { LawPeekPanel } from "@/components/law-peek/LawPeekPanel";
import { CalculatorPopover } from "@/features/editor/CalculatorPopover";
import { DocumentEditor } from "@/features/editor/DocumentEditor";
import { applyAutoHeader, upsertHeaderDutyLines } from "@/features/editor/AutoHeaderHelper";
import { useAppStore } from "@/store/useAppStore";

const SAMPLE_DOC_JSON = JSON.stringify({
  type: "doc",
  content: [
    { type: "paragraph", attrs: { textAlign: "right" }, content: [{ type: "text", text: "Истец: {{client.name}}, ИНН {{client.inn}}" }] },
    { type: "paragraph", content: [{ type: "text", text: "На основании п. 2 ст. 395 ГК РФ, ст. 139 ГК РФ и ст. 999 ГК РФ." }] },
  ],
});

const SAMPLE_CLIENT = {
  id: "c-1", kind: "org", name: "ООО «Альфа»", short_name: "ООО «Альфа»",
  inn: "7701234567", ogrn: "1027700123456", kpp: "770101001",
  address: "г. Москва, ул. Тверская, д. 1", phone: "+7 (495) 000-00-01",
  email: "info@alfa.ru", contact_person: "", matter_summary: "", created_at: "", updated_at: "",
};

describe("Editor, Ctrl+Click Law Peek, Calculators & Auto-Header", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ activeRoute: "editor", activeDocId: "doc-1", lawPeek: null, editorInsertText: null });
    mocks.listDocuments.mockResolvedValue([]);
    mocks.listChatThreads.mockResolvedValue([]);
    mocks.listClients.mockResolvedValue([SAMPLE_CLIENT]);
    mocks.getSettings.mockResolvedValue({
      theme: "light", reduced_motion: false,
      ai: { mode: "local_demo", base_url: "", api_key: "", model: "" },
      lawyer: { full_name: "Иванов И.И.", status: "Адвокат", firm_name: "КА «Защита»", phone: "", email: "", address: "" },
      practice_provider: { mode: "local_sqlite", base_url: "", bearer_token: "" },
    });
    mocks.getDocument.mockResolvedValue({
      id: "doc-1", title: "Исковое заявление", doc_type: "claim", client_id: null, template_id: null,
      content_json: SAMPLE_DOC_JSON, plain_text: "", claim_amount_kopecks: null,
      state_duty_kopecks: null, court_type: null, created_at: "", updated_at: "2026-12-21T10:00:00Z",
    });
    mocks.saveDocument.mockImplementation(async (payload) => ({
      id: payload.id ?? "doc-1", title: payload.title, doc_type: payload.doc_type,
      client_id: payload.client_id ?? null, template_id: null, content_json: payload.content_json,
      plain_text: "", claim_amount_kopecks: payload.claim_amount_kopecks ?? null,
      state_duty_kopecks: payload.state_duty_kopecks ?? null, court_type: payload.court_type ?? null,
      created_at: "", updated_at: "2026-12-21T10:01:00Z",
    }));
    mocks.assignDocumentClient.mockResolvedValue({ id: "doc-1", client_id: "c-1" });
    mocks.checkDocumentCitations.mockResolvedValue([
      { citation: { raw: "п. 2 ст. 395 ГК РФ", start: 0, end: 18, char_start: 0, char_end: 18, code_id: "GK_RF", article_num: "395", clause_num: "2", subclause_num: null }, status: "active", article_id: "GK_RF:395", article_title: "Ответственность за неисполнение денежного обязательства" },
      { citation: { raw: "ст. 139 ГК РФ", start: 20, end: 33, char_start: 20, char_end: 33, code_id: "GK_RF", article_num: "139", clause_num: null, subclause_num: null }, status: "repealed", article_id: "GK_RF:139", article_title: "Служебная и коммерческая тайна" },
      { citation: { raw: "ст. 999 ГК РФ", start: 35, end: 48, char_start: 35, char_end: 48, code_id: "GK_RF", article_num: "999", clause_num: null, subclause_num: null }, status: "not_in_compact_db", article_id: null, article_title: null },
    ]);
  });

  afterEach(() => cleanup());

  it("decorates 'п. 2 ст. 395 ГК РФ' and Ctrl+Click opens LawPeek with exact ref; renders 3 citation statuses and updates header", async () => {
    render(<DocumentEditor />);
    const citationEl = await screen.findByText("п. 2 ст. 395 ГК РФ");
    expect(citationEl.className).toContain("legal-citation");
    fireEvent.click(citationEl, { ctrlKey: true });
    expect(useAppStore.getState().lawPeek).toEqual({ codeId: "GK_RF", articleNum: "395", clauseNum: "2" });

    fireEvent.click(await screen.findByRole("button", { name: /Ссылки:\s*3/i }));
    expect(screen.getByText("Действует")).toBeTruthy();
    expect(screen.getByText("Утратила силу")).toBeTruthy();
    expect(screen.getByText("Нет в компактной базе")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Доверитель документа"), { target: { value: "c-1" } });
    fireEvent.change(screen.getByLabelText("Роль стороны"), { target: { value: "Ответчик" } });
    fireEvent.click(screen.getByRole("button", { name: /Обновить шапку/i }));
    await waitFor(() => expect(document.body.textContent).toContain("ООО «Альфа»"));
    expect(document.body.textContent).not.toContain("{{client.name}}");
    expect(document.body.textContent).toContain("Ответчик:");
  });

  it("renders LawPeekPanel with highlighted clause 2, Вставить цитату, and Практика tab filtered to article", async () => {
    const insertSpy = vi.fn();
    useAppStore.setState({ lawPeek: { codeId: "GK_RF", articleNum: "395", clauseNum: "2" }, editorInsertText: insertSpy });
    mocks.getArticle.mockResolvedValue({
      id: "GK_RF:395", code_id: "GK_RF", short_code: "ГК РФ", code_title: "Гражданский кодекс РФ",
      section_title: "", chapter_title: "", article_num: "395", title: "Ответственность за неисполнение денежного обязательства",
      status: "active", body_text: "", highlight_clause: "2",
      clauses: [
        { clause_num: "1", text: "В случаях неправомерного удержания денежных средств..." },
        { clause_num: "2", text: "Если убытки, причиненные кредитору неправомерным пользованием..." },
      ],
    });
    mocks.searchPractice.mockResolvedValue([
      { id: "p-1", case_number: "Постановление Пленума ВС РФ № 7", court_name: "Верховный Суд РФ", court_level: "VS", decision_date: "2016-03-24", category: "civil", title: "О применении ст. 395 ГК РФ", summary: "", legal_position: "Проценты начисляются по день фактической уплаты.", full_text: "", cited_articles: ["GK_RF:395"], source: "local" },
    ]);

    render(<LawPeekPanel />);
    const clauseTwo = await screen.findByText(/Если убытки, причиненные кредитору/i);
    expect(clauseTwo.closest("[data-highlighted]")?.getAttribute("data-highlighted")).toBe("true");
    expect(mocks.searchPractice).toHaveBeenCalledWith({ article: "GK_RF:395", limit: 10 });

    fireEvent.click(screen.getByRole("button", { name: "Вставить цитату" }));
    expect(insertSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Практика \(1\)/i }));
    expect(await screen.findByText(/Постановление Пленума ВС РФ № 7/i)).toBeTruthy();
  });

  it("calculates 259-FZ state duty and inserts Цена иска & Госпошлина into header block", async () => {
    mocks.calculateStateDuty.mockResolvedValue({
      duty_kopecks: 1500000, formula_text: "4 000 ₽ + 3% свыше 100 000 ₽", legal_basis: "пп. 1 п. 1 ст. 333.19 НК РФ (259-ФЗ)",
    });
    const onInsertDuty = vi.fn();
    render(<CalculatorPopover onClose={vi.fn()} onInsertDuty={onInsertDuty} onInsertPenaltyTable={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Цена иска (₽)"), { target: { value: "500000" } });
    fireEvent.click(screen.getByRole("button", { name: "Рассчитать" }));
    expect(await screen.findByText(/15\s*000/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Вставить в шапку" }));
    expect(onInsertDuty).toHaveBeenCalledWith(50000000, 1500000);

    const updated = upsertHeaderDutyLines(applyAutoHeader(JSON.parse(SAMPLE_DOC_JSON), SAMPLE_CLIENT, null, "Истец"), 50000000, 1500000);
    const jsonStr = JSON.stringify(updated);
    expect(jsonStr).toContain("Цена иска:");
    expect(jsonStr).toContain("Госпошлина:");
  });
});
