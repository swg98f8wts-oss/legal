import { useEffect, useState } from "react";
import { Xmark } from "iconoir-react";

export interface PageMargins {
  topMm: number;
  rightMm: number;
  bottomMm: number;
  leftMm: number;
}

export const DEFAULT_MARGINS: PageMargins = {
  topMm: 20,
  rightMm: 15,
  bottomMm: 20,
  leftMm: 30,
};

const PRESETS: Array<{ label: string; sub: string; margins: PageMargins }> = [
  { label: "ГОСТ РФ (Суды)", sub: "В: 20  Н: 20  Л: 30  П: 15 мм", margins: { topMm: 20, rightMm: 15, bottomMm: 20, leftMm: 30 } },
  { label: "Обычные Word", sub: "Все поля 25,4 мм (1 дюйм)", margins: { topMm: 25.4, rightMm: 25.4, bottomMm: 25.4, leftMm: 25.4 } },
  { label: "Узкие", sub: "Все поля 12,7 мм", margins: { topMm: 12.7, rightMm: 12.7, bottomMm: 12.7, leftMm: 12.7 } },
  { label: "Широкие", sub: "В/Н: 25  Л/П: 50 мм", margins: { topMm: 25, rightMm: 50, bottomMm: 25, leftMm: 50 } },
];

interface MarginsModalProps {
  value: PageMargins;
  onApply: (next: PageMargins) => void;
  onClose: () => void;
}

export function MarginsModal({ value, onApply, onClose }: MarginsModalProps) {
  const [draft, setDraft] = useState<PageMargins>(value);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function setField(key: keyof PageMargins, raw: string) {
    const num = Number(raw);
    if (!Number.isFinite(num)) return;
    setDraft((prev) => ({ ...prev, [key]: Math.max(5, Math.min(70, num)) }));
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Поля страницы"
        className="anim-pop w-full max-w-[440px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-popover)]"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[16px] font-medium text-[var(--text-primary)]">Поля страницы</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]">
            <Xmark width={15} height={15} strokeWidth={1.5} />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setDraft(p.margins)}
              className="cursor-pointer rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-left hover:border-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
            >
              <div className="text-[13px] font-medium text-[var(--text-primary)]">{p.label}</div>
              <div className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">{p.sub}</div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 text-[12px] text-[var(--text-secondary)]">
          {([
            ["topMm", "Верхнее (мм)"],
            ["bottomMm", "Нижнее (мм)"],
            ["leftMm", "Левое (мм)"],
            ["rightMm", "Правое (мм)"],
          ] as const).map(([key, label]) => (
            <label key={key} className="flex flex-col gap-1">
              <span>{label}</span>
              <input
                type="number"
                step="0.5"
                min={5}
                max={70}
                value={draft[key]}
                onChange={(e) => setField(key, e.target.value)}
                className="tabular-nums h-8 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
              />
            </label>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="h-8 cursor-pointer rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
            Отмена
          </button>
          <button type="button" onClick={() => { onApply(draft); onClose(); }} className="h-8 cursor-pointer rounded-[6px] bg-[var(--btn-primary-bg)] px-4 text-[13px] font-medium text-[var(--btn-primary-fg)] hover:opacity-90">
            Применить
          </button>
        </div>
      </div>
    </div>
  );
}
