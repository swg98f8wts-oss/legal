import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { formatPageNumber, type HeaderFooterConfig } from "@/features/editor/HeaderFooterBar";
import type { PageMargins } from "@/features/editor/MarginsModal";

const MM_TO_PX = 3.7795;
const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;
const PAGE_GAP_PX = 24;

interface A4PageSurfaceProps {
  margins: PageMargins;
  headerFooter: HeaderFooterConfig;
  headerFooterOpen: boolean;
  onOpenHeaderFooter: (zone: "header" | "footer") => void;
  paperDark: boolean;
  ctrlHeld: boolean;
  sheetFont: string;
  sheetZoom: number;
  onPageCountChange: (count: number) => void;
  children: ReactNode;
}

export function A4PageSurface({
  margins,
  headerFooter,
  headerFooterOpen,
  onOpenHeaderFooter,
  paperDark,
  ctrlHeld,
  sheetFont,
  sheetZoom,
  onPageCountChange,
  children,
}: A4PageSurfaceProps) {
  const editorWrapRef = useRef<HTMLDivElement>(null);
  const [pageCount, setPageCount] = useState(1);

  const topPx = Math.round(margins.topMm * MM_TO_PX);
  const rightPx = Math.round(margins.rightMm * MM_TO_PX);
  const bottomPx = Math.round(margins.bottomMm * MM_TO_PX);
  const leftPx = Math.round(margins.leftMm * MM_TO_PX);

  useEffect(() => {
    const el = editorWrapRef.current;
    if (!el) return;
    const recalc = () => {
      const h = el.scrollHeight;
      const next = Math.max(1, Math.ceil((h + 2) / (A4_HEIGHT_PX + PAGE_GAP_PX)));
      setPageCount(next);
      onPageCountChange(next);
    };
    recalc();
    if (typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(recalc);
    obs.observe(el);
    return () => obs.disconnect();
  }, [topPx, bottomPx, onPageCountChange]);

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
    "--print-mt": `${margins.topMm}mm`,
    "--print-mr": `${margins.rightMm}mm`,
    "--print-mb": `${margins.bottomMm}mm`,
    "--print-ml": `${margins.leftMm}mm`,
  } as CSSProperties;

  return (
    <div
      data-testid="a4-sheet"
      className={`tiptap-a4 relative mx-auto transition-colors duration-[var(--duration-normal)] ${paperDark ? "paper-dark" : "paper-white"} ${ctrlHeld ? "ctrl-held" : ""}`}
      style={cssVars}
    >
      {/* Visual A4 sheet stack */}
      <div className="a4-page-backdrop pointer-events-none absolute inset-0 z-0 flex flex-col" style={{ gap: `${PAGE_GAP_PX}px` }}>
        {Array.from({ length: pageCount }, (_, idx) => (
          <div
            key={idx + 1}
            data-page-number={idx + 1}
            className="a4-page-card shrink-0"
            style={{ width: `${A4_WIDTH_PX}px`, height: `${A4_HEIGHT_PX}px` }}
          />
        ))}
      </div>

      {/* Continuous editable prose aligned to page margins */}
      <div
        ref={editorWrapRef}
        className="relative z-10"
        style={{
          paddingTop: `${topPx}px`,
          paddingRight: `${rightPx}px`,
          paddingBottom: `${bottomPx}px`,
          paddingLeft: `${leftPx}px`,
        }}
      >
        {children}
      </div>

      {/* Double-click interactive header/footer bands above page margins */}
      <div className="no-print pointer-events-none absolute inset-0 z-20 flex flex-col" style={{ gap: `${PAGE_GAP_PX}px` }}>
        {Array.from({ length: pageCount }, (_, idx) => {
          const pageNum = idx + 1;
          const hidden = headerFooter.differentFirstPage && pageNum === 1;
          const numText = formatPageNumber(pageNum, pageCount, headerFooter.numberFormat);
          const topLabel = hidden
            ? ""
            : [headerFooter.headerText, headerFooter.pageNumbers === "top" ? numText : ""].filter(Boolean).join("   ");
          const bottomLabel = hidden
            ? ""
            : [headerFooter.footerText, headerFooter.pageNumbers === "bottom" ? numText : ""].filter(Boolean).join("   ");
          return (
            <div
              key={`hf-${pageNum}`}
              className="pointer-events-none flex shrink-0 flex-col justify-between"
              style={{ width: `${A4_WIDTH_PX}px`, height: `${A4_HEIGHT_PX}px` }}
            >
              <div
                onDoubleClick={() => onOpenHeaderFooter("header")}
                title="Двойной клик — верхний колонтитул"
                className={[
                  "pointer-events-auto flex cursor-pointer items-center px-10 text-[10pt] select-none",
                  alignClass,
                  headerFooterOpen ? "border-b border-dashed border-[var(--paper-border)]" : "hover:bg-black/[0.03]",
                ].join(" ")}
                style={{ height: `${Math.max(36, topPx)}px`, color: "var(--paper-muted)" }}
              >
                {topLabel || (headerFooterOpen ? "Верхний колонтитул" : "")}
              </div>

              <div
                onDoubleClick={() => onOpenHeaderFooter("footer")}
                title="Двойной клик — нижний колонтитул"
                className={[
                  "pointer-events-auto flex cursor-pointer items-center px-10 text-[10pt] select-none",
                  alignClass,
                  headerFooterOpen ? "border-t border-dashed border-[var(--paper-border)]" : "hover:bg-black/[0.03]",
                ].join(" ")}
                style={{ height: `${Math.max(36, bottomPx)}px`, color: "var(--paper-muted)" }}
              >
                {bottomLabel || (headerFooterOpen ? "Нижний колонтитул" : "")}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
