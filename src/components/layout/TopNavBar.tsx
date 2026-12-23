import { ArrowLeft, ArrowRight, Minus, Plus } from "iconoir-react";
import { useAppStore, type AppRoute } from "@/store/useAppStore";
import { DEFAULT_UI_SCALE, useThemeStore } from "@/store/useThemeStore";
import { toast } from "@/store/useToastStore";

const ROUTE_LABELS: Record<AppRoute, string> = {
  chat: "Агент",
  vault: "ИИ-Архив",
  documents: "Документы",
  editor: "Редактор документа",
  laws: "Законы и кодексы",
  practice: "Судебная практика",
  clients: "Доверители",
  settings: "Настройки",
};

export function TopNavBar() {
  const activeRoute = useAppStore((s) => s.activeRoute);
  const navIndex = useAppStore((s) => s.navIndex);
  const navLen = useAppStore((s) => s.navHistory.length);
  const goBack = useAppStore((s) => s.goBack);
  const goForward = useAppStore((s) => s.goForward);
  const uiScale = useThemeStore((s) => s.uiScale);
  const stepUiScale = useThemeStore((s) => s.stepUiScale);
  const setUiScale = useThemeStore((s) => s.setUiScale);

  const canBack = navIndex > 0;
  const canForward = navIndex < navLen - 1;
  const pct = Math.round(uiScale * 100);

  function handleStep(delta: number) {
    const next = stepUiScale(delta);
    toast(`Масштаб интерфейса: ${Math.round(next * 100)}%`);
  }

  return (
    <header
      data-testid="top-nav-bar"
      className="no-print flex h-10 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3"
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={!canBack}
          onClick={goBack}
          title="Назад (Alt+←)"
          aria-label="Назад"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-30"
        >
          <ArrowLeft width={15} height={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          disabled={!canForward}
          onClick={goForward}
          title="Вперёд (Alt+→)"
          aria-label="Вперёд"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-30"
        >
          <ArrowRight width={15} height={15} strokeWidth={1.5} />
        </button>
        <span className="ml-2 text-[13px] font-medium text-[var(--text-secondary)]">
          {ROUTE_LABELS[activeRoute]}
        </span>
      </div>

      <div className="flex items-center gap-0.5" aria-label="Масштаб интерфейса">
        <button
          type="button"
          onClick={() => handleStep(-0.1)}
          title="Уменьшить интерфейс (Ctrl+-)"
          aria-label="Уменьшить интерфейс"
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <Minus width={13} height={13} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={() => { setUiScale(DEFAULT_UI_SCALE); toast(`Масштаб сброшен: ${Math.round(DEFAULT_UI_SCALE * 100)}%`); }}
          title="Сбросить масштаб (Ctrl+0)"
          className="tabular-nums h-6 cursor-pointer rounded-[4px] px-1.5 text-[12px] font-normal text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          {pct}%
        </button>
        <button
          type="button"
          onClick={() => handleStep(0.1)}
          title="Увеличить интерфейс (Ctrl++)"
          aria-label="Увеличить интерфейс"
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <Plus width={13} height={13} strokeWidth={1.5} />
        </button>
      </div>
    </header>
  );
}
