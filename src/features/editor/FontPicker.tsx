import { useEffect, useMemo, useRef, useState } from "react";
import { NavArrowDown, Search } from "iconoir-react";
import { ipc } from "@/lib/ipc";

const PINNED_FONTS = [
  "Times New Roman",
  "Arial",
  "Calibri",
  "Cambria",
  "Georgia",
  "PT Serif",
  "Golos Text",
  "Courier New",
];

interface FontPickerProps {
  value: string;
  onSelect: (font: string) => void;
}

export function FontPicker({ value, onSelect }: FontPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [fonts, setFonts] = useState<string[]>(PINNED_FONTS);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof ipc.listSystemFonts !== "function") return;
    void ipc.listSystemFonts().then((list) => {
      if (list.length > 0) setFonts(list);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? fonts.filter((f) => f.toLowerCase().includes(q)) : fonts;
    return list.slice(0, 120);
  }, [fonts, query]);

  const pinned = useMemo(
    () => (query.trim() ? [] : PINNED_FONTS.filter((f) => fonts.includes(f))),
    [fonts, query],
  );

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Шрифт документа"
        title={`Шрифт: ${value} (доступно ${fonts.length})`}
        className="inline-flex h-7 w-[152px] cursor-pointer items-center justify-between gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] font-normal text-[var(--text-primary)] hover:border-[var(--text-secondary)]"
      >
        <span className="truncate" style={{ fontFamily: `"${value}", serif` }}>
          {value}
        </span>
        <NavArrowDown width={12} height={12} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
      </button>

      {open && (
        <div className="anim-pop absolute top-full left-0 z-40 mt-1 w-[240px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]">
          <div className="mb-1.5 flex items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1">
            <Search width={13} height={13} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Поиск шрифта (${fonts.length})...`}
              className="w-full bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>

          <div className="max-h-[260px] overflow-y-auto">
            {pinned.length > 0 && (
              <div className="mb-1 border-b border-[var(--border-hairline)] pb-1">
                {pinned.map((f) => (
                  <button
                    key={`pin-${f}`}
                    type="button"
                    onClick={() => { onSelect(f); setOpen(false); setQuery(""); }}
                    style={{ fontFamily: `"${f}", sans-serif` }}
                    className={[
                      "block w-full cursor-pointer truncate rounded-[4px] px-2 py-1 text-left text-[13px]",
                      f === value
                        ? "bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {f}
                  </button>
                ))}
              </div>
            )}
            {filtered.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => { onSelect(f); setOpen(false); setQuery(""); }}
                style={{ fontFamily: `"${f}", sans-serif` }}
                className={[
                  "block w-full cursor-pointer truncate rounded-[4px] px-2 py-1 text-left text-[13px]",
                  f === value
                    ? "bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                {f}
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="px-2 py-3 text-center text-[12px] text-[var(--text-muted)]">Шрифт не найден</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
