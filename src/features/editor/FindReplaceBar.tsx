import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { NavArrowDown, NavArrowUp, Xmark } from "iconoir-react";
import { toast } from "@/store/useToastStore";

interface FindReplaceBarProps {
  editor: Editor;
  onClose: () => void;
}

interface MatchRange {
  from: number;
  to: number;
}

function findMatches(editor: Editor, needle: string): MatchRange[] {
  const q = needle.trim().toLowerCase();
  if (!q) return [];
  const hits: MatchRange[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const hay = node.text.toLowerCase();
    let idx = 0;
    while ((idx = hay.indexOf(q, idx)) !== -1) {
      hits.push({ from: pos + idx, to: pos + idx + q.length });
      idx += q.length;
    }
  });
  return hits;
}

export function FindReplaceBar({ editor, onClose }: FindReplaceBarProps) {
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [index, setIndex] = useState(0);

  const matches = findMatches(editor, query);
  const safeIdx = matches.length > 0 ? index % matches.length : 0;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function jumpTo(targetIdx: number) {
    if (matches.length === 0) return;
    const next = (targetIdx + matches.length) % matches.length;
    setIndex(next);
    const m = matches[next];
    editor.chain().focus().setTextSelection({ from: m.from, to: m.to }).scrollIntoView().run();
  }

  function replaceCurrent() {
    if (matches.length === 0) return;
    const m = matches[safeIdx];
    editor.chain().focus().insertContentAt({ from: m.from, to: m.to }, replacement).run();
  }

  function replaceAll() {
    if (matches.length === 0) return;
    const tr = editor.state.tr;
    for (let i = matches.length - 1; i >= 0; i -= 1) {
      tr.insertText(replacement, matches[i].from, matches[i].to);
    }
    editor.view.dispatch(tr);
    toast(`Заменено совпадений: ${matches.length}`);
  }

  return (
    <div className="anim-pop no-print flex flex-wrap items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2 text-[12px]">
      <input
        autoFocus
        value={query}
        onChange={(e) => { setQuery(e.target.value); setIndex(0); }}
        onKeyDown={(e) => { if (e.key === "Enter") jumpTo(safeIdx + 1); }}
        placeholder="Найти в документе..."
        className="h-7 w-[200px] rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
      />
      <span className="tabular-nums min-w-[44px] text-[var(--text-muted)]">
        {matches.length > 0 ? `${safeIdx + 1}/${matches.length}` : "0/0"}
      </span>
      <button type="button" onClick={() => jumpTo(safeIdx - 1)} disabled={matches.length === 0} title="Предыдущее" className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-35">
        <NavArrowUp width={13} height={13} strokeWidth={1.5} />
      </button>
      <button type="button" onClick={() => jumpTo(safeIdx + 1)} disabled={matches.length === 0} title="Следующее" className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-35">
        <NavArrowDown width={13} height={13} strokeWidth={1.5} />
      </button>
      <input
        value={replacement}
        onChange={(e) => setReplacement(e.target.value)}
        placeholder="Заменить на..."
        className="h-7 w-[180px] rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
      />
      <button type="button" onClick={replaceCurrent} disabled={matches.length === 0} className="h-7 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] px-2.5 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35">
        Заменить
      </button>
      <button type="button" onClick={replaceAll} disabled={matches.length === 0} className="h-7 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] px-2.5 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35">
        Заменить все
      </button>
      <button type="button" onClick={onClose} aria-label="Закрыть поиск" className="ml-auto inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
        <Xmark width={14} height={14} strokeWidth={1.5} />
      </button>
    </div>
  );
}
