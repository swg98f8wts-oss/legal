import type { ReactNode } from "react";

interface ChatEmptyStateProps {
  composer: ReactNode;
  onSelectPrompt: (prompt: string) => void;
}

const STARTER_CHIPS = [
  "Составить претензию",
  "Подготовить иск",
  "Проверить договор",
  "Подобрать практику",
] as const;

export function ChatEmptyState({
  composer,
  onSelectPrompt,
}: ChatEmptyStateProps) {
  return (
    <section className="mx-auto flex h-full w-full max-w-[720px] flex-col items-center justify-center px-6 py-12">
      <h1
        className="mb-8 text-center text-[34px] leading-[1.15] font-normal tracking-[-0.012em] text-[var(--text-primary)]"
        style={{ fontFamily: "var(--font-display)" }}
      >
        Чем помочь?
      </h1>

      <div className="w-full">{composer}</div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {STARTER_CHIPS.map((label) => (
          <button
            key={label}
            type="button"
            onClick={() => onSelectPrompt(label)}
            className="cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-[13px] font-normal text-[var(--text-secondary)] transition-[background-color,color,border-color] duration-[var(--duration-fast)] ease-[var(--ease-harvey)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-1 focus-visible:outline-[var(--text-primary)]"
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
