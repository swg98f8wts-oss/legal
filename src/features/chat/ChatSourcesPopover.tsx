import { useEffect, useRef, useState, type ComponentType, type SVGProps } from "react";
import { Book, Check, ControlSlider, Folder, Globe, Journal, User } from "iconoir-react";
import type { ClientRecord } from "@/types/legal";
import type { ChatSourcesState } from "./ChatComposer";

interface ChatSourcesPopoverProps {
  clients: ClientRecord[];
  selectedClientId: string | null;
  onSelectClient: (clientId: string | null) => void;
  sources: ChatSourcesState;
  onToggleSource: (key: keyof ChatSourcesState) => void;
  disabled?: boolean;
}

const SOURCE_ROWS: Array<{
  key: keyof ChatSourcesState;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}> = [
  { key: "codes", label: "Кодексы РФ", Icon: Book },
  { key: "practice", label: "Судебная практика", Icon: Journal },
  { key: "files", label: "Файлы доверителя", Icon: Folder },
  { key: "web", label: "Интернет", Icon: Globe },
];

export function ChatSourcesPopover({
  clients,
  selectedClientId,
  onSelectClient,
  sources,
  onToggleSource,
  disabled = false,
}: ChatSourcesPopoverProps) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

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

  const activeCount =
    Number(sources.codes) + Number(sources.practice) + Number(sources.files) + Number(sources.web);
  const activeClient = clients.find((c) => c.id === selectedClientId) ?? null;

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-label="Источники и доверитель"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 text-[12px] font-normal whitespace-nowrap text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-45"
      >
        <ControlSlider width={14} height={14} strokeWidth={1.5} className="shrink-0" />
        <span className="max-w-[130px] truncate">
          {activeClient ? activeClient.short_name || activeClient.name : `Источники (${activeCount})`}
        </span>
      </button>

      {open && (
        <div className="anim-pop absolute bottom-full left-0 z-40 mb-2 w-[256px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-popover)]">
          <div className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
            Источники ответа
          </div>
          <div className="space-y-0.5">
            {SOURCE_ROWS.map(({ key, label, Icon }) => {
              const active = sources[key];
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onToggleSource(key)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <span className="flex items-center gap-2">
                    <Icon width={14} height={14} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                    <span>{label}</span>
                  </span>
                  <span
                    className={[
                      "inline-flex h-4 w-4 items-center justify-center rounded-[4px] border",
                      active
                        ? "border-[var(--text-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                        : "border-[var(--border-hairline)]",
                    ].join(" ")}
                  >
                    {active && <Check width={10} height={10} strokeWidth={2} />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="my-2 border-t border-[var(--border-hairline)]" />

          <label className="flex flex-col gap-1.5 px-2 pb-1 text-[11px] font-medium text-[var(--text-muted)]">
            <span className="flex items-center gap-1.5">
              <User width={12} height={12} strokeWidth={1.5} />
              <span>Доверитель</span>
            </span>
            <select
              aria-label="Доверитель"
              value={selectedClientId ?? ""}
              onChange={(e) => onSelectClient(e.target.value || null)}
              className="h-8 w-full cursor-pointer rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] font-normal text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
            >
              <option value="">Без доверителя</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.short_name || c.name}</option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
