import type { ComponentType, ReactNode, SVGProps } from "react";
import { Atom, Journal, Page, PageEdit, Search } from "iconoir-react";

interface ChatEmptyStateProps {
  composer: ReactNode;
  onSelectPrompt: (prompt: string, deep?: boolean) => void;
}

const STARTER_CHIPS: Array<{
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  iconColor: string;
  deep?: boolean;
}> = [
  { label: "Составить претензию", Icon: PageEdit, iconColor: "text-amber-600 dark:text-amber-400" },
  { label: "Подготовить иск", Icon: Page, iconColor: "text-blue-600 dark:text-blue-400" },
  { label: "Проверить договор", Icon: Search, iconColor: "text-emerald-600 dark:text-emerald-400" },
  { label: "Подобрать практику", Icon: Journal, iconColor: "text-violet-600 dark:text-violet-400" },
  { label: "Глубокое исследование", Icon: Atom, iconColor: "text-rose-600 dark:text-rose-400", deep: true },
];

export function ChatEmptyState({
  composer,
  onSelectPrompt,
}: ChatEmptyStateProps) {
  return (
    <section className="mx-auto flex h-full w-full max-w-[760px] flex-col items-center justify-center px-6 py-10">
      <h1
        className="mb-7 text-center text-[36px] leading-[1.15] font-normal tracking-[-0.012em] text-[var(--text-primary)]"
        style={{ fontFamily: "var(--font-display)" }}
      >
        Чем помочь?
      </h1>

      <div className="w-full">{composer}</div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {STARTER_CHIPS.map(({ label, Icon, iconColor, deep }) => (
          <button
            key={label}
            type="button"
            onClick={() => onSelectPrompt(label, deep)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-[13px] font-normal text-[var(--text-secondary)] transition-all hover:border-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-1 focus-visible:outline-[var(--text-primary)]"
          >
            <Icon width={14} height={14} strokeWidth={1.6} className={`shrink-0 ${iconColor}`} />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
