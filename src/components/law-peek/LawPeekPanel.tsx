import { useEffect, useState } from "react";
import { Check, Copy, Xmark } from "iconoir-react";
import { LawPeekNormTab } from "@/components/law-peek/LawPeekNormTab";
import { LawPeekPracticeTab } from "@/components/law-peek/LawPeekPracticeTab";
import { Button } from "@/components/ui/Button";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import type { ArticleDetail, PracticeCase } from "@/types/legal";

export function LawPeekPanel() {
  const lawPeek = useAppStore((s) => s.lawPeek);
  const closeLawPeek = useAppStore((s) => s.closeLawPeek);
  const editorInsertText = useAppStore((s) => s.editorInsertText);

  const [tab, setTab] = useState<"norm" | "practice">("norm");
  const [article, setArticle] = useState<ArticleDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cases, setCases] = useState<PracticeCase[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!lawPeek) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeLawPeek(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lawPeek, closeLawPeek]);

  useEffect(() => {
    if (!lawPeek) return;
    let cancelled = false;
    setTab("norm");
    setLoading(true);
    setMissing(false);
    setArticle(null);
    setCases([]);

    const articleRef = `${lawPeek.codeId}:${lawPeek.articleNum}`;
    const artPromise = typeof ipc.getArticle === "function"
      ? ipc.getArticle(lawPeek.codeId, lawPeek.articleNum, lawPeek.clauseNum)
      : Promise.reject(new Error("unavailable"));
    const pracPromise = typeof ipc.searchPractice === "function"
      ? ipc.searchPractice({ article: articleRef, limit: 10 })
      : Promise.resolve([]);
    Promise.allSettled([artPromise, pracPromise]).then(([artRes, pracRes]) => {
      if (cancelled) return;
      if (artRes.status === "fulfilled") setArticle(artRes.value);
      else setMissing(true);
      if (pracRes.status === "fulfilled") setCases(pracRes.value);
      setLoading(false);
    });

    return () => { cancelled = true; };
  }, [lawPeek]);

  if (!lawPeek) return null;

  const targetClause = lawPeek.clauseNum ?? article?.highlight_clause ?? null;
  const headerLabel = article
    ? `ст. ${article.article_num} ${article.code_title || article.short_code}`
    : `ст. ${lawPeek.articleNum} (${lawPeek.codeId})`;

  function buildCitationSnippet(): string {
    if (!article) return headerLabel;
    const codeLabel = article.code_title || article.short_code;
    const matched = targetClause
      ? article.clauses.find((c) => (c.num ?? c.clause_num) === targetClause)
      : null;
    if (matched) {
      const num = matched.num ?? matched.clause_num ?? targetClause;
      return `п. ${num} ст. ${article.article_num} ${codeLabel}: «${matched.text}»`;
    }
    return `ст. ${article.article_num} ${codeLabel} «${article.title}»`;
  }

  function handleInsert(text: string) {
    if (editorInsertText) editorInsertText(text);
    else void navigator.clipboard?.writeText(text);
  }

  function handleCopy() {
    void navigator.clipboard?.writeText(buildCitationSnippet());
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <aside
      aria-label="Просмотр нормы права"
      className="anim-panel-right no-print flex h-full w-[380px] max-w-[42vw] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)]"
    >
      <div className="flex items-start justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="min-w-0">
          <div className="text-[14px] font-medium text-[var(--text-primary)]">{headerLabel}</div>
          {article?.title && (
            <div className="mt-0.5 line-clamp-2 text-[12px] font-normal text-[var(--text-muted)]">
              {article.title}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={closeLawPeek}
          aria-label="Закрыть панель нормы"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <Xmark width={16} height={16} strokeWidth={1.5} />
        </button>
      </div>

      <div className="flex border-b border-[var(--border-hairline)] px-4">
        {(["norm", "practice"] as const).map((key) => {
          const active = tab === key;
          const label = key === "norm" ? "Текст нормы" : `Практика (${cases.length})`;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={[
                "mr-4 border-b-2 py-2 text-[13px] transition-colors duration-[var(--duration-fast)] cursor-pointer",
                active
                  ? "border-[var(--text-primary)] font-medium text-[var(--text-primary)]"
                  : "border-transparent font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {tab === "practice" ? (
          <LawPeekPracticeTab cases={cases} loading={loading} onInsertRef={handleInsert} />
        ) : (
          <LawPeekNormTab article={article} targetClause={targetClause} loading={loading} missing={missing} />
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] px-4 py-2.5">
        <Button size="sm" variant="primary" disabled={loading || !article} onClick={() => handleInsert(buildCitationSnippet())}>
          Вставить цитату
        </Button>
        <Button size="sm" variant="secondary" disabled={loading || !article} onClick={handleCopy}>
          {copied ? <Check width={14} height={14} strokeWidth={1.5} /> : <Copy width={14} height={14} strokeWidth={1.5} />}
          <span>{copied ? "Скопировано" : "Копировать"}</span>
        </Button>
      </div>
    </aside>
  );
}
