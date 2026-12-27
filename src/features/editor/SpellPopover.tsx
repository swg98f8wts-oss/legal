import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { Check, Plus, Xmark } from "iconoir-react";
import type { SpellTypoHit } from "@/features/editor/extensions/RussianSpellcheckExtension";
import { getRussianSuggestions } from "@/features/editor/spellcheckEngine";

interface SpellPopoverProps {
  hit: SpellTypoHit;
  onReplace: (replacement: string) => void;
  onAddToDict: (word: string) => void;
  onClose: () => void;
}

export function SpellPopover({ hit, onReplace, onAddToDict, onClose }: SpellPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const suggestions = useMemo(() => getRussianSuggestions(hit.word), [hit.word]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const onMouseDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) onClose();
    };
    const onScroll = (e: Event) => {
      if (popoverRef.current && e.target instanceof Node && popoverRef.current.contains(e.target)) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [onClose]);

  const left = Math.min(Math.max(12, hit.x), (typeof window !== "undefined" ? window.innerWidth : 900) - 230);
  const top = Math.min(hit.y, (typeof window !== "undefined" ? window.innerHeight : 700) - 220);

  const content = (
    <div
      ref={popoverRef}
      role="menu"
      aria-label="Исправление орфографии"
      style={{ left, top }}
      className="anim-pop no-print fixed z-50 w-[216px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]"
    >
      <div className="flex items-center justify-between px-2 py-1 text-[11px] text-[var(--text-muted)]">
        <span className="truncate">«{hit.word}»</span>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClose}
          aria-label="Закрыть"
          className="cursor-pointer hover:text-[var(--text-primary)]"
        >
          <Xmark width={12} height={12} strokeWidth={1.5} />
        </button>
      </div>

      {suggestions.length > 0 ? (
        <div className="space-y-0.5">
          {suggestions.map((sug) => (
            <button
              key={sug}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onReplace(sug)}
              className="flex w-full cursor-pointer items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Check width={12} height={12} strokeWidth={1.75} className="text-[var(--text-muted)]" />
              <span>{sug}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="px-2.5 py-1.5 text-[12px] text-[var(--text-muted)]">Варианты не найдены</div>
      )}

      <div className="my-1 border-t border-[var(--border-hairline)]" />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onAddToDict(hit.word)}
        className="flex w-full cursor-pointer items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-left text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
      >
        <Plus width={12} height={12} strokeWidth={1.5} />
        <span>Добавить в словарь</span>
      </button>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
