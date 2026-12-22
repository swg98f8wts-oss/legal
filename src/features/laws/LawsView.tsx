import { useCallback, useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { LawReaderPane } from "@/features/laws/LawReaderPane";
import { PravoSyncTab } from "@/features/laws/PravoSyncTab";
import { VirtualizedArticleList, type ArticleListRow } from "@/features/laws/VirtualizedArticleList";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import type { ArticleDetail, ArticleSummary, CodeRecord, LawSearchItem } from "@/types/legal";

export function LawsView() {
  const openPracticeForArticle = useAppStore((s) => s.openPracticeForArticle);
  const corpusVersion = useAppStore((s) => s.corpusVersion);
  const [tab, setTab] = useState<"codes" | "pravo">("codes");
  const [codes, setCodes] = useState<CodeRecord[]>([]);
  const [selectedCodeId, setSelectedCodeId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [articles, setArticles] = useState<ArticleSummary[]>([]);
  const [searchItems, setSearchItems] = useState<LawSearchItem[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [articleDetail, setArticleDetail] = useState<ArticleDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadCodes = useCallback(async () => {
    const list = await ipc.listCodes();
    setCodes(list);
  }, []);

  useEffect(() => { void loadCodes().catch(() => {}); }, [loadCodes, corpusVersion]);

  const loadArticle = useCallback(async (codeId: string, articleNum: string) => {
    setSelectedKey(`${codeId}:${articleNum}`);
    setDetailLoading(true);
    try { setArticleDetail(await ipc.getArticle(codeId, articleNum, null)); }
    catch { setArticleDetail(null); }
    finally { setDetailLoading(false); }
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    let cancelled = false;
    setListLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        if (trimmed) {
          const res = await ipc.searchLaws(trimmed, selectedCodeId, 100);
          if (!cancelled) setSearchItems(res.items);
        } else if (selectedCodeId) {
          const list = await ipc.listCodeArticles(selectedCodeId);
          if (!cancelled) {
            setArticles(list);
            setSearchItems([]);
            if (list[0]) void loadArticle(list[0].code_id, list[0].article_num);
            else setArticleDetail(null);
          }
        } else {
          if (!cancelled) { setArticles([]); setSearchItems([]); }
        }
      } catch {
        if (!cancelled) { setArticles([]); setSearchItems([]); }
      } finally {
        if (!cancelled) setListLoading(false);
      }
    }, trimmed ? 150 : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, selectedCodeId, corpusVersion, loadArticle]);

  const codeTitleById = useMemo(() => new Map(codes.map((c) => [c.id, c.title])), [codes]);
  const totalArticles = useMemo(() => codes.reduce((sum, c) => sum + c.article_count, 0), [codes]);

  const rows: ArticleListRow[] = useMemo(() => {
    if (query.trim()) {
      return searchItems.map((it) => ({
        key: `${it.code_id}:${it.article_num}`, codeId: it.code_id, articleNum: it.article_num,
        label: `ст. ${it.article_num} ${codeTitleById.get(it.code_id) ?? it.short_code}`,
        title: it.title || it.snippet, status: it.status,
      }));
    }
    return articles.map((a) => ({
      key: `${a.code_id}:${a.article_num}`, codeId: a.code_id, articleNum: a.article_num,
      label: `Статья ${a.article_num}`, title: a.title, status: a.status,
    }));
  }, [query, searchItems, articles, codeTitleById]);

  const emptyText = query.trim()
    ? "Статьи по запросу не найдены."
    : selectedCodeId === null
      ? "Введите запрос для поиска по всем кодексам или выберите кодекс слева."
      : "В выбранном кодексе нет статей.";

  return (
    <section className="flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <header className="shrink-0 border-b border-[var(--border-hairline)] px-8 pt-6">
        <h1 className="text-[28px] leading-[1.15] font-normal text-[var(--text-primary)]">Законы</h1>
        <div className="mt-3 flex gap-6">
          {(["codes", "pravo"] as const).map((key) => (
            <button key={key} type="button" onClick={() => setTab(key)} className={["cursor-pointer border-b-2 pb-2.5 text-[14px] transition-colors duration-[var(--duration-fast)]", tab === key ? "border-[var(--text-primary)] font-medium text-[var(--text-primary)]" : "border-transparent font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"].join(" ")}>
              {key === "codes" ? "Кодексы РФ" : "Обновления pravo.gov.ru"}
            </button>
          ))}
        </div>
      </header>

      {tab === "pravo" ? (
        <PravoSyncTab onImported={() => void loadCodes()} />
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <aside className="flex w-[280px] shrink-0 flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="border-b border-[var(--border-hairline)] p-3">
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск статьи или нормы..." aria-label="Поиск по кодексам РФ" />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
              <button type="button" onClick={() => setSelectedCodeId(null)} className={["flex w-full cursor-pointer items-center justify-between gap-2 rounded-[4px] px-2.5 py-2 text-left transition-colors duration-[var(--duration-fast)]", selectedCodeId === null ? "bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]" : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"].join(" ")}>
                <span className="min-w-0 truncate text-[13px]">Все кодексы</span>
                <span className="shrink-0 text-[11px] text-[var(--text-muted)] tabular-nums">{totalArticles}</span>
              </button>
              {codes.map((c) => (
                <button key={c.id} type="button" title={c.full_title || c.title} onClick={() => setSelectedCodeId(c.id)} className={["flex w-full cursor-pointer items-center justify-between gap-2 rounded-[4px] px-2.5 py-2 text-left transition-colors duration-[var(--duration-fast)]", selectedCodeId === c.id ? "bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]" : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"].join(" ")}>
                  <span className="min-w-0 truncate text-[13px]">{c.title}</span>
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)] tabular-nums">{c.article_count}</span>
                </button>
              ))}
            </div>
          </aside>

          <div className="w-[300px] shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <VirtualizedArticleList rows={rows} selectedKey={selectedKey} loading={listLoading} emptyText={emptyText} onSelect={(row) => void loadArticle(row.codeId, row.articleNum)} />
          </div>

          <div className="min-w-0 flex-1">
            <LawReaderPane article={articleDetail} loading={detailLoading} onOpenPractice={openPracticeForArticle} />
          </div>
        </div>
      )}
    </section>
  );
}
