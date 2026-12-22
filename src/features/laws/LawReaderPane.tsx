import { useEffect, useState } from "react";
import { Check, Copy, Journal } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { ipc } from "@/lib/ipc";
import { toast } from "@/store/useToastStore";
import type { ArticleDetail, PracticeCase } from "@/types/legal";

interface LawReaderPaneProps {
  article: ArticleDetail | null;
  loading: boolean;
  onOpenPractice: (articleQuery: string) => void;
}

export function LawReaderPane({ article, loading, onOpenPractice }: LawReaderPaneProps) {
  const [copied, setCopied] = useState(false);
  const [cases, setCases] = useState<PracticeCase[]>([]);

  useEffect(() => {
    if (!article || typeof ipc.searchPractice !== "function") {
      setCases([]);
      return;
    }
    let cancelled = false;
    void ipc
      .searchPractice({ article: `${article.code_id}:${article.article_num}`, limit: 4 })
      .then((res) => { if (!cancelled) setCases(res); })
      .catch(() => { if (!cancelled) setCases([]); });
    return () => { cancelled = true; };
  }, [article?.code_id, article?.article_num]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-[var(--text-muted)]">
        Загрузка статьи...
      </div>
    );
  }

  if (!article) {
    return (
      <div className="flex h-full items-center justify-center px-8 text-center text-[14px] text-[var(--text-muted)]">
        Выберите статью из списка слева для просмотра текста нормы.
      </div>
    );
  }

  const codeLabel = article.code_title || article.short_code;
  const breadcrumb = [codeLabel, article.section_title, article.chapter_title]
    .filter((part) => Boolean(part && part.trim()))
    .join(" / ");

  function handleCopy() {
    if (!article) return;
    const body = article.clauses.length > 0
      ? article.clauses
          .map((c, idx) => `${c.num ?? c.clause_num ?? String(idx + 1)}. ${c.text}`)
          .join("\n")
      : article.body_text;
    const full = `Статья ${article.article_num} ${codeLabel}. ${article.title}\n${body}`;
    void navigator.clipboard?.writeText(full);
    toast("Текст статьи скопирован");
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <article className="anim-page-enter flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <header className="shrink-0 border-b border-[var(--border-hairline)] px-6 py-4">
        {breadcrumb && (
          <div className="mb-1.5 text-[12px] font-normal text-[var(--text-muted)]">{breadcrumb}</div>
        )}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[20px] leading-[1.25] font-normal text-[var(--text-primary)] tabular-nums">
                Статья {article.article_num} {codeLabel}
              </h2>
              {article.status === "repealed" && (
                <span className="rounded-[4px] border border-[var(--status-danger)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-danger)]">
                  Утратила силу
                </span>
              )}
            </div>
            <p className="mt-1 text-[14px] font-normal text-[var(--text-secondary)]">{article.title}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="secondary" onClick={handleCopy}>
              {copied ? <Check width={14} height={14} strokeWidth={1.5} /> : <Copy width={14} height={14} strokeWidth={1.5} />}
              <span>{copied ? "Скопировано" : "Скопировать"}</span>
            </Button>
            <Button size="sm" variant="secondary" onClick={() => onOpenPractice(`${article.article_num} ${codeLabel}`)}>
              <Journal width={14} height={14} strokeWidth={1.5} />
              <span>Открыть практику</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
        <div className="flex max-w-[68ch] flex-col gap-3">
          {article.clauses.length > 0 ? (
            article.clauses.map((clause, idx) => {
              const clauseNum = clause.num ?? clause.clause_num ?? String(idx + 1);
              return (
                <div key={`${clauseNum}-${idx}`} className="text-[14px] leading-[1.7] font-normal text-[var(--text-primary)]">
                  <span className="mr-2 font-medium text-[var(--text-secondary)] tabular-nums">{clauseNum}.</span>
                  <span>{clause.text}</span>
                </div>
              );
            })
          ) : (
            <div className="whitespace-pre-wrap text-[14px] leading-[1.7] font-normal text-[var(--text-primary)]">
              {article.body_text}
            </div>
          )}

          {cases.length > 0 && (
            <section className="mt-6 border-t border-[var(--border-hairline)] pt-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Судебная практика по норме ({cases.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onOpenPractice(`${article.article_num} ${codeLabel}`)}
                  className="cursor-pointer text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:underline"
                >
                  Вся практика
                </button>
              </div>
              <div className="flex flex-col gap-2">
                {cases.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpenPractice(c.case_number || `${article.article_num} ${codeLabel}`)}
                    className="cursor-pointer rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-left hover:bg-[var(--bg-hover)]"
                  >
                    <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--text-muted)] tabular-nums">
                      <span className="truncate font-medium text-[var(--text-primary)]">{c.court_name}</span>
                      <span className="shrink-0">{c.decision_date}</span>
                    </div>
                    <div className="mt-1 line-clamp-2 text-[13px] text-[var(--text-secondary)]">{c.summary}</div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </article>
  );
}
