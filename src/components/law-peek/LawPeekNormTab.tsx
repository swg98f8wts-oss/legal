import { useEffect, useRef } from "react";
import type { ArticleDetail } from "@/types/legal";

interface LawPeekNormTabProps {
  article: ArticleDetail | null;
  targetClause: string | null;
  loading: boolean;
  missing: boolean;
}

export function LawPeekNormTab({
  article,
  targetClause,
  loading,
  missing,
}: LawPeekNormTabProps) {
  const highlightedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (highlightedRef.current && typeof highlightedRef.current.scrollIntoView === "function") {
      highlightedRef.current.scrollIntoView({ block: "center" });
    }
  }, [article, targetClause]);

  if (loading) {
    return (
      <p className="py-6 text-[13px] font-normal text-[var(--text-muted)]">
        Загрузка нормы...
      </p>
    );
  }

  if (missing || !article) {
    return (
      <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-[13px] font-normal text-[var(--text-secondary)]">
        <div className="font-medium text-[var(--text-primary)]">Нет в компактной базе</div>
        <p className="mt-1 text-[var(--text-muted)]">
          Эта статья отсутствует во встроенной офлайн-базе. Полный текст кодекса можно импортировать в разделе «Законы».
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      {article.status === "repealed" && (
        <div className="rounded-[4px] border border-[var(--status-danger)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--status-danger)]">
          Утратила силу
        </div>
      )}
      {article.clauses.length > 0 ? (
        article.clauses.map((clause, idx) => {
          const clauseNum = clause.num ?? clause.clause_num ?? String(idx + 1);
          const isHighlighted = targetClause === clauseNum;
          return (
            <div
              key={`${clauseNum}-${idx}`}
              ref={isHighlighted ? highlightedRef : undefined}
              data-highlighted={isHighlighted ? "true" : "false"}
              className={[
                "rounded-[4px] px-2.5 py-2 text-[13px] leading-[1.55] font-normal text-[var(--text-primary)]",
                isHighlighted
                  ? "border-l-2 border-l-[var(--highlight-clause-border)] bg-[var(--highlight-clause)]"
                  : "",
              ].join(" ")}
            >
              <span className="mr-1.5 font-medium tabular-nums">{clauseNum}.</span>
              <span>{clause.text}</span>
            </div>
          );
        })
      ) : (
        <div className="whitespace-pre-wrap text-[13px] leading-[1.55] font-normal text-[var(--text-primary)]">
          {article.body_text}
        </div>
      )}
    </div>
  );
}
