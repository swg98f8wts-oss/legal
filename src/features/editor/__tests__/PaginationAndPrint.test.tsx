import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { ParagraphFormatExtension } from "@/features/editor/extensions/ParagraphFormatExtension";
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

  it("accounts for ProseMirror relative offsetTop (76px paddingTop) and paginates tall multi-page tables row-by-row", () => {
    const sheetRoot = document.createElement("div");
    const prose = document.createElement("div");
    sheetRoot.append(prose);
    // Simulate ProseMirror positioned at y=76 inside padded editorWrapRef
    Object.defineProperty(prose, "offsetTop", { configurable: true, get: () => 76 });
    Object.defineProperty(prose, "offsetParent", { configurable: true, get: () => sheetRoot });

    const table = document.createElement("table");
    Object.defineProperty(table, "offsetTop", { configurable: true, get: () => 0 });
    Object.defineProperty(table, "offsetHeight", { configurable: true, get: () => 1300 });
    Object.defineProperty(table, "offsetParent", { configurable: true, get: () => prose });

    const tbody = document.createElement("tbody");
    const r1 = makeMockBlock("tr", 0, 920);
    Object.defineProperty(r1, "offsetParent", { configurable: true, get: () => table });
    // r2 starts at y = 76 + 0 + 920 = 996 and height 120 -> bottom 1116 > 1047 (crosses bottom margin!)
    const r2 = makeMockBlock("tr", 920, 120);
    Object.defineProperty(r2, "offsetParent", { configurable: true, get: () => table });
    tbody.append(r1, r2);
    table.append(tbody);
    prose.append(table);

    const { pageCount } = applyA4BlockPagination(prose, 76, 76, sheetRoot);
    expect(pageCount).toBe(2);
    expect(r1.style.getPropertyValue("--row-push")).toBe("0px");
    const expectedRowPush = PAGE_STRIDE_PX + 76 - (76 + 920);
    expect(r2.style.getPropertyValue("--row-push")).toBe(`${expectedRowPush}px`);
    expect(r2.getAttribute("data-page-pushed")).toBe("true");
  });

  it("Tab moves past mid-page without clamping at 5cm and keeps cursor immediately typeable", () => {
    const editor = new Editor({
      extensions: [StarterKit, ParagraphFormatExtension],
      content: { type: "doc", content: [{ type: "paragraph" }] },
    });

    const shortcuts = ParagraphFormatExtension.config.addKeyboardShortcuts?.call({
      name: ParagraphFormatExtension.name,
      options: {},
      storage: {},
      editor,
      type: undefined,
      parent: undefined,
    });
    expect(shortcuts?.Tab).toBeDefined();

    for (let i = 0; i < 10; i += 1) {
      shortcuts!.Tab!({ editor });
    }
    editor.commands.insertContent("Подпись: _____");
    expect(editor.getText()).toBe(`${"\t".repeat(10)}Подпись: _____`);

    editor.destroy();
  });
});
