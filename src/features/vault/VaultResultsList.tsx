import { ChatBubbleEmpty, Clock, Table, Trash } from "iconoir-react";
import { formatShortDateRu } from "@/features/vault/vaultConstants";
import { confirmDelete } from "@/store/useConfirmStore";
import type { VaultAnalysisRecord, VaultThreadRecord } from "@/types/legal";

interface VaultResultsListProps {
  threads: VaultThreadRecord[];
  analyses: VaultAnalysisRecord[];
  onOpenThread: (threadId: string) => void;
  onDeleteThread: (threadId: string) => Promise<void>;
  onOpenAnalysis: (analysis: VaultAnalysisRecord) => void;
  onDeleteAnalysis: (analysisId: string) => Promise<void>;
}

export function VaultResultsList({
  threads,
  analyses,
  onOpenThread,
  onDeleteThread,
  onOpenAnalysis,
  onDeleteAnalysis,
}: VaultResultsListProps) {
  type RowItem =
    | { kind: "chat"; id: string; title: string; updatedAt: string; raw: VaultThreadRecord }
    | { kind: "review_table" | "timeline"; id: string; title: string; updatedAt: string; raw: VaultAnalysisRecord };

  const items: RowItem[] = [
    ...threads.map((t) => ({ kind: "chat" as const, id: t.id, title: t.title, updatedAt: t.updated_at, raw: t })),
    ...analyses.map((a) => ({
      kind: (a.kind === "timeline" ? "timeline" : "review_table") as "review_table" | "timeline",
      id: a.id,
      title: a.title,
      updatedAt: a.updated_at,
      raw: a,
    })),
  ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  if (items.length === 0) {
    return (
      <div className="py-12 text-center text-[13px] text-[var(--text-muted)]">
        Сохранённых чатов, Review Table и хронологий пока нет. Нажмите «+ Создать» сверху справа.
      </div>
    );
  }

  async function handleDelete(e: React.MouseEvent, item: RowItem) {
    e.stopPropagation();
    const label = item.kind === "chat" ? "чат" : item.kind === "timeline" ? "хронологию" : "таблицу анализа";
    const ok = await confirmDelete(`Удалить ${label}?`, `Вы уверены, что хотите удалить «${item.title}»?`);
    if (!ok) return;
    if (item.kind === "chat") await onDeleteThread(item.id);
    else await onDeleteAnalysis(item.id);
  }

  return (
    <table className="w-full border-collapse text-left">
      <thead>
        <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/50 text-[12px] font-normal text-[var(--text-muted)]">
          <th className="py-2.5 pl-3 pr-4 font-normal">Название</th>
          <th className="w-[180px] py-2.5 pr-4 font-normal">Вид анализа</th>
          <th className="w-[110px] py-2.5 pr-4 font-normal">Обновлён</th>
          <th className="w-10 py-2.5" />
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const Icon = item.kind === "chat" ? ChatBubbleEmpty : item.kind === "timeline" ? Clock : Table;
          const kindLabel = item.kind === "chat" ? "Чат по архиву" : item.kind === "timeline" ? "Хронология" : "Review Table";
          return (
            <tr
              key={`${item.kind}-${item.id}`}
              onClick={() => (item.kind === "chat" ? onOpenThread(item.id) : onOpenAnalysis(item.raw))}
              className="group cursor-pointer border-b border-[var(--border-hairline)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <td className="py-3 pl-3 pr-4">
                <div className="flex items-center gap-2.5">
                  <Icon width={15} height={15} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
                  <span className="truncate text-[14px] font-normal text-[var(--text-primary)]">{item.title}</span>
                </div>
              </td>
              <td className="py-3 pr-4 text-[12px] text-[var(--text-secondary)]">{kindLabel}</td>
              <td className="tabular-nums py-3 pr-4 text-[13px] text-[var(--text-muted)]">{formatShortDateRu(item.updatedAt)}</td>
              <td className="py-3 pr-2 text-right">
                <button
                  type="button"
                  onClick={(e) => void handleDelete(e, item)}
                  aria-label={`Удалить ${item.title}`}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-surface)] hover:text-red-600"
                >
                  <Trash width={14} height={14} strokeWidth={1.5} />
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
