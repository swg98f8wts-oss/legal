import { Bookmark, BookmarkSolid, Eye, Folder, Page, Trash } from "iconoir-react";
import {
  formatShortDateRu,
  getCategoryMeta,
  VAULT_CATEGORIES,
} from "@/features/vault/vaultConstants";
import { confirmDelete } from "@/store/useConfirmStore";
import type { VaultFileRecord, VaultFolderRecord } from "@/types/legal";

interface VaultFilesTableProps {
  folders: VaultFolderRecord[];
  files: VaultFileRecord[];
  activeFolderId: string | null;
  selectedFileIds: string[];
  reviewOnly: boolean;
  ocrRunningId: string | null;
  ocrStatusText: string;
  onSelectFolder: (folderId: string | null) => void;
  onToggleFileSelect: (fileId: string) => void;
  onToggleSelectAll: (ids: string[]) => void;
  onOpenFilePeek: (fileId: string) => void;
  onChangeCategory: (fileId: string, category: string) => Promise<void>;
  onToggleReview: (file: VaultFileRecord) => Promise<void>;
  onRunOcr: (file: VaultFileRecord) => Promise<void>;
  onDeleteFile: (fileId: string) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
}

export function VaultFilesTable({
  folders,
  files,
  activeFolderId,
  selectedFileIds,
  reviewOnly,
  ocrRunningId,
  ocrStatusText,
  onSelectFolder,
  onToggleFileSelect,
  onToggleSelectAll,
  onOpenFilePeek,
  onChangeCategory,
  onToggleReview,
  onRunOcr,
  onDeleteFile,
  onDeleteFolder,
}: VaultFilesTableProps) {
  const visibleFiles = files.filter((f) => {
    if (reviewOnly && !f.needs_review) return false;
    if (activeFolderId !== null) return f.folder_id === activeFolderId;
    return f.folder_id === null || reviewOnly;
  });
  const visibleIds = visibleFiles.map((f) => f.id);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedFileIds.includes(id));

  async function handleDeleteFile(e: React.MouseEvent, file: VaultFileRecord) {
    e.stopPropagation();
    const ok = await confirmDelete("Удалить файл?", `Вы уверены, что хотите удалить «${file.filename}» из архива?`);
    if (ok) await onDeleteFile(file.id);
  }

  async function handleDeleteFolder(e: React.MouseEvent, folder: VaultFolderRecord) {
    e.stopPropagation();
    const ok = await confirmDelete("Удалить папку?", `Папка «${folder.name}» будет удалена, а файлы из неё переместятся в корень архива.`);
    if (ok) await onDeleteFolder(folder.id);
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/50 text-[12px] font-normal text-[var(--text-muted)]">
            <th className="w-10 py-2.5 pl-3">
              <input
                type="checkbox"
                aria-label="Выбрать все файлы"
                checked={allSelected}
                onChange={() => onToggleSelectAll(visibleIds)}
                className="h-3.5 w-3.5 cursor-pointer accent-[var(--text-primary)]"
              />
            </th>
            <th className="py-2.5 pr-4 font-normal">Название</th>
            <th className="w-[230px] py-2.5 pr-4 font-normal">Тип документа</th>
            <th className="w-[150px] py-2.5 pr-4 font-normal">Проверка</th>
            <th className="w-[110px] py-2.5 pr-4 font-normal">Обновлён</th>
            <th className="w-10 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {activeFolderId === null && !reviewOnly && folders.map((folder) => {
            const count = files.filter((f) => f.folder_id === folder.id).length;
            return (
              <tr
                key={`dir-${folder.id}`}
                onClick={() => onSelectFolder(folder.id)}
                className="group cursor-pointer border-b border-[var(--border-hairline)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <td className="py-3 pl-3" />
                <td className="py-3 pr-4">
                  <div className="flex items-center gap-2.5">
                    <Folder width={16} height={16} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
                    <span className="text-[14px] font-normal text-[var(--text-primary)]">{folder.name}</span>
                    <span className="tabular-nums text-[12px] text-[var(--text-muted)]">{count}</span>
                  </div>
                </td>
                <td className="py-3 pr-4" />
                <td className="py-3 pr-4" />
                <td className="tabular-nums py-3 pr-4 text-[13px] text-[var(--text-muted)]">{formatShortDateRu(folder.created_at)}</td>
                <td className="py-3 pr-2 text-right">
                  <button
                    type="button"
                    onClick={(e) => void handleDeleteFolder(e, folder)}
                    title="Удалить папку"
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-surface)] hover:text-red-600"
                  >
                    <Trash width={14} height={14} strokeWidth={1.5} />
                  </button>
                </td>
              </tr>
            );
          })}

          {visibleFiles.map((file) => {
            const cat = getCategoryMeta(file.doc_category);
            const checked = selectedFileIds.includes(file.id);
            const isOcrBusy = ocrRunningId === file.id;
            return (
              <tr
                key={file.id}
                onClick={() => onOpenFilePeek(file.id)}
                className="group cursor-pointer border-b border-[var(--border-hairline)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <td className="py-3 pl-3" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label={`Выбрать ${file.filename}`}
                    checked={checked}
                    onChange={() => onToggleFileSelect(file.id)}
                    className="h-3.5 w-3.5 cursor-pointer accent-[var(--text-primary)]"
                  />
                </td>
                <td className="py-3 pr-4">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Page width={15} height={15} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
                    <span className="truncate text-[14px] font-normal text-[var(--text-primary)]">{file.filename}</span>
                    {file.ext === "pdf" && (
                      <span className="shrink-0 text-[11px] uppercase text-[var(--text-muted)]">{file.page_count} стр.</span>
                    )}
                  </div>
                </td>
                <td className="py-2.5 pr-4" onClick={(e) => e.stopPropagation()}>
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-0.5">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${cat.dotClass}`} />
                    <select
                      aria-label={`Тип документа ${file.filename}`}
                      value={file.doc_category}
                      onChange={(e) => void onChangeCategory(file.id, e.target.value)}
                      className="cursor-pointer bg-transparent text-[12px] font-normal text-[var(--text-secondary)] focus:outline-none"
                    >
                      {VAULT_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </div>
                </td>
                <td className="py-2.5 pr-4" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onToggleReview(file)}
                      title={file.needs_review ? "Снять отметку «На проверке»" : "Отметить для дополнительной проверки"}
                      className={[
                        "inline-flex h-6 cursor-pointer items-center gap-1 rounded-[4px] px-1.5 text-[11px] transition-colors",
                        file.needs_review
                          ? "bg-amber-500/15 font-medium text-amber-700 dark:text-amber-400"
                          : "text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]",
                      ].join(" ")}
                    >
                      {file.needs_review ? <BookmarkSolid width={12} height={12} /> : <Bookmark width={12} height={12} strokeWidth={1.5} />}
                      <span>{file.needs_review ? "На проверке" : "Проверить"}</span>
                    </button>
                    {file.ocr_status === "needs_ocr" && (
                      <button
                        type="button"
                        disabled={ocrRunningId !== null}
                        onClick={() => void onRunOcr(file)}
                        className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                      >
                        <Eye width={11} height={11} strokeWidth={1.5} />
                        <span>{isOcrBusy ? ocrStatusText || "OCR..." : "OCR"}</span>
                      </button>
                    )}
                  </div>
                </td>
                <td className="tabular-nums py-3 pr-4 text-[13px] text-[var(--text-muted)]">
                  {formatShortDateRu(file.updated_at)}
                </td>
                <td className="py-3 pr-2 text-right">
                  <button
                    type="button"
                    onClick={(e) => void handleDeleteFile(e, file)}
                    title="Удалить файл"
                    aria-label={`Удалить ${file.filename}`}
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

      {visibleFiles.length === 0 && (activeFolderId !== null || folders.length === 0) && (
        <div className="py-12 text-center text-[13px] text-[var(--text-muted)]">
          {reviewOnly
            ? "Нет документов, отмеченных на дополнительную проверку."
            : "Загрузите материалы дела (.pdf, .docx, .txt, сканы) или добавьте документ из Legal."}
        </div>
      )}
    </div>
  );
}
