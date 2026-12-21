import { ChatBubble, Page } from "iconoir-react";
import { useAppStore } from "@/store/useAppStore";

export function SidebarRecents() {
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const recentThreads = useAppStore((s) => s.recentThreads);
  const recentDocs = useAppStore((s) => s.recentDocs);
  const openThread = useAppStore((s) => s.openThread);
  const openDocument = useAppStore((s) => s.openDocument);

  if (sidebarCollapsed || (recentThreads.length === 0 && recentDocs.length === 0)) {
    return null;
  }

  return (
    <div className="flex flex-col gap-0.5 pb-2">
      <div className="px-2.5 py-1 text-[12px] font-medium text-[var(--text-muted)]">
        Недавние
      </div>
      {recentThreads.map((t) => (
        <button
          key={`t-${t.id}`}
          type="button"
          onClick={() => openThread(t.id)}
          className="flex h-7 w-full items-center gap-2 rounded-[4px] px-2.5 text-left text-[13px] font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <ChatBubble width={14} height={14} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
          <span className="truncate">{t.title}</span>
        </button>
      ))}
      {recentDocs.map((d) => (
        <button
          key={`d-${d.id}`}
          type="button"
          onClick={() => openDocument(d.id)}
          className="flex h-7 w-full items-center gap-2 rounded-[4px] px-2.5 text-left text-[13px] font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <Page width={14} height={14} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
          <span className="truncate">{d.title}</span>
        </button>
      ))}
    </div>
  );
}
