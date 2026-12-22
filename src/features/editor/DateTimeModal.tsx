import { useEffect, useMemo, useState } from "react";
import { Xmark } from "iconoir-react";

const MONTHS_GEN = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function buildDateFormats(now: Date): string[] {
  const d = now.getDate();
  const dd = pad2(d);
  const mm = pad2(now.getMonth() + 1);
  const yyyy = now.getFullYear();
  const month = MONTHS_GEN[now.getMonth()];
  const hh = pad2(now.getHours());
  const min = pad2(now.getMinutes());
  return [
    `${dd}.${mm}.${yyyy}`,
    `${d} ${month} ${yyyy} г.`,
    `«${dd}» ${month} ${yyyy} г.`,
    `${d} ${month} ${yyyy} года`,
    `${dd}.${mm}.${yyyy} ${hh}:${min}`,
    `${hh}:${min}`,
  ];
}

interface DateTimeModalProps {
  onInsert: (formatted: string) => void;
  onClose: () => void;
}

export function DateTimeModal({ onInsert, onClose }: DateTimeModalProps) {
  const formats = useMemo(() => buildDateFormats(new Date()), []);
  const [selected, setSelected] = useState(formats[2]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Дата и время"
        className="anim-pop w-full max-w-[380px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-popover)]"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[16px] font-medium text-[var(--text-primary)]">Дата и время</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]">
            <Xmark width={15} height={15} strokeWidth={1.5} />
          </button>
        </div>

        <div className="mb-1.5 text-[12px] text-[var(--text-muted)]">Доступные форматы (РФ):</div>
        <div className="flex flex-col gap-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1.5">
          {formats.map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setSelected(fmt)}
              onDoubleClick={() => { onInsert(fmt); onClose(); }}
              className={[
                "tabular-nums cursor-pointer rounded-[6px] px-3 py-1.5 text-left text-[13px]",
                selected === fmt
                  ? "bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {fmt}
            </button>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="h-8 cursor-pointer rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
            Отмена
          </button>
          <button
            type="button"
            onClick={() => { onInsert(selected); onClose(); }}
            className="h-8 cursor-pointer rounded-[6px] bg-[var(--btn-primary-bg)] px-4 text-[13px] font-medium text-[var(--btn-primary-fg)] hover:opacity-90"
          >
            Вставить
          </button>
        </div>
      </div>
    </div>
  );
}
