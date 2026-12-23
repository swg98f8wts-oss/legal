import { useEffect, useState } from "react";
import {
  ArrowLeft, Bookmark, BookmarkSolid, Download, NavArrowRight, Page, PageEdit, Plus, Refresh, Xmark,
} from "iconoir-react";
import { REVIEW_TABLE_PRESETS } from "@/features/vault/vaultConstants";
import { buildReviewTableTipTapDoc, downloadReviewTableCsv } from "@/features/vault/vaultExport";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "@/store/useToastStore";
import type {
  ReviewColumnInput, ReviewTablePayload, VaultAnalysisRecord, VaultRecord,
} from "@/types/legal";

interface VaultReviewTableViewProps {
  vault: VaultRecord;
  analysis: VaultAnalysisRecord | null;
  scopeFileIds: string[];
  onSaved: (record: VaultAnalysisRecord) => void;
  onToggleFileReview: (fileId: string, next: boolean) => Promise<void>;
  onBack: () => void;
}

export function VaultReviewTableView({
  vault,
  analysis,
  scopeFileIds,
  onSaved,
  onToggleFileReview,
  onBack,
}: VaultReviewTableViewProps) {
  const openVaultPeek = useAppStore((s) => s.openVaultPeek);
  const openDocument = useAppStore((s) => s.openDocument);
  const refreshRecents = useAppStore((s) => s.refreshRecents);

  const initialPayload = (analysis?.payload as ReviewTablePayload | undefined) ?? {
    columns: REVIEW_TABLE_PRESETS[0].columns,
    rows: [],
  };

  const [title, setTitle] = useState(analysis?.title || `Review Table — ${vault.name}`);
  const [columns, setColumns] = useState<ReviewColumnInput[]>(
    initialPayload.columns?.length ? initialPayload.columns : REVIEW_TABLE_PRESETS[0].columns,
  );
  const [payload, setPayload] = useState<ReviewTablePayload>(initialPayload);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState("");
  const [addingCol, setAddingCol] = useState(false);
  const [newColName, setNewColName] = useState("");
  const [newColPrompt, setNewColPrompt] = useState("");
  const [editingCell, setEditingCell] = useState<{ fileId: string; colId: string; value: string } | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    void ipc.onVaultAnalysisProgress((ev) => {
      if (ev.vault_id === vault.id) setProgress(`Обработка ${ev.current} из ${ev.total}: ${ev.filename}`);
    }).then((fn) => { unlisten = fn; }).catch(() => {});
    return () => { unlisten?.(); };
  }, [vault.id]);

  async function handleRun() {
    if (running || columns.length === 0) return;
    setRunning(true);
    setProgress("Запуск анализа...");
    try {
      const rec = await ipc.runVaultReviewTable({
        vault_id: vault.id,
        analysis_id: analysis?.id ?? null,
        title: title.trim() || "Review Table",
        file_ids: scopeFileIds,
        columns,
      });
      const nextPayload = rec.payload as ReviewTablePayload;
      setPayload(nextPayload);
      onSaved(rec);
      toast("Review Table сформирована");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Ошибка построения Review Table", "danger");
    } finally {
      setRunning(false);
      setProgress("");
    }
  }

  function handleAddColumn(e: React.FormEvent) {
    e.preventDefault();
    if (!newColName.trim()) return;
    const col: ReviewColumnInput = {
      id: `col_${Date.now()}`,
      name: newColName.trim(),
      prompt: newColPrompt.trim() || newColName.trim(),
    };
    setColumns((prev) => [...prev, col]);
    setNewColName("");
    setNewColPrompt("");
    setAddingCol(false);
  }

  async function commitCellEdit() {
    if (!editingCell || !analysis) { setEditingCell(null); return; }
    const nextRows = payload.rows.map((r) => {
      if (r.file_id !== editingCell.fileId) return r;
      const cur = r.cells[editingCell.colId] ?? {
        value: "", file_id: r.file_id, chunk_id: null, location_label: "", quote: "", needs_review: false,
      };
      return { ...r, cells: { ...r.cells, [editingCell.colId]: { ...cur, value: editingCell.value } } };
    });
    const nextPayload: ReviewTablePayload = { ...payload, columns, rows: nextRows };
    setPayload(nextPayload);
    setEditingCell(null);
    await ipc.updateVaultAnalysisPayload(analysis.id, nextPayload).catch(() => {});
  }

  async function handleExportToEditor() {
    const { json } = buildReviewTableTipTapDoc(title, payload);
    const saved = await ipc.saveDocument({
      title,
      doc_type: "legal_memo",
      client_id: vault.client_id,
      content_json: JSON.stringify(json),
    });
    await refreshRecents();
    openDocument(saved.id);
    toast("Таблица перенесена в редактор Legal");
  }

  return (
    <div className="flex h-full w-full flex-col px-8 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <div className="flex items-center gap-1.5 text-[13px] text-[var(--text-muted)]">
          <button type="button" onClick={onBack} className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] px-1.5 py-1 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
            <ArrowLeft width={14} height={14} strokeWidth={1.5} />
            <span>{vault.name}</span>
          </button>
          <NavArrowRight width={13} height={13} strokeWidth={1.5} />
          <input
            aria-label="Название Review Table"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-[260px] rounded-[4px] bg-transparent px-1.5 py-0.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface)] focus:bg-[var(--bg-surface)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {payload.rows.length > 0 && (
            <>
              <button type="button" onClick={() => downloadReviewTableCsv(title, payload)} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
                <Download width={13} height={13} strokeWidth={1.5} />
                <span>CSV (Excel)</span>
              </button>
              <button type="button" onClick={() => void handleExportToEditor()} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
                <PageEdit width={13} height={13} strokeWidth={1.5} />
                <span>В редактор</span>
              </button>
            </>
          )}
          <button
            type="button"
            disabled={running}
            onClick={() => void handleRun()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[4px] bg-[var(--btn-primary-bg)] px-3.5 text-[12px] font-medium text-[var(--btn-primary-fg)] disabled:opacity-50"
          >
            <Refresh width={13} height={13} strokeWidth={1.5} className={running ? "animate-spin" : ""} />
            <span>{running ? (progress || "Анализ...") : "Запустить анализ"}</span>
          </button>
        </div>
      </div>

      {/* Legal Presets + Add Column */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[var(--text-muted)]">Пресеты колонок:</span>
          {REVIEW_TABLE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => { setColumns(p.columns); toast(`Выбран пресет «${p.label}»`); }}
              className="cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              {p.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setAddingCol((v) => !v)}
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] px-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          <Plus width={12} height={12} strokeWidth={1.5} />
          <span>Колонка</span>
        </button>
      </div>

      {addingCol && (
        <form onSubmit={handleAddColumn} className="mt-2.5 flex flex-wrap items-center gap-2 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
          <input value={newColName} onChange={(e) => setNewColName(e.target.value)} placeholder="Название колонки (напр. Срок давности)" className="h-8 w-[220px] rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)]" />
          <input value={newColPrompt} onChange={(e) => setNewColPrompt(e.target.value)} placeholder="Вопрос для ИИ по этой колонке..." className="h-8 min-w-[240px] flex-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)]" />
          <button type="submit" className="h-8 cursor-pointer rounded-[4px] bg-[var(--btn-primary-bg)] px-3 text-[12px] font-medium text-[var(--btn-primary-fg)]">Добавить</button>
        </form>
      )}

      {/* Full-width Review Table */}
      <div className="mt-4 min-h-0 flex-1 overflow-auto rounded-[6px] border border-[var(--border-hairline)]">
        <table className="w-full min-w-[780px] border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-[var(--bg-surface)]">
            <tr className="border-b border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)]">
              <th className="w-[240px] border-r border-[var(--border-hairline)] px-3 py-2.5 font-medium">Документ</th>
              {columns.map((col) => (
                <th key={col.id} className="min-w-[200px] border-r border-[var(--border-hairline)] px-3 py-2.5 font-medium last:border-r-0">
                  <div className="flex items-center justify-between gap-2">
                    <span title={col.prompt}>{col.name}</span>
                    {columns.length > 1 && (
                      <button type="button" onClick={() => setColumns((prev) => prev.filter((c) => c.id !== col.id))} aria-label={`Убрать колонку ${col.name}`} className="cursor-pointer text-[var(--text-muted)] hover:text-red-600">
                        <Xmark width={12} height={12} strokeWidth={1.5} />
                      </button>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {payload.rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 1} className="px-4 py-12 text-center text-[13px] text-[var(--text-muted)]">
                  Выберите пресет или настройте колонки выше и нажмите «Запустить анализ».
                </td>
              </tr>
            ) : payload.rows.map((row) => (
              <tr key={row.file_id} className="border-b border-[var(--border-hairline)] align-top last:border-b-0">
                <td className="border-r border-[var(--border-hairline)] bg-[var(--bg-surface)]/30 px-3 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openVaultPeek({ fileId: row.file_id, label: row.filename })}
                      className="flex min-w-0 cursor-pointer items-center gap-1.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:underline"
                    >
                      <Page width={13} height={13} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
                      <span className="truncate">{row.filename}</span>
                    </button>
                    <button
                      type="button"
                      title="Пометить на проверку"
                      onClick={() => {
                        const next = !row.needs_review;
                        setPayload((p) => ({ ...p, rows: p.rows.map((r) => (r.file_id === row.file_id ? { ...r, needs_review: next } : r)) }));
                        void onToggleFileReview(row.file_id, next);
                      }}
                      className="shrink-0 cursor-pointer text-[var(--text-muted)] hover:text-amber-600"
                    >
                      {row.needs_review ? <BookmarkSolid width={13} height={13} className="text-amber-600" /> : <Bookmark width={13} height={13} strokeWidth={1.5} />}
                    </button>
                  </div>
                </td>
                {columns.map((col) => {
                  const cell = row.cells[col.id];
                  const isEditing = editingCell?.fileId === row.file_id && editingCell.colId === col.id;
                  return (
                    <td key={col.id} className="border-r border-[var(--border-hairline)] px-3 py-2.5 text-[13px] last:border-r-0">
                      {isEditing ? (
                        <textarea
                          autoFocus
                          rows={3}
                          value={editingCell.value}
                          onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })}
                          onBlur={() => void commitCellEdit()}
                          className="w-full rounded-[4px] border border-[var(--text-secondary)] bg-[var(--bg-canvas)] p-1.5 text-[12px] text-[var(--text-primary)]"
                        />
                      ) : (
                        <div className="space-y-1.5">
                          <div
                            onClick={() => setEditingCell({ fileId: row.file_id, colId: col.id, value: cell?.value ?? "" })}
                            title="Нажмите, чтобы отредактировать ячейку"
                            className="cursor-text whitespace-pre-wrap leading-[1.45] text-[var(--text-primary)]"
                          >
                            {cell?.value || "—"}
                          </div>
                          {cell?.chunk_id && (
                            <button
                              type="button"
                              onClick={() => openVaultPeek({
                                fileId: cell.file_id || row.file_id,
                                chunkId: cell.chunk_id ?? undefined,
                                quote: cell.quote,
                                label: `${row.filename}, ${cell.location_label}`,
                              })}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              <Page width={10} height={10} strokeWidth={1.6} />
                              <span>{cell.location_label || "Источник"}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
