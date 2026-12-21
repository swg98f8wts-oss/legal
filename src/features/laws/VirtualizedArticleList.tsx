import { useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

export interface ArticleListRow {
  key: string;
  codeId: string;
  articleNum: string;
  label: string;
  title: string;
  subtitle?: string;
  status: string;
}

interface VirtualizedArticleListProps {
  rows: ArticleListRow[];
  selectedKey: string | null;
  loading: boolean;
  emptyText: string;
  onSelect: (row: ArticleListRow) => void;
}

export function VirtualizedArticleList({
  rows,
  selectedKey,
  loading,
  emptyText,
  onSelect,
}: VirtualizedArticleListProps) {
  const parentRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 68,
    overscan: 8,
  });

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-[var(--text-muted)]">
        Загрузка статей...
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-5 text-center text-[13px] text-[var(--text-muted)]">
        {emptyText}
      </div>
    );
  }

  return (
    <div ref={parentRef} className="h-full overflow-y-auto">
      <div
        className="relative w-full"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
      >
        {virtualizer.getVirtualItems().map((vItem) => {
          const row = rows[vItem.index];
          const active = row.key === selectedKey;
          return (
            <button
              key={row.key}
              type="button"
              onClick={() => onSelect(row)}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                height: `${vItem.size}px`,
                transform: `translateY(${vItem.start}px)`,
              }}
              className={[
                "flex cursor-pointer flex-col justify-center items-start border-b border-[var(--border-hairline)] px-4 text-left transition-colors duration-[var(--duration-fast)]",
                active
                  ? "bg-[var(--bg-hover)] text-[var(--text-primary)]"
                  : "bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]",
              ].join(" ")}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[var(--text-primary)] tabular-nums">
                  {row.label}
                </span>
                {row.status === "repealed" && (
                  <span className="text-[11px] font-medium text-[var(--status-danger)]">
                    Утратила силу
                  </span>
                )}
              </div>
              <span className="mt-0.5 line-clamp-1 text-[12px] font-normal text-[var(--text-muted)]">
                {row.title}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
