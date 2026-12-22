import { ChatBubble, Page, Trash } from "iconoir-react";
import { useAppStore } from "@/store/useAppStore";
import { confirmDelete } from "@/store/useConfirmStore";
import { toast } from "@/store/useToastStore";

export function SidebarRecents() {
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const activeThreadId = useAppStore((s) => s.activeThreadId);
  const recentThreads = useAppStore((s) => s.recentThreads);
  const recentDocs = useAppStore((s) => s.recentDocs);
  const openThread = useAppStore((s) => s.openThread);
  const openDocument = useAppStore((s) => s.openDocument);
  const deleteThread = useAppStore((s) => s.deleteThread);

  if (sidebarCollapsed || (recentThreads.length === 0 && recentDocs.length === 0)) {
    return null;
  }

  async function handleDelete(e: React.MouseEvent, threadId: string, title: string) {
    e.stopPropagation();
    const ok = await confirmDelete("Удалить чат?", "Вы уверены, что хотите удалить этот чат?");
    if (!ok) return;
    try {
      await deleteThread(threadId);
      toast(`Чат «${title.slice(0, 32)}» удалён`);
    } catch {
      toast("Не удалось удалить чат", "danger");
    }
  }

  return (
    <div className="flex flex-col gap-0.5 pb-2">
      <div className="px-2.5 py-1 text-[12px] font-medium text-[var(--text-muted)]">
        Недавние
      </div>
      {recentThreads.map((t) => {
        const active = activeThreadId === t.id;
        return (
          <div
            key={`t-${t.id}`}
            className={[
              "group flex h-7 w-full items-center gap-1 rounded-[4px] pr-1 transition-colors",
              active ? "bg-[var(--bg-hover)] text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            <button
              type="button"
              onClick={() => openThread(t.id)}
              className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 pl-2.5 text-left text-[13px] font-normal"
            >
              <ChatBubble width={14} height={14} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
              <span className="truncate">{t.title}</span>
            </button>
            <button
              type="button"
              onClick={(e) => void handleDelete(e, t.id, t.title)}
              title="Удалить чат"
              aria-label={`Удалить чат ${t.title}`}
              className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:text-[var(--status-danger)]"
            >
              <Trash width={12} height={12} strokeWidth={1.5} />
            </button>
          </div>
        );
      })}
      {recentDocs.map((d) => (
        <button
          key={`d-${d.id}`}
          type="button"
          onClick={() => openDocument(d.id)}
          className="flex h-7 w-full cursor-pointer items-center gap-2 rounded-[4px] px-2.5 text-left text-[13px] font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <Page width={14} height={14} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
          <span className="truncate">{d.title}</span>
        </button>
      ))}
    </div>
  );
}
