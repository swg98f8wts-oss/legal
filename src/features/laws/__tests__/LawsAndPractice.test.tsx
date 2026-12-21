import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listCodes: vi.fn(),
  listCodeArticles: vi.fn(),
  searchLaws: vi.fn(),
  getArticle: vi.fn(),
}));

vi.mock("@/lib/ipc", () => ({ ipc: mocks }));

import { LawReaderPane } from "@/features/laws/LawReaderPane";
import { LawsView } from "@/features/laws/LawsView";
import { normalizeArticleFilter } from "@/features/practice/practiceLabels";
import type { ArticleDetail } from "@/types/legal";

const ARTICLE_395: ArticleDetail = {
  id: "GK_RF:395",
  code_id: "GK_RF",
  short_code: "GK_RF",
  code_title: "ГК РФ",
  section_title: "Раздел III",
  chapter_title: "Глава 25",
  article_num: "395",
  title: "Ответственность за неисполнение денежного обязательства",
  status: "active",
  body_text: "В случаях неправомерного удержания денежных средств...",
  clauses: [
    { num: "1", kind: "p", text: "В случаях неправомерного удержания денежных средств подлежат уплате проценты." },
    { num: "2", kind: "p", text: "Если убытки превышают сумму процентов, кредитор вправе требовать возмещения." },
  ],
  highlight_clause: null,
};

describe("Laws Browser & Practice Filter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listCodes.mockResolvedValue([
      {
        id: "GK_RF", short_code: "GK_RF", title: "ГК РФ",
        full_title: "Гражданский кодекс Российской Федерации",
        category: "civil", edition_date: "2026-01-01", source: "seed", is_bundled: true, article_count: 15,
      },
    ]);
    mocks.listCodeArticles.mockResolvedValue([]);
    mocks.searchLaws.mockResolvedValue({
      items: [
        { id: "GK_RF:395", code_id: "GK_RF", short_code: "GK_RF", article_num: "395", title: ARTICLE_395.title, status: "active", snippet: "" },
      ],
    });
    mocks.getArticle.mockResolvedValue(ARTICLE_395);
  });

  afterEach(() => cleanup());

  it("renders Rust { num, text } clauses without undefined, uses Russian ГК РФ, and passes normalized filter to Practice", () => {
    const onOpenPractice = vi.fn();
    render(<LawReaderPane article={ARTICLE_395} loading={false} onOpenPractice={onOpenPractice} />);

    expect(screen.getByRole("heading", { name: "Статья 395 ГК РФ" })).toBeTruthy();
    expect(screen.queryByText(/GK_RF/)).toBeNull();
    expect(screen.queryByText(/undefined\./)).toBeNull();
    expect(screen.getByText("1.")).toBeTruthy();
    expect(screen.getByText("2.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Открыть практику" }));
    expect(onOpenPractice).toHaveBeenCalledWith("395 ГК РФ");
    expect(normalizeArticleFilter("395 ГК РФ")).toBe("GK_RF:395");
    expect(normalizeArticleFilter("395 GK_RF")).toBe("GK_RF:395");
  });

  it("displays Russian code titles and searches across all codes when Все кодексы is selected", async () => {
    render(<LawsView />);
    expect(await screen.findByText("Все кодексы")).toBeTruthy();
    expect(screen.getByText("ГК РФ")).toBeTruthy();
    expect(screen.queryByText(/GK_RF/)).toBeNull();

    fireEvent.change(screen.getByLabelText("Поиск по кодексам РФ"), { target: { value: "395" } });
    await waitFor(() => expect(mocks.searchLaws).toHaveBeenCalledWith("395", null, 100));
  });
});
