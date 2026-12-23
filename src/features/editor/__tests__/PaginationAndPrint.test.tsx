import { describe, expect, it } from "vitest";
import { DEFAULT_HEADER_FOOTER } from "@/features/editor/HeaderFooterBar";
import { DEFAULT_MARGINS } from "@/features/editor/MarginsModal";
import {
  A4_HEIGHT_PX,
  applyA4BlockPagination,
  PAGE_STRIDE_PX,
  pageNumberForOffset,
} from "@/features/editor/pageLayout";
import { buildPrintHtml } from "@/features/editor/printDocument";

function makeMockBlock(tag: string, offsetTop: number, offsetHeight: number, attrs?: Record<string, string>) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  }
  Object.defineProperty(el, "offsetTop", { configurable: true, get: () => offsetTop });
  Object.defineProperty(el, "offsetHeight", { configurable: true, get: () => offsetHeight });
  return el;
}

describe("A4 block pagination & isolated Word-grade printing", () => {
  it("pushes blocks that reach bottom margin or inter-page gap directly onto top of page 2", () => {
    const prose = document.createElement("div");
    const topPx = 76;
    const bottomPx = 76;
    const p1 = makeMockBlock("p", 76, 40);
    // Reaches bottom margin (1040 + 36 = 1076 > 1123 - 76 = 1047)
    const pOverflow = makeMockBlock("p", 1040, 36);
    prose.append(p1, pOverflow);

    const { pageCount } = applyA4BlockPagination(prose, topPx, bottomPx);
    expect(pageCount).toBe(2);
    expect(p1.style.getPropertyValue("--page-push")).toBe("0px");
    const expectedPush = PAGE_STRIDE_PX + topPx - 1040;
    expect(pOverflow.style.getPropertyValue("--page-push")).toBe(`${expectedPush}px`);
  });

  it("pushes the block following a manual page break hr[data-page-break] to the next page", () => {
    const prose = document.createElement("div");
    const topPx = 76;
    const bottomPx = 76;
    const p1 = makeMockBlock("p", 76, 30);
    const hr = makeMockBlock("hr", 120, 4, { "data-page-break": "true" });
    const pAfter = makeMockBlock("p", 140, 30);
    prose.append(p1, hr, pAfter);

    const { pageCount } = applyA4BlockPagination(prose, topPx, bottomPx);
    expect(pageCount).toBe(2);
    expect(pAfter.style.getPropertyValue("--page-push")).toBe(`${PAGE_STRIDE_PX + topPx - 140}px`);
  });

  it("maps offsetTop accurately to 1-indexed page numbers", () => {
    expect(pageNumberForOffset(76, 3)).toBe(1);
    expect(pageNumberForOffset(A4_HEIGHT_PX - 10, 3)).toBe(1);
    expect(pageNumberForOffset(PAGE_STRIDE_PX + 76, 3)).toBe(2);
    expect(pageNumberForOffset(2 * PAGE_STRIDE_PX + 76, 3)).toBe(3);
    expect(pageNumberForOffset(99999, 3)).toBe(3);
  });

  it("builds isolated A4 print HTML with @page margin 0, GOST margins, repeating header/footer, and stripped --page-push", () => {
    const html = buildPrintHtml({
      html: '<p style="--space-before: 6pt; --page-push: 183px;">Исковое заявление</p><hr data-page-break="true" class="manual-page-break"><p>Страница 2</p>',
      title: "Иск ООО <Альфа>",
      sheetFont: "Times New Roman",
      margins: DEFAULT_MARGINS,
      headerFooter: {
        ...DEFAULT_HEADER_FOOTER,
        headerText: "Дело № А40-1/2026",
        footerText: "Конфиденциально",
        align: "right",
      },
    });

    expect(html).toContain("@page { size: A4 portrait; margin: 0; }");
    expect(html).toContain("width: 210mm");
    expect(html).toContain("padding: 0 15mm 0 30mm;");
    expect(html).toContain("height: 20mm;");
    expect(html).toContain("text-align: right;");
    expect(html).toContain("Дело № А40-1/2026");
    expect(html).toContain("Конфиденциально");
    expect(html).toContain("Иск ООО &lt;Альфа&gt;");
    expect(html).toContain("--space-before: 6pt;");
    expect(html).not.toContain("--page-push: 183px");
    expect(html).toContain("break-after: page");
    expect(html).not.toMatch(/table\.print-shell\s*>\s*tbody\s*>\s*tr\s*>\s*td\s*\{[^}]*padding:\s*0/);
  });
});
