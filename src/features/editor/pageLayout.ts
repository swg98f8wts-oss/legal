export const MM_TO_PX = 3.7795;
export const A4_WIDTH_PX = 794;
export const A4_HEIGHT_PX = 1123;
export const PAGE_GAP_PX = 24;
export const PAGE_STRIDE_PX = A4_HEIGHT_PX + PAGE_GAP_PX;

export interface PageLayoutResult {
  pageCount: number;
}

/**
 * Fallback offsetTop walker used in JSDOM (where getBoundingClientRect returns zeros).
 */
export function getSheetOffsetTop(el: HTMLElement, sheetRoot: HTMLElement | null): number {
  let top = 0;
  let cur: HTMLElement | null = el;
  let guard = 0;
  while (cur && cur !== sheetRoot && guard < 16) {
    top += cur.offsetTop;
    const parent: Element | null = cur.offsetParent;
    if (!(parent instanceof HTMLElement)) break;
    if (sheetRoot && !sheetRoot.contains(parent) && parent !== sheetRoot) break;
    cur = parent;
    guard += 1;
  }
  return top;
}

interface LayoutMeasurer {
  getTop: (el: HTMLElement) => number;
  getHeight: (el: HTMLElement) => number;
}

function createMeasurer(sheetRoot: HTMLElement | null): LayoutMeasurer {
  if (sheetRoot && typeof sheetRoot.getBoundingClientRect === "function") {
    const rootRect = sheetRoot.getBoundingClientRect();
    if (rootRect.width > 10) {
      const scale = rootRect.width / A4_WIDTH_PX;
      return {
        getTop: (el) => (el.getBoundingClientRect().top - sheetRoot.getBoundingClientRect().top) / scale,
        getHeight: (el) => el.getBoundingClientRect().height / scale,
      };
    }
  }
  return {
    getTop: (el) => getSheetOffsetTop(el, sheetRoot),
    getHeight: (el) => el.offsetHeight,
  };
}

function paginateElementPush(
  el: HTMLElement,
  m: LayoutMeasurer,
  topPx: number,
  bottomPx: number,
  usableHeight: number,
  cssVar: "--page-push" | "--row-push",
  markRowAttr = false,
): number {
  let relTop = m.getTop(el);
  const height = m.getHeight(el);

  let pageIdx = Math.max(0, Math.floor(relTop / PAGE_STRIDE_PX));
  const pageContentTop = pageIdx * PAGE_STRIDE_PX + topPx;
  const pageContentBottom = pageIdx * PAGE_STRIDE_PX + (A4_HEIGHT_PX - bottomPx);

  if (relTop < pageContentTop - 1) {
    const delta = Math.ceil(pageContentTop - relTop);
    el.style.setProperty(cssVar, `${delta}px`);
    if (markRowAttr) el.setAttribute("data-page-pushed", "true");
    relTop = cssVar === "--row-push" ? relTop + delta : m.getTop(el);
  }

  const crossesBottom =
    relTop >= pageContentBottom - 1 ||
    (relTop + height > pageContentBottom + 1 && height <= usableHeight);

  if (crossesBottom) {
    const existingPush = parseFloat(el.style.getPropertyValue(cssVar)) || 0;
    const targetTop = (pageIdx + 1) * PAGE_STRIDE_PX + topPx;
    const delta = Math.max(0, Math.ceil(targetTop - relTop));
    if (delta > 0) {
      el.style.setProperty(cssVar, `${existingPush + delta}px`);
      if (markRowAttr) el.setAttribute("data-page-pushed", "true");
      pageIdx += 1;
    }
  }

  const finalBottom = m.getTop(el) + m.getHeight(el);
  return Math.max(pageIdx, Math.floor(Math.max(0, finalBottom - 2) / PAGE_STRIDE_PX));
}

/**
 * Computes deterministic Word-like A4 page breaks across ProseMirror blocks,
 * multi-row tables (row-by-row via `--row-push`), and multi-item lists (`li`).
 * Uses zoom-normalized `getBoundingClientRect()` relative to the A4 sheet in real browsers
 * (immune to offsetParent, CSS zoom, and DPI quirks) with JSDOM fallback.
 */
