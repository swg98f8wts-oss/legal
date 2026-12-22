import { Minus, Plus } from "iconoir-react";

interface EditorStatusBarProps {
  wordCount: number;
  charCount: number;
  saveStatus: string;
  sheetZoom: number;
  onChangeZoom: (next: number) => void;
}

export function EditorStatusBar({
  wordCount,
  charCount,
  saveStatus,
  sheetZoom,
  onChangeZoom,
}: EditorStatusBarProps) {
  const estPages = Math.max(1, Math.ceil(charCount / 2200));
  const pct = Math.round(sheetZoom * 100);

  return (
    <footer className="no-print flex h-8 shrink-0 items-center justify-between border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 text-[12px] font-normal text-[var(--text-muted)]">
      <div className="tabular-nums flex items-center gap-4">
        <span>Стр. ~{estPages}</span>
        <span>Слов: {wordCount}</span>
        <span>Знаков: {charCount}</span>
        <span className="text-[var(--text-secondary)]">Ctrl+Клик по статье — открыть норму</span>
      </div>

      <div className="flex items-center gap-3">
        <span>{saveStatus}</span>
        <div className="flex items-center gap-1" aria-label="Масштаб листа">
          <button
            type="button"
            onClick={() => onChangeZoom(Math.max(0.75, Math.round((sheetZoom - 0.1) * 100) / 100))}
            aria-label="Уменьшить лист"
            className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-[4px] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Minus width={12} height={12} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => onChangeZoom(1)}
            title="Сбросить масштаб листа"
            className="tabular-nums h-5 cursor-pointer rounded-[4px] px-1 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {pct}%
          </button>
          <button
            type="button"
            onClick={() => onChangeZoom(Math.min(1.5, Math.round((sheetZoom + 0.1) * 100) / 100))}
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
