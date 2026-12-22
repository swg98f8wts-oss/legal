import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFreshDoc, SAMPLE_CITATIONS, SAMPLE_CLIENT, SAMPLE_DOC_JSON, SAMPLE_SETTINGS } from "./fixtures";

const mocks = vi.hoisted(() => ({
  getDocument: vi.fn(), saveDocument: vi.fn(), assignDocumentClient: vi.fn(),
  listClients: vi.fn(), getSettings: vi.fn(), getArticle: vi.fn(), searchPractice: vi.fn(),
  checkDocumentCitations: vi.fn(), calculateStateDuty: vi.fn(), calculatePenalty: vi.fn(),
  exportDocx: vi.fn(), importDocx: vi.fn(), listDocuments: vi.fn(), listChatThreads: vi.fn(),
  dialogOpen: vi.fn(), dialogSave: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: mocks.dialogOpen, save: mocks.dialogSave }));
vi.mock("@/lib/ipc", () => ({ ipc: mocks }));

import { LawPeekPanel } from "@/components/law-peek/LawPeekPanel";
import { applyAutoHeader, upsertHeaderDutyLines } from "@/features/editor/AutoHeaderHelper";
import { CalculatorPopover } from "@/features/editor/CalculatorPopover";
import { DocumentEditor } from "@/features/editor/DocumentEditor";
import { useAppStore } from "@/store/useAppStore";

describe("Editor, Ctrl+Click Law Peek, Calculators & Auto-Header", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ activeRoute: "editor", activeDocId: "doc-1", lawPeek: null, editorInsertText: null });
    mocks.listDocuments.mockResolvedValue([]);
    mocks.listChatThreads.mockResolvedValue([]);
    mocks.listClients.mockResolvedValue([SAMPLE_CLIENT]);
    mocks.getSettings.mockResolvedValue(SAMPLE_SETTINGS);
    mocks.getDocument.mockImplementation(() => Promise.resolve(makeFreshDoc()));
    mocks.saveDocument.mockImplementation(async (p) => makeFreshDoc({ ...p, id: p.id ?? "doc-1" }));
    mocks.assignDocumentClient.mockResolvedValue({ id: "doc-1", client_id: "c-1" });
    mocks.checkDocumentCitations.mockResolvedValue(SAMPLE_CITATIONS);
  });

  afterEach(() => cleanup());

  it("decorates 'п. 2 ст. 395 ГК РФ', opens LawPeek on Ctrl+Click, renders 3 citation statuses, and updates header", async () => {
    render(<DocumentEditor />);
    const citationEl = await screen.findByText("п. 2 ст. 395 ГК РФ");
    expect(citationEl.className).toContain("legal-citation");
    expect(screen.getByTestId("a4-sheet").className).toContain("paper-white");
    expect(screen.getByText(/Незаполненные поля шаблона/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Агент" }));
    expect(screen.getByRole("complementary", { name: "Агент" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Поля страницы/i }));
    expect(screen.getByRole("dialog", { name: "Поля страницы" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Отмена" }));
    fireEvent.click(screen.getByRole("button", { name: /Вставить дату и время/i }));
    expect(screen.getByRole("dialog", { name: "Дата и время" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Отмена" }));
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

  it("loads document strictly once with fresh clone and preserves claim_amount/state_duty/court_type on autosave", async () => {
    render(<DocumentEditor />);
    await screen.findByText("п. 2 ст. 395 ГК РФ");
    fireEvent.change(screen.getByLabelText("Название документа"), { target: { value: "Иск уточнённый" } });
    fireEvent.click(screen.getByRole("button", { name: "Назад к документам" }));

    await waitFor(() => expect(mocks.saveDocument).toHaveBeenCalledTimes(1));
    expect(mocks.getDocument).toHaveBeenCalledTimes(1);
    const savedPayload = mocks.saveDocument.mock.calls[0][0];
    expect(savedPayload.claim_amount_kopecks).toBe(50000000);
    expect(savedPayload.state_duty_kopecks).toBe(1500000);
    expect(savedPayload.court_type).toBe("arbitrazh");
  });

  it("preserves opponent/case header lines and updates built-in unaligned template header without duplicates", () => {
    const builtinDoc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "В Арбитражный суд г. Москвы" }] },
        { type: "paragraph", content: [{ type: "text", text: "Истец: {{client.name}}, ИНН {{client.inn}}" }] },
        { type: "paragraph", content: [{ type: "text", text: "Ответчик: ООО «Бета», ИНН 7709999999" }] },
        { type: "paragraph", content: [{ type: "text", text: "Дело № А40-12345/2026" }] },
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "ИСКОВОЕ ЗАЯВЛЕНИЕ" }] },
      ],
    };
    const once = applyAutoHeader(builtinDoc, SAMPLE_CLIENT, SAMPLE_SETTINGS.lawyer, "Истец");
    const twice = applyAutoHeader(once, SAMPLE_CLIENT, SAMPLE_SETTINGS.lawyer, "Истец");
    const text = JSON.stringify(twice);
    expect(text).toContain("Ответчик: ООО «Бета», ИНН 7709999999");
    expect(text).toContain("Дело № А40-12345/2026");
    expect(text.match(/В Арбитражный суд г\. Москвы/g)?.length).toBe(1);
    expect(text.match(/Истец: ООО «Альфа»/g)?.length).toBe(1);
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

  it("calculates 259-FZ duty, clears stale result on amount edit, and inserts Цена иска & Госпошлина into header", async () => {
    mocks.calculateStateDuty.mockResolvedValue({
      duty_kopecks: 1500000, formula_text: "4 000 ₽ + 3% свыше 100 000 ₽", legal_basis: "пп. 1 п. 1 ст. 333.19 НК РФ (259-ФЗ)",
    });
    const onInsertDuty = vi.fn();
    render(<CalculatorPopover onClose={vi.fn()} onInsertDuty={onInsertDuty} onInsertPenaltyTable={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Цена иска (₽)"), { target: { value: "500000" } });
    fireEvent.click(screen.getByRole("button", { name: "Рассчитать" }));
    expect(await screen.findByText(/15\s*000/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Цена иска (₽)"), { target: { value: "900000" } });
    expect(screen.queryByRole("button", { name: "Вставить в шапку" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Цена иска (₽)"), { target: { value: "500000" } });
    fireEvent.click(screen.getByRole("button", { name: "Рассчитать" }));
    fireEvent.click(await screen.findByRole("button", { name: "Вставить в шапку" }));
    expect(onInsertDuty).toHaveBeenCalledWith(50000000, 1500000);

    const updated = upsertHeaderDutyLines(applyAutoHeader(JSON.parse(SAMPLE_DOC_JSON), SAMPLE_CLIENT, null, "Истец"), 50000000, 1500000);
    expect(JSON.stringify(updated)).toContain("Цена иска:");
    expect(JSON.stringify(updated)).toContain("Госпошлина:");
  });
});
