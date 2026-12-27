import { Xmark } from "iconoir-react";
import { useToastStore } from "@/store/useToastStore";

export function ToastHost() {
  const items = useToastStore((s) => s.items);
  const dismiss = useToastStore((s) => s.dismiss);

  if (items.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="no-print pointer-events-none fixed top-14 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2"
    >
      {items.map((item) => (
        <div
          key={item.id}
          role="status"
          className={[
            "anim-toast pointer-events-auto flex max-w-[360px] items-center gap-2.5 rounded-[8px] border bg-[var(--bg-elevated)] px-3.5 py-2.5 text-[13px] font-normal shadow-[var(--shadow-popover)]",
            item.tone === "danger"
              ? "border-[var(--status-danger)] text-[var(--status-danger)]"
              : "border-[var(--border-hairline)] text-[var(--text-primary)]",
          ].join(" ")}
        >
          <span className="leading-[1.35]">{item.message}</span>
          <button
            type="button"
            onClick={() => dismiss(item.id)}
            aria-label="Закрыть уведомление"
            className="shrink-0 cursor-pointer rounded-[4px] p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Xmark width={13} height={13} strokeWidth={1.5} />
          </button>
        </div>
      ))}
    </div>
  );
}
