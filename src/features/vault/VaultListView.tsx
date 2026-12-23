import { useState } from "react";
import { Bookmark, Plus, Search, Suitcase, Trash } from "iconoir-react";
import { formatBytesRu, formatFileCountRu, formatShortDateRu } from "@/features/vault/vaultConstants";
import { confirmDelete } from "@/store/useConfirmStore";
import type { ClientRecord, VaultRecord } from "@/types/legal";

interface VaultListViewProps {
  vaults: VaultRecord[];
  clients: ClientRecord[];
  loading: boolean;
  onOpenVault: (vaultId: string) => void;
  onCreateClick: () => void;
  onDeleteVault: (vault: VaultRecord) => Promise<void>;
}

export function VaultListView({
  vaults,
  clients,
  loading,
  onOpenVault,
  onCreateClick,
  onDeleteVault,
}: VaultListViewProps) {
  const [query, setQuery] = useState("");
  const clientById = new Map(clients.map((c) => [c.id, c.short_name || c.name]));

  const filtered = vaults.filter((v) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const cName = v.client_id ? (clientById.get(v.client_id) ?? "").toLowerCase() : "";
    return v.name.toLowerCase().includes(q) || v.code.toLowerCase().includes(q) || cName.includes(q);
  });

  async function handleDelete(e: React.MouseEvent, v: VaultRecord) {
    e.stopPropagation();
    const ok = await confirmDelete(
      "Удалить архив?",
      `Вы уверены, что хотите удалить «${v.name}» вместе со всеми файлами и таблицами анализа?`,
    );
    if (ok) await onDeleteVault(v);
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-[1120px] flex-col px-8 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[32px] leading-[1.15] font-normal tracking-[-0.02em] text-[var(--text-primary)]">
            ИИ-Архив
          </h1>
          <p className="mt-1.5 text-[14px] text-[var(--text-muted)]">
            Пространства материалов дел с анализом строго по вашим документам
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateClick}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[4px] bg-[var(--btn-primary-bg)] px-3.5 text-[13px] font-medium text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90"
        >
          <Plus width={15} height={15} strokeWidth={1.5} />
          <span>Новый архив</span>
        </button>
      </div>

      <div className="mt-6 flex items-center gap-3">
        <div className="relative w-full max-w-[340px]">
          <Search width={15} height={15} strokeWidth={1.5} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по названию, номеру дела или клиенту..."
            className="h-9 w-full rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] pr-3 pl-9 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-secondary)] focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-5 min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="py-12 text-[14px] text-[var(--text-muted)]">Загрузка архивов...</div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-start gap-3 py-12">
            <Suitcase width={28} height={28} strokeWidth={1.5} className="text-[var(--text-muted)]" />
            <div className="text-[15px] font-medium text-[var(--text-primary)]">
              {vaults.length === 0 ? "Архивов пока нет" : "Ничего не найдено"}
            </div>
            <p className="max-w-[460px] text-[13px] text-[var(--text-muted)]">
              Создайте пространство для судебного спора или проверки сделки, загрузите PDF, DOCX или сканы — ИИ соберёт Review Table, хронологию и ответы со ссылками на исходные абзацы.
            </p>
            {vaults.length === 0 && (
              <button
                type="button"
                onClick={onCreateClick}
                className="mt-1 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <Plus width={14} height={14} strokeWidth={1.5} />
                <span>Создать первый архив</span>
              </button>
            )}
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-[12px] font-normal text-[var(--text-muted)]">
                <th className="py-2.5 pr-4 font-normal">Название</th>
                <th className="py-2.5 pr-4 font-normal">Доверитель</th>
                <th className="py-2.5 pr-4 font-normal">Файлы</th>
                <th className="py-2.5 pr-4 font-normal">Обновлён</th>
                <th className="w-10 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((v) => (
                <tr
                  key={v.id}
                  onClick={() => onOpenVault(v.id)}
                  className="group cursor-pointer border-b border-[var(--border-hairline)] transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <Suitcase width={16} height={16} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
                      <span className="text-[14px] font-medium text-[var(--text-primary)]">{v.name}</span>
                      {v.code && (
                        <span className="rounded-[4px] border border-[var(--border-hairline)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                          {v.code}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-[13px] text-[var(--text-secondary)]">
                    {v.client_id ? (clientById.get(v.client_id) ?? "Без доверителя") : "Без доверителя"}
                  </td>
                  <td className="tabular-nums py-3 pr-4 text-[13px] text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-3">
                      <span>{formatFileCountRu(v.file_count)}</span>
                      <span className="text-[var(--text-muted)]">{formatBytesRu(v.total_size_bytes)}</span>
                      {v.needs_review_count > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-amber-700 dark:text-amber-400">
                          <Bookmark width={11} height={11} strokeWidth={1.6} />
                          {v.needs_review_count}
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="tabular-nums py-3 pr-4 text-[13px] text-[var(--text-muted)]">
                    {formatShortDateRu(v.updated_at)}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={(e) => void handleDelete(e, v)}
                      title="Удалить архив"
                      aria-label={`Удалить архив ${v.name}`}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--bg-surface)] hover:text-red-600"
                    >
                      <Trash width={14} height={14} strokeWidth={1.5} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
