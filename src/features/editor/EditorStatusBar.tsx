import { Check, Minus, Plus } from "iconoir-react";

interface EditorStatusBarProps {
  currentPage: number;
  pageCount: number;
  wordCount: number;
  charCount: number;
  saveStatus: string;
  spellcheckEnabled: boolean;
  onToggleSpellcheck: () => void;
  sheetZoom: number;
  onChangeZoom: (next: number) => void;
}

export function EditorStatusBar({
  currentPage,
  pageCount,
  wordCount,
  charCount,
  saveStatus,
  spellcheckEnabled,
  onToggleSpellcheck,
  sheetZoom,
  onChangeZoom,
}: EditorStatusBarProps) {
  const pct = Math.round(sheetZoom * 100);

  return (
    <footer className="no-print flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-1 text-[12px] font-normal text-[var(--text-muted)]">
      <div className="tabular-nums flex flex-wrap items-center gap-x-4 gap-y-0.5 whitespace-nowrap">
        <span>Стр. {currentPage} из {pageCount}</span>
        <span>Слов: {wordCount}</span>
        <span>Знаков: {charCount}</span>
        <button
          type="button"
          onClick={onToggleSpellcheck}
          className={[
            "inline-flex cursor-pointer items-center gap-1 rounded-[4px] px-1.5 py-0.5 hover:bg-[var(--bg-hover)]",
            spellcheckEnabled ? "text-[var(--text-secondary)]" : "text-[var(--text-muted)] line-through",
          ].join(" ")}
          title="Включить или отключить проверку русской орфографии"
        >
          {spellcheckEnabled && <Check width={12} height={12} strokeWidth={1.75} />}
          <span>Орфография (RU)</span>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-3 whitespace-nowrap">
        <span className="sr-only">{saveStatus}</span>
        <div className="flex items-center gap-1" aria-label="Масштаб листа" title="Ctrl + колёсико мыши">
          <button
            type="button"
            onClick={() => onChangeZoom(Math.max(0.5, Math.round((sheetZoom - 0.1) * 100) / 100))}
            aria-label="Уменьшить лист"
            className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-[4px] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Minus width={12} height={12} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => onChangeZoom(1)}
            title="Сбросить масштаб листа (100%)"
            className="tabular-nums h-5 cursor-pointer rounded-[4px] px-1 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {pct}%
          </button>
          <button
            type="button"
            onClick={() => onChangeZoom(Math.min(2, Math.round((sheetZoom + 0.1) * 100) / 100))}
            aria-label="Увеличить лист"
            className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-[4px] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Plus width={12} height={12} strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </footer>
  );
}
