import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import { formatPageNumber, type HeaderFooterConfig } from "@/features/editor/HeaderFooterBar";
import type { PageMargins } from "@/features/editor/MarginsModal";
import {
  A4_HEIGHT_PX, A4_WIDTH_PX, applyA4BlockPagination, getSheetOffsetTop, MM_TO_PX,
  PAGE_GAP_PX, pageNumberForOffset,
} from "@/features/editor/pageLayout";

interface A4PageSurfaceProps {
  editor: Editor | null;
  margins: PageMargins;
  headerFooter: HeaderFooterConfig;
  headerFooterOpen: boolean;
  onOpenHeaderFooter: (zone: "header" | "footer") => void;
  paperDark: boolean;
  ctrlHeld: boolean;
  sheetFont: string;
  sheetZoom: number;
  onPagesChange: (currentPage: number, totalPages: number) => void;
  children: ReactNode;
}

export function A4PageSurface({
  editor,
  margins,
  headerFooter,
  headerFooterOpen,
  onOpenHeaderFooter,
  paperDark,
  ctrlHeld,
  sheetFont,
  sheetZoom,
  onPagesChange,
  children,
}: A4PageSurfaceProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const editorWrapRef = useRef<HTMLDivElement>(null);
  const [pageCount, setPageCount] = useState(1);
  const pageCountRef = useRef(1);
  const rafRef = useRef<number | null>(null);
  const isPaginatingRef = useRef(false);
  const mutRef = useRef<MutationObserver | null>(null);

  const topPx = Math.round(margins.topMm * MM_TO_PX);
  const rightPx = Math.round(margins.rightMm * MM_TO_PX);
  const bottomPx = Math.round(margins.bottomMm * MM_TO_PX);
  const leftPx = Math.round(margins.leftMm * MM_TO_PX);

  const computeCurrentPage = useCallback((total: number): number => {
    if (!editor || !editorWrapRef.current) return 1;
    try {
      const { node } = editor.view.domAtPos(editor.state.selection.from);
      let el: HTMLElement | null = node instanceof HTMLElement ? node : node.parentElement;
      while (el && el.parentElement && !el.parentElement.classList.contains("ProseMirror")) {
        el = el.parentElement;
      }
      if (el && el.parentElement?.classList.contains("ProseMirror")) {
        return pageNumberForOffset(getSheetOffsetTop(el, editorWrapRef.current), total);
      }
    } catch {
      // ignore during unmounted/jsdom selection transitions
    }
    return 1;
  }, [editor]);

  const runPagination = useCallback(() => {
    const wrap = editorWrapRef.current;
    const sheet = sheetRef.current ?? wrap;
    if (!wrap || !sheet) return;
    const prose = wrap.querySelector<HTMLElement>(".ProseMirror");
    if (!prose) return;
    isPaginatingRef.current = true;
    try {
      const { pageCount: next } = applyA4BlockPagination(prose, topPx, bottomPx, sheet);
      pageCountRef.current = next;
      setPageCount(next);
      onPagesChange(computeCurrentPage(next), next);
    } finally {
      mutRef.current?.takeRecords();
      isPaginatingRef.current = false;
    }
  }, [topPx, bottomPx, computeCurrentPage, onPagesChange]);

  const schedulePagination = useCallback(() => {
    if (isPaginatingRef.current) return;
    if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      runPagination();
    });
  }, [runPagination]);

  useEffect(() => {
    schedulePagination();
    if (!editor) return;
    const onTx = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (transaction.docChanged) {
        schedulePagination();
      } else {
        onPagesChange(computeCurrentPage(pageCountRef.current), pageCountRef.current);
      }
    };
    const onUpdate = () => schedulePagination();
    editor.on("transaction", onTx);
    editor.on("update", onUpdate);
    return () => {
      editor.off("transaction", onTx);
      editor.off("update", onUpdate);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [editor, schedulePagination, computeCurrentPage, onPagesChange]);

  useEffect(() => {
    const wrap = editorWrapRef.current;
    if (!wrap) return;
    const obs = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => schedulePagination()) : null;
    obs?.observe(wrap);
    const prose = wrap.querySelector<HTMLElement>(".ProseMirror");
    if (prose) obs?.observe(prose);

    // Re-apply pagination whenever ProseMirror re-renders DOM nodes/styles (e.g. spellcheck or citations)
    const mut = typeof MutationObserver !== "undefined"
      ? new MutationObserver(() => {
          if (!isPaginatingRef.current) schedulePagination();
        })
      : null;
    mutRef.current = mut;
    mut?.observe(wrap, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });

    let active = true;
    if (typeof document !== "undefined" && "fonts" in document && document.fonts?.ready) {
      void document.fonts.ready.then(() => { if (active) schedulePagination(); });
    }
    return () => {
      active = false;
      obs?.disconnect();
      mut?.disconnect();
      mutRef.current = null;
    };
  }, [schedulePagination, sheetFont, sheetZoom]);

  const totalHeight = pageCount * A4_HEIGHT_PX + (pageCount - 1) * PAGE_GAP_PX;
  const alignClass =
    headerFooter.align === "left" ? "justify-start text-left"
      : headerFooter.align === "right" ? "justify-end text-right"
        : "justify-center text-center";

  const cssVars = {
    fontFamily: `"${sheetFont}", "PT Serif", Georgia, serif`,
    zoom: sheetZoom,
    width: `${A4_WIDTH_PX}px`,
    minHeight: `${totalHeight}px`,
  } as CSSProperties;

  return (
    <div
      ref={sheetRef}
      data-testid="a4-sheet"
      className={`tiptap-a4 relative mx-auto transition-colors duration-[var(--duration-normal)] ${paperDark ? "paper-dark" : "paper-white"} ${ctrlHeld ? "ctrl-held" : ""}`}
      style={cssVars}
    >
      {/* Visual A4 sheet stack */}
      <div className="a4-page-backdrop pointer-events-none absolute inset-0 z-0 flex flex-col" style={{ gap: `${PAGE_GAP_PX}px` }}>
        {Array.from({ length: pageCount }, (_, idx) => (
          <div key={idx + 1} data-page-number={idx + 1} className="a4-page-card shrink-0" style={{ width: `${A4_WIDTH_PX}px`, height: `${A4_HEIGHT_PX}px` }} />
        ))}
      </div>

      {/* Continuous editable prose aligned to page margins (static ProseMirror inside relative wrap for exact offsetTop) */}
      <div
        ref={editorWrapRef}
        className="relative z-10"
        style={{ paddingTop: `${topPx}px`, paddingRight: `${rightPx}px`, paddingBottom: `${bottomPx}px`, paddingLeft: `${leftPx}px` }}
      >
        {children}
      </div>

      {/* Header/footer bands (stay behind ProseMirror unless actively editing) */}
      <div className={`no-print pointer-events-none absolute inset-0 flex flex-col ${headerFooterOpen ? "z-20" : "z-[5]"}`}>
        {Array.from({ length: pageCount }, (_, idx) => {
          const pageNum = idx + 1;
          const hidden = headerFooter.differentFirstPage && pageNum === 1;
          const numText = formatPageNumber(pageNum, pageCount, headerFooter.numberFormat);
          const topLabel = hidden ? "" : [headerFooter.headerText, headerFooter.pageNumbers === "top" ? numText : ""].filter(Boolean).join("   ");
          const bottomLabel = hidden ? "" : [headerFooter.footerText, headerFooter.pageNumbers === "bottom" ? numText : ""].filter(Boolean).join("   ");
          return (
            <div key={`hf-${pageNum}`} className="pointer-events-none flex shrink-0 flex-col">
              <div className="pointer-events-none flex flex-col justify-between" style={{ width: `${A4_WIDTH_PX}px`, height: `${A4_HEIGHT_PX}px` }}>
                <div
                  onDoubleClick={() => onOpenHeaderFooter("header")}
                  title="Двойной клик — верхний колонтитул"
                  className={[
                    headerFooterOpen ? "pointer-events-auto border-b border-dashed border-[var(--paper-border)]" : "pointer-events-none",
                    "flex cursor-pointer items-center px-10 text-[10pt] select-none",
                    alignClass,
                  ].join(" ")}
                  style={{ height: `${Math.max(24, topPx - 6)}px`, color: "var(--paper-muted)" }}
                >
                  {topLabel || (headerFooterOpen ? "Верхний колонтитул" : "")}
                </div>
                <div
                  onDoubleClick={() => onOpenHeaderFooter("footer")}
                  title="Двойной клик — нижний колонтитул"
                  className={[
                    headerFooterOpen ? "pointer-events-auto border-t border-dashed border-[var(--paper-border)]" : "pointer-events-none",
                    "flex cursor-pointer items-center px-10 text-[10pt] select-none",
                    alignClass,
                  ].join(" ")}
                  style={{ height: `${Math.max(24, bottomPx - 6)}px`, color: "var(--paper-muted)" }}
                >
                  {bottomLabel || (headerFooterOpen ? "Нижний колонтитул" : "")}
                </div>
              </div>
              {pageNum < pageCount && (
                <div className="pointer-events-none w-full" style={{ height: `${PAGE_GAP_PX}px` }} />
              )}
            </div>
          );
        })}
      </div>

      {/* Crisp opaque inter-page gap masks always above content so gaps stay clean */}
      {pageCount > 1 && (
        <div className="no-print pointer-events-none absolute inset-0 z-20 flex flex-col">
          {Array.from({ length: pageCount - 1 }, (_, idx) => (
            <div key={`gap-${idx + 1}`} className="pointer-events-none shrink-0">
              <div style={{ height: `${A4_HEIGHT_PX}px` }} />
              <div className="w-full bg-[var(--bg-canvas)]" style={{ height: `${PAGE_GAP_PX}px` }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
