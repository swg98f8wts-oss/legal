import { useEffect, useRef, useState } from "react";
import { Search, Xmark } from "iconoir-react";
import { CommandHitRow } from "@/components/command/CommandHitRow";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import type { GlobalSearchHit } from "@/types/legal";

export function CommandPalette() {
  const {
    commandPaletteOpen: open,
    setCommandPaletteOpen: setOpen,
    openDocument, openClient, openLawPeek, openVault, setRoute,
  } = useAppStore();

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<GlobalSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setHits([]);
      setSelectedIndex(0);
      setLoading(false);
    } else {
      inputRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setHits([]); setSelectedIndex(0); setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const results = await ipc.globalSearch(trimmed, 6);
        if (!cancelled) { setHits(results); setSelectedIndex(0); }
      } catch {
        if (!cancelled) setHits([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 120);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [open, query]);

  if (!open) return null;

  function selectHit(hit: GlobalSearchHit) {
    setOpen(false);
    if (hit.entity === "article") {
      openLawPeek({ codeId: hit.subtitle, articleNum: hit.extra ?? "" });
    } else if (hit.entity === "document") {
      openDocument(hit.id);
    } else if (hit.entity === "client") {
      openClient(hit.id);
    } else if (hit.entity === "practice") {
      setRoute("practice");
    } else if (hit.entity === "template") {
      setRoute("documents");
    } else if (hit.entity === "vault") {
      openVault(hit.id);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown" && hits.length > 0) {
      e.preventDefault();
      setSelectedIndex((i) => (i + 1) % hits.length);
    } else if (e.key === "ArrowUp" && hits.length > 0) {
      e.preventDefault();
      setSelectedIndex((i) => (i - 1 + hits.length) % hits.length);
    } else if (e.key === "Enter" && hits[selectedIndex]) {
      e.preventDefault();
      selectHit(hits[selectedIndex]);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 px-4 pt-[14vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Быстрый поиск"
        onKeyDown={handleKeyDown}
        className="anim-pop w-full max-w-[580px] overflow-hidden rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex h-12 items-center gap-2.5 border-b border-[var(--border-hairline)] px-3.5">
          <Search width={16} height={16} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по законам, документам, практике и доверителям..."
            className="h-full w-full bg-transparent text-[14px] font-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Закрыть поиск"
            className="flex h-6 w-6 items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Xmark width={15} height={15} strokeWidth={1.5} />
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-1.5">
          {!query.trim() && (
            <div className="px-3 py-6 text-center text-[13px] text-[var(--text-muted)]">
              Введите номер статьи, название документа или имя доверителя
            </div>
          )}
          {query.trim() && loading && hits.length === 0 && (
            <div className="px-3 py-6 text-center text-[13px] text-[var(--text-muted)]">
              Поиск...
            </div>
          )}
          {query.trim() && !loading && hits.length === 0 && (
            <div className="px-3 py-6 text-center text-[13px] text-[var(--text-muted)]">
              Ничего не найдено
            </div>
          )}
          {hits.map((hit, idx) => (
            <CommandHitRow
              key={`${hit.entity}-${hit.id}`}
              hit={hit}
              selected={idx === selectedIndex}
              onSelect={selectHit}
              onHover={() => setSelectedIndex(idx)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
