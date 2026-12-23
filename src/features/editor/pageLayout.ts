export const MM_TO_PX = 3.7795;
export const A4_WIDTH_PX = 794;
export const A4_HEIGHT_PX = 1123;
export const PAGE_GAP_PX = 24;
export const PAGE_STRIDE_PX = A4_HEIGHT_PX + PAGE_GAP_PX;

export interface PageLayoutResult {
  pageCount: number;
}

/**
 * Computes deterministic Word-like A4 page breaks across direct ProseMirror block children.
 * Uses unzoomed layout metrics (`offsetTop` / `offsetHeight`) so pagination stays exact
 * regardless of `sheetZoom` (50%–200%) or window UI scaling (85%–140%).
 */
export function applyA4BlockPagination(
  proseMirrorEl: HTMLElement,
  topPx: number,
  bottomPx: number,
): PageLayoutResult {
  const children = Array.from(proseMirrorEl.children).filter(
    (el): el is HTMLElement => el instanceof HTMLElement,
  );
  if (children.length === 0) return { pageCount: 1 };

  // Reset previous pushes before measuring natural block positions
  for (const el of children) {
    el.style.setProperty("--page-push", "0px");
    el.removeAttribute("data-pushed-page");
  }

  const usableHeight = Math.max(120, A4_HEIGHT_PX - topPx - bottomPx);
  let maxPageIndex = 0;

  for (let i = 0; i < children.length; i += 1) {
    const el = children[i];
    const isManualBreak = el.hasAttribute("data-page-break");

    // Measure current layout offset relative to A4 sheet top (0)
    const relTop = el.offsetTop;
    const height = el.offsetHeight;

    let pageIdx = Math.max(0, Math.floor(relTop / PAGE_STRIDE_PX));
    const pageContentTop = pageIdx * PAGE_STRIDE_PX + topPx;
    const pageContentBottom = pageIdx * PAGE_STRIDE_PX + (A4_HEIGHT_PX - bottomPx);

    if (isManualBreak) {
      // Push the NEXT block onto the start of the following page
      const nextEl = children[i + 1];
      if (nextEl) {
        const nextTop = nextEl.offsetTop;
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

    // If this block was already pushed by a preceding manual page break, respect it
    if (el.hasAttribute("data-pushed-page")) {
      const pushedPage = Math.max(0, Math.floor(el.offsetTop / PAGE_STRIDE_PX));
      maxPageIndex = Math.max(maxPageIndex, pushedPage);
      continue;
    }

    // Case 1: Block landed inside the top margin of `pageIdx` (e.g. just after gap)
    if (relTop < pageContentTop - 1) {
      const delta = Math.ceil(pageContentTop - relTop);
      el.style.setProperty("--page-push", `${delta}px`);
      maxPageIndex = Math.max(maxPageIndex, pageIdx);
      continue;
    }

    // Case 2: Block starts inside bottom margin / gap, OR crosses bottom margin while fitting on 1 page
    const crossesBottom = relTop >= pageContentBottom - 1 || (relTop + height > pageContentBottom + 1 && height <= usableHeight);
    if (crossesBottom) {
      const targetTop = (pageIdx + 1) * PAGE_STRIDE_PX + topPx;
      const delta = Math.max(0, Math.ceil(targetTop - relTop));
      if (delta > 0) {
        el.style.setProperty("--page-push", `${delta}px`);
        pageIdx += 1;
      }
    }

    const finalBottom = el.offsetTop + el.offsetHeight;
    const endPage = Math.max(pageIdx, Math.floor(Math.max(0, finalBottom - 2) / PAGE_STRIDE_PX));
    maxPageIndex = Math.max(maxPageIndex, endPage);
  }

  return { pageCount: Math.max(1, maxPageIndex + 1) };
}

/** Calculates which 1-indexed A4 page a given DOM offsetTop belongs to. */
export function pageNumberForOffset(offsetTop: number, totalPages: number): number {
  const idx = Math.floor(Math.max(0, offsetTop) / PAGE_STRIDE_PX) + 1;
  return Math.max(1, Math.min(totalPages, idx));
}
