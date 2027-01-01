import { useEffect, useState, type ComponentType, type ReactNode, type SVGProps } from "react";
import { Atom, Journal, Page, PageEdit, Search } from "iconoir-react";
import { ipc } from "@/lib/ipc";
import { useEditorPrefsStore } from "@/store/useEditorPrefsStore";

interface ChatEmptyStateProps {
  composer: ReactNode;
  onSelectPrompt: (prompt: string, deep?: boolean) => void;
}

function extractFirstName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  return parts[1];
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
  const greetByName = useEditorPrefsStore((s) => s.greetByName);
  const [firstName, setFirstName] = useState("");

  useEffect(() => {
    if (!greetByName || typeof ipc.getSettings !== "function") {
      setFirstName("");
      return;
    }
    let active = true;
    void ipc.getSettings()
      .then((s) => { if (active) setFirstName(extractFirstName(s.lawyer?.full_name || "")); })
      .catch(() => {});
    return () => { active = false; };
  }, [greetByName]);

  const heading = greetByName && firstName ? `Чем помочь, ${firstName}?` : "Чем помочь?";

  return (
    <section className="mx-auto flex h-full w-full max-w-[760px] flex-col items-center justify-center px-6 py-10">
      <h1
        className="mb-7 text-center text-[36px] leading-[1.15] font-normal tracking-[-0.012em] text-[var(--text-primary)]"
        style={{ fontFamily: "var(--font-display)" }}
      >
        {heading}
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