export function applyA4BlockPagination(
  proseMirrorEl: HTMLElement,
  topPx: number,
  bottomPx: number,
  sheetRoot: HTMLElement | null = null,
): PageLayoutResult {
  const children = Array.from(proseMirrorEl.children).filter(
    (el): el is HTMLElement => el instanceof HTMLElement,
  );
  if (children.length === 0) return { pageCount: 1 };

  const root = sheetRoot ?? proseMirrorEl.parentElement;
  const m = createMeasurer(root);

  // Reset all previous screen page pushes before measuring natural layout
  for (const el of children) {
    el.style.setProperty("--page-push", "0px");
    el.removeAttribute("data-pushed-page");
    for (const row of el.querySelectorAll<HTMLElement>("tr")) {
      row.style.setProperty("--row-push", "0px");
      row.removeAttribute("data-page-pushed");
    }
    if (el.tagName === "UL" || el.tagName === "OL") {
      for (const li of el.querySelectorAll<HTMLElement>("li")) {
        li.style.setProperty("--page-push", "0px");
      }
    }
  }

  const usableHeight = Math.max(120, A4_HEIGHT_PX - topPx - bottomPx);
  let maxPageIndex = 0;

  for (let i = 0; i < children.length; i += 1) {
    const el = children[i];
    const isManualBreak = el.hasAttribute("data-page-break");
    const relTop = m.getTop(el);
    const height = m.getHeight(el);
    const pageIdx = Math.max(0, Math.floor(relTop / PAGE_STRIDE_PX));

    if (isManualBreak) {
      const nextEl = children[i + 1];
      if (nextEl) {
        const nextTop = m.getTop(nextEl);
        const targetTop = (pageIdx + 1) * PAGE_STRIDE_PX + topPx;
        const delta = Math.max(0, Math.ceil(targetTop - nextTop));
        if (delta > 0) {
          nextEl.style.setProperty("--page-push", `${delta}px`);
          nextEl.setAttribute("data-pushed-page", String(pageIdx + 2));
        }
        maxPageIndex = Math.max(maxPageIndex, pageIdx + 1);
      }
      continue;
    }

    if (el.hasAttribute("data-pushed-page")) {
      const pushedPage = Math.max(0, Math.floor(m.getTop(el) / PAGE_STRIDE_PX));
      maxPageIndex = Math.max(maxPageIndex, pushedPage);
      const tableEl = el.tagName === "TABLE" ? el : el.querySelector<HTMLElement>("table");
      if (tableEl) {
        const rows = Array.from(tableEl.querySelectorAll<HTMLElement>("tr"));
        if (rows.length > 1) {
          for (const row of rows) {
            maxPageIndex = Math.max(maxPageIndex, paginateElementPush(row, m, topPx, bottomPx, usableHeight, "--row-push", true));
          }
        }
      }
      continue;
    }

    const tableEl = el.tagName === "TABLE" ? el : el.querySelector<HTMLElement>("table");
    if (tableEl) {
      const rows = Array.from(tableEl.querySelectorAll<HTMLElement>("tr"));
      const pageContentBottom = pageIdx * PAGE_STRIDE_PX + (A4_HEIGHT_PX - bottomPx);
      if (relTop + height > pageContentBottom + 1 && rows.length > 1) {
        const pageContentTop = pageIdx * PAGE_STRIDE_PX + topPx;
        if (relTop < pageContentTop - 1) {
          el.style.setProperty("--page-push", `${Math.ceil(pageContentTop - relTop)}px`);
        }
        for (const row of rows) {
          maxPageIndex = Math.max(maxPageIndex, paginateElementPush(row, m, topPx, bottomPx, usableHeight, "--row-push", true));
        }
        continue;
      }
    }

    if (el.tagName === "UL" || el.tagName === "OL") {
      const items = Array.from(el.children).filter(
        (c): c is HTMLElement => c instanceof HTMLElement && c.tagName === "LI",
      );
      const pageContentBottom = pageIdx * PAGE_STRIDE_PX + (A4_HEIGHT_PX - bottomPx);
      if (relTop + height > pageContentBottom + 1 && items.length > 1) {
        const pageContentTop = pageIdx * PAGE_STRIDE_PX + topPx;
        if (relTop < pageContentTop - 1) {
          el.style.setProperty("--page-push", `${Math.ceil(pageContentTop - relTop)}px`);
        }
        for (const li of items) {
          maxPageIndex = Math.max(maxPageIndex, paginateElementPush(li, m, topPx, bottomPx, usableHeight, "--page-push"));
        }
        continue;
      }
    }

    maxPageIndex = Math.max(
      maxPageIndex,
      paginateElementPush(el, m, topPx, bottomPx, usableHeight, "--page-push"),
    );
  }

  return { pageCount: Math.max(1, maxPageIndex + 1) };
}

/** Calculates which 1-indexed A4 page a given DOM offsetTop belongs to. */
export function pageNumberForOffset(offsetTop: number, totalPages: number): number {
  const idx = Math.floor(Math.max(0, offsetTop) / PAGE_STRIDE_PX) + 1;
  return Math.max(1, Math.min(totalPages, idx));
}
