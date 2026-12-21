import { useState } from "react";
import { CheckCircle, InfoCircle, WarningTriangle } from "iconoir-react";
import type { CheckedCitation, CitationStatus, LawPeekRef } from "@/types/legal";

interface CitationCheckBadgeProps {
  citations: CheckedCitation[];
  onOpenCitation: (ref: LawPeekRef) => void;
}

const STATUS_META: Record<CitationStatus, { label: string; className: string }> = {
  active: { label: "Действует", className: "text-[var(--text-primary)]" },
  repealed: { label: "Утратила силу", className: "text-[var(--status-danger)]" },
  not_in_compact_db: { label: "Нет в компактной базе", className: "text-[var(--text-muted)]" },
};

export function CitationCheckBadge({ citations, onOpenCitation }: CitationCheckBadgeProps) {
  const [open, setOpen] = useState(false);

  const active = citations.filter((c) => c.status === "active");
  const repealed = citations.filter((c) => c.status === "repealed");
  const missing = citations.filter((c) => c.status === "not_in_compact_db");

  const groups: Array<{ status: CitationStatus; items: CheckedCitation[] }> = [
    { status: "active", items: active },
    { status: "repealed", items: repealed },
    { status: "not_in_compact_db", items: missing },
  ];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={[
          "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[4px] border px-2.5 text-[12px] font-medium tabular-nums transition-colors duration-[var(--duration-fast)]",
          repealed.length > 0
            ? "border-[var(--status-danger)] text-[var(--status-danger)]"
            : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
        ].join(" ")}
      >
        {repealed.length > 0 ? (
          <WarningTriangle width={13} height={13} strokeWidth={1.5} />
        ) : (
          <CheckCircle width={13} height={13} strokeWidth={1.5} />
        )}
        <span>Ссылки: {citations.length}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Проверка ссылок на нормы права"
          className="absolute right-0 top-9 z-30 w-[330px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3"
          style={{ boxShadow: "var(--shadow-popover)" }}
        >
          <div className="mb-2 text-[12px] font-medium text-[var(--text-primary)]">
            Проверка ссылок в документе
          </div>
          {citations.length === 0 ? (
            <p className="text-[12px] text-[var(--text-muted)]">Ссылки на НПА в тексте не обнаружены.</p>
          ) : (
            <div className="flex max-h-64 flex-col gap-2.5 overflow-y-auto">
              {groups.map(({ status, items }) => {
                if (items.length === 0) return null;
                const meta = STATUS_META[status];
                return (
                  <div key={status}>
                    <div className={`mb-1 flex items-center gap-1 text-[11px] font-medium ${meta.className}`}>
                      {status === "active" && <CheckCircle width={12} height={12} strokeWidth={1.5} />}
                      {status === "repealed" && <WarningTriangle width={12} height={12} strokeWidth={1.5} />}
                      {status === "not_in_compact_db" && <InfoCircle width={12} height={12} strokeWidth={1.5} />}
                      <span>{meta.label}</span>
                      <span className="tabular-nums">({items.length})</span>
                    </div>
                    <div className="flex flex-col gap-1">
                      {items.map((item, idx) => (
                        <button
                          key={`${item.citation.raw}-${idx}`}
                          type="button"
                          onClick={() => {
                            onOpenCitation({
                              codeId: item.citation.code_id,
                              articleNum: item.citation.article_num,
                              clauseNum: item.citation.clause_num ?? undefined,
                            });
                            setOpen(false);
                          }}
                          className="flex cursor-pointer items-center justify-between rounded-[4px] px-2 py-1 text-left text-[12px] hover:bg-[var(--bg-hover)]"
                        >
                          <span className={meta.className}>{item.citation.raw}</span>
                          {item.article_title && (
                            <span className="ml-2 max-w-[150px] truncate text-[11px] text-[var(--text-muted)]">
                              {item.article_title}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
