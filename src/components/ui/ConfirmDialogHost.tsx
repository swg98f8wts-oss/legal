import { useEffect } from "react";
import { useConfirmStore } from "@/store/useConfirmStore";

export function ConfirmDialogHost() {
  const current = useConfirmStore((s) => s.current);
  const close = useConfirmStore((s) => s.close);

  useEffect(() => {
    if (!current) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, close]);

  if (!current) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close(false);
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        className="anim-pop w-full max-w-[400px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-popover)]"
      >
        <h2
          id="confirm-dialog-title"
          className="text-[16px] leading-[1.3] font-medium text-[var(--text-primary)]"
        >
          {current.title}
        </h2>
        <p
          id="confirm-dialog-desc"
          className="mt-2 text-[13px] leading-[1.5] font-normal text-[var(--text-muted)]"
        >
          {current.description}
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => close(false)}
            className="inline-flex h-8 cursor-pointer items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            {current.cancelLabel ?? "Отмена"}
          </button>
          <button
            type="button"
            onClick={() => close(true)}
            className={[
              "inline-flex h-8 cursor-pointer items-center justify-center rounded-[6px] px-3.5 text-[13px] font-medium transition-opacity hover:opacity-90",
              current.danger !== false
                ? "bg-[#DC2626] text-white"
                : "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]",
            ].join(" ")}
          >
            {current.confirmLabel ?? "Удалить"}
          </button>
        </div>
      </div>
    </div>
  );
}
