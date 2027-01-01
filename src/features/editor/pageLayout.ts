export const MM_TO_PX = 3.7795;
export const A4_WIDTH_PX = 794;
export const A4_HEIGHT_PX = 1123;
export const PAGE_GAP_PX = 24;
export const PAGE_STRIDE_PX = A4_HEIGHT_PX + PAGE_GAP_PX;

export interface PageLayoutResult {
  pageCount: number;
}

/**
 * Measures an element's unzoomed vertical offset relative to `sheetRoot` (A4 top = 0).
 * Correctly accounts for ProseMirror's `position: relative` (which shifts child `offsetTop`
 * by `-topPx`) and nested `<table>`/`<tr>` offsetParents, while staying compatible with
 * detached DOM nodes in unit tests.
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

function paginateElementPush(
  el: HTMLElement,
  sheetRoot: HTMLElement | null,
  topPx: number,
  bottomPx: number,
  usableHeight: number,
  cssVar: "--page-push" | "--row-push",
  markRowAttr = false,
): number {
  let relTop = getSheetOffsetTop(el, sheetRoot);
  const height = el.offsetHeight;

  let pageIdx = Math.max(0, Math.floor(relTop / PAGE_STRIDE_PX));
  const pageContentTop = pageIdx * PAGE_STRIDE_PX + topPx;
  const pageContentBottom = pageIdx * PAGE_STRIDE_PX + (A4_HEIGHT_PX - bottomPx);

  if (relTop < pageContentTop - 1) {
    const delta = Math.ceil(pageContentTop - relTop);
    el.style.setProperty(cssVar, `${delta}px`);
    if (markRowAttr) el.setAttribute("data-page-pushed", "true");
    relTop = cssVar === "--row-push" ? relTop + delta : getSheetOffsetTop(el, sheetRoot);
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

  const finalBottom = getSheetOffsetTop(el, sheetRoot) + el.offsetHeight;
  return Math.max(pageIdx, Math.floor(Math.max(0, finalBottom - 2) / PAGE_STRIDE_PX));
}

/**
 * Computes deterministic Word-like A4 page breaks across ProseMirror blocks,
 * multi-page tables (row-by-row via `--row-push`), and tall lists (`li`).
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
    const relTop = getSheetOffsetTop(el, root);
    const height = el.offsetHeight;
    const pageIdx = Math.max(0, Math.floor(relTop / PAGE_STRIDE_PX));

    if (isManualBreak) {
      const nextEl = children[i + 1];
      if (nextEl) {
        const nextTop = getSheetOffsetTop(nextEl, root);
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
      const pushedPage = Math.max(0, Math.floor(getSheetOffsetTop(el, root) / PAGE_STRIDE_PX));
      maxPageIndex = Math.max(maxPageIndex, pushedPage);
      // Still paginate rows/items if the pushed block itself spans multiple pages
      const tableEl = el.tagName === "TABLE" ? el : el.querySelector<HTMLElement>("table");
      if (tableEl && el.offsetHeight > usableHeight) {
        for (const row of tableEl.querySelectorAll<HTMLElement>("tr")) {
          maxPageIndex = Math.max(maxPageIndex, paginateElementPush(row, root, topPx, bottomPx, usableHeight, "--row-push", true));
        }
      }
      continue;
    }

    const tableEl = el.tagName === "TABLE" ? el : el.querySelector<HTMLElement>("table");
    if (tableEl) {
      const pageContentBottom = pageIdx * PAGE_STRIDE_PX + (A4_HEIGHT_PX - bottomPx);
      if (relTop + height > pageContentBottom + 1 && height > usableHeight) {
        // Multi-page table: align top if in top margin, then break cleanly row-by-row
        const pageContentTop = pageIdx * PAGE_STRIDE_PX + topPx;
        if (relTop < pageContentTop - 1) {
          el.style.setProperty("--page-push", `${Math.ceil(pageContentTop - relTop)}px`);
        }
        for (const row of tableEl.querySelectorAll<HTMLElement>("tr")) {
          maxPageIndex = Math.max(maxPageIndex, paginateElementPush(row, root, topPx, bottomPx, usableHeight, "--row-push", true));
        }
        continue;
      }
    }

    if ((el.tagName === "UL" || el.tagName === "OL") && height > usableHeight) {
      const pageContentTop = pageIdx * PAGE_STRIDE_PX + topPx;
      if (relTop < pageContentTop - 1) {
        el.style.setProperty("--page-push", `${Math.ceil(pageContentTop - relTop)}px`);
      }
      for (const li of Array.from(el.children).filter((c): c is HTMLElement => c instanceof HTMLElement && c.tagName === "LI")) {
        maxPageIndex = Math.max(maxPageIndex, paginateElementPush(li, root, topPx, bottomPx, usableHeight, "--page-push"));
      }
      continue;
    }

    maxPageIndex = Math.max(
      maxPageIndex,
      paginateElementPush(el, root, topPx, bottomPx, usableHeight, "--page-push"),
    );
  }

  return { pageCount: Math.max(1, maxPageIndex + 1) };
}

/** Calculates which 1-indexed A4 page a given DOM offsetTop belongs to. */
export function pageNumberForOffset(offsetTop: number, totalPages: number): number {
  const idx = Math.floor(Math.max(0, offsetTop) / PAGE_STRIDE_PX) + 1;
  return Math.max(1, Math.min(totalPages, idx));
}
