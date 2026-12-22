import { useEffect, useMemo, useState } from "react";
import { Refresh } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CaseDetailPanel } from "@/features/practice/CaseDetailPanel";
import {
  CATEGORY_LABELS, CATEGORY_OPTIONS, COURT_LEVEL_LABELS,
  LEVEL_OPTIONS, normalizeArticleFilter,
} from "@/features/practice/practiceLabels";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "@/store/useToastStore";
import type { PracticeCase } from "@/types/legal";

export function PracticeView() {
  const practiceArticleFilter = useAppStore((s) => s.practiceArticleFilter);
  const setPracticeArticleFilter = useAppStore((s) => s.setPracticeArticleFilter);
  const practiceVersion = useAppStore((s) => s.practiceVersion);
  const bumpPracticeVersion = useAppStore((s) => s.bumpPracticeVersion);

  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("");
  const [articleInput, setArticleInput] = useState("");
  const [category, setCategory] = useState("");
  const [year, setYear] = useState("");
  const [cases, setCases] = useState<PracticeCase[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if (!practiceArticleFilter) return;
    setArticleInput(practiceArticleFilter);
    setPracticeArticleFilter(null);
  }, [practiceArticleFilter, setPracticeArticleFilter]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const results = await ipc.searchPractice({
          q: query.trim() || null,
          article: normalizeArticleFilter(articleInput),
          level: level === "plenum" ? null : level || null,
          limit: 100,
        });
        if (!cancelled) setCases(results);
      } catch {
        if (!cancelled) setCases([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 140);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, level, articleInput, practiceVersion]);

  async function handleSyncKsrf() {
    if (syncing || typeof ipc.syncKsrfPractice !== "function") return;
    setSyncing(true);
    try {
      const rep = await ipc.syncKsrfPractice();
      bumpPracticeVersion();
      toast(`Обновлено постановлений КС РФ: ${rep.inserted_or_updated}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Не удалось синхронизировать практику КС РФ", "danger");
    } finally {
      setSyncing(false);
    }
  }

  const filtered = useMemo(() => {
    const trimmedYear = year.trim();
    return cases.filter((c) => {
      if (level === "plenum" && c.court_level !== "plenum" && !c.case_number.toLowerCase().includes("пленум")) return false;
      if (category && c.category !== category) return false;
      if (trimmedYear && !c.decision_date.startsWith(trimmedYear)) return false;
      return true;
    });
  }, [cases, level, category, year]);

  const selectedCase = useMemo(
    () => filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? null,
    [filtered, selectedId],
  );

  return (
    <section className="flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <header className="shrink-0 border-b border-[var(--border-hairline)] px-8 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h1 className="text-[28px] leading-[1.15] font-normal text-[var(--text-primary)]">Судебная практика</h1>
            {filtered.length > 0 && (
              <span className="tabular-nums text-[12px] text-[var(--text-muted)]">
                Показано: {filtered.length}
              </span>
            )}
          </div>
          <Button size="sm" variant="secondary" disabled={syncing} onClick={() => void handleSyncKsrf()}>
            <Refresh width={14} height={14} strokeWidth={1.5} className={syncing ? "animate-spin" : ""} />
            <span>{syncing ? "Обновление..." : "Обновить (КС РФ)"}</span>
          </Button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="min-w-[220px] flex-1">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по ключевым словам, номеру дела или позиции..." aria-label="Поиск судебной практики" />
          </div>
          <select aria-label="Инстанция" value={level} onChange={(e) => setLevel(e.target.value)} className="h-8 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)]">
            {LEVEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <div className="w-[150px]">
            <Input value={articleInput} onChange={(e) => setArticleInput(e.target.value)} placeholder="Статья (395 ГК РФ)" aria-label="Фильтр по статье" />
          </div>
          <select aria-label="Категория" value={category} onChange={(e) => setCategory(e.target.value)} className="h-8 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)]">
            {CATEGORY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <div className="w-[88px]">
            <Input value={year} onChange={(e) => setYear(e.target.value)} placeholder="Год" aria-label="Год решения" className="tabular-nums" />
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="w-[380px] shrink-0 overflow-y-auto border-r border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {loading ? (
            <div className="px-4 py-8 text-center text-[13px] text-[var(--text-muted)]">Поиск дел...</div>
          ) : filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-[13px] text-[var(--text-muted)]">Судебные акты по заданным фильтрам не найдены.</div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={[
                    "flex w-full cursor-pointer flex-col items-start px-4 py-3 text-left transition-colors duration-[var(--duration-fast)]",
                    selectedCase?.id === item.id ? "bg-[var(--bg-hover)]" : "hover:bg-[var(--bg-hover)]",
                  ].join(" ")}
                >
                  <div className="flex w-full items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] tabular-nums">
                    <span className="flex items-center gap-2">
                      <span>{COURT_LEVEL_LABELS[item.court_level] ?? item.court_level}</span>
                      <span>{CATEGORY_LABELS[item.category] ?? item.category}</span>
                    </span>
                    <span>{item.decision_date}</span>
                  </div>
                  <div className="mt-1 text-[13px] font-medium text-[var(--text-primary)]">{item.case_number}</div>
                  <div className="mt-0.5 line-clamp-2 text-[12px] font-normal text-[var(--text-secondary)]">{item.title}</div>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <CaseDetailPanel item={selectedCase} />
        </div>
      </div>
    </section>
  );
}
