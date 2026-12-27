import { Page, Trash } from "iconoir-react";
import type { ClientRecord, DocumentRecord } from "@/types/legal";

const DOC_TYPE_LABELS: Record<string, string> = {
  claim: "Иск",
  pretension: "Претензия",
  contract: "Договор",
  other: "Документ",
};

function formatDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : d.toLocaleDateString("ru-RU");
}

interface DocumentsTableProps {
  docs: DocumentRecord[];
  clients: ClientRecord[];
  hasQuery?: boolean;
  onOpenDoc: (docId: string) => void;
  onAssignClient: (docId: string, clientId: string) => void;
  onDeleteDoc: (docId: string) => void;
}

export function DocumentsTable({
  docs,
  clients,
  hasQuery = false,
  onOpenDoc,
  onAssignClient,
  onDeleteDoc,
}: DocumentsTableProps) {
  return (
    <div className="overflow-x-auto rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
      <table className="w-full border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--text-muted)]">
            <th className="px-4 py-2.5 font-medium">Название</th>
            <th className="px-3 py-2.5 font-medium">Тип</th>
            <th className="px-3 py-2.5 font-medium">Доверитель</th>
            <th className="px-3 py-2.5 font-medium">Обновлён</th>
            <th className="w-12 px-3 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {docs.length === 0 ? (
            <tr>
              <td colSpan={5} className="px-4 py-8 text-center text-[var(--text-muted)]">
                {hasQuery
                  ? "По вашему запросу ничего не найдено."
                  : "Документов пока нет. Создайте новый документ или выберите шаблон."}
              </td>
            </tr>
          ) : (
            docs.map((doc) => (
              <tr
                key={doc.id}
                className="border-b border-[var(--border-hairline)] last:border-b-0 hover:bg-[var(--bg-hover)]/50"
              >
                <td className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenDoc(doc.id)}
                    className="flex cursor-pointer items-center gap-2 text-left font-medium text-[var(--text-primary)] hover:underline"
                  >
                    <Page width={14} height={14} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
                    <span className="truncate">{doc.title}</span>
                  </button>
                </td>
                <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                  {DOC_TYPE_LABELS[doc.doc_type] ?? doc.doc_type}
                </td>
                <td className="px-3 py-2.5">
                  <select
                    aria-label={`Доверитель для ${doc.title}`}
                    value={doc.client_id ?? ""}
                    onChange={(e) => onAssignClient(doc.id, e.target.value)}
                    className="h-7 max-w-[200px] rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[12px] text-[var(--text-primary)]"
                  >
                    <option value="">Без доверителя</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.short_name || c.name}</option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2.5 text-[var(--text-muted)] tabular-nums">
                  {formatDate(doc.updated_at)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => onDeleteDoc(doc.id)}
                    aria-label={`Удалить ${doc.title}`}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--status-danger)]"
                  >
                    <Trash width={14} height={14} strokeWidth={1.5} />
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
