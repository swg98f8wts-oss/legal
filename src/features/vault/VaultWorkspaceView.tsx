import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Bookmark, ChatBubbleEmpty, Clock, FolderPlus, NavArrowDown,
  NavArrowRight, Page, PageEdit, Plus, Suitcase, Table, Upload,
} from "iconoir-react";
import { VaultFilesTable } from "@/features/vault/VaultFilesTable";
import { formatBytesRu, formatFileCountRu, formatShortDateRu } from "@/features/vault/vaultConstants";
import type { VaultContents, VaultFileRecord } from "@/types/legal";

interface VaultWorkspaceViewProps {
  contents: VaultContents;
  activeTab: "files" | "results";
  resultsCount: number;
  selectedFileIds: string[];
  activeFolderId: string | null;
  ocrRunningId: string | null;
  ocrStatusText: string;
  onBackToList: () => void;
  onTabChange: (tab: "files" | "results") => void;
  onSelectFolder: (folderId: string | null) => void;
  onCreateFolder: (name: string) => Promise<void>;
  onUploadFromDisk: () => Promise<void>;
  onOpenAttachDoc: () => void;
  onStartChat: () => void;
  onStartReviewTable: () => void;
  onStartTimeline: () => void;
  onOpenDraftModal: () => void;
  onToggleFileSelect: (fileId: string) => void;
  onToggleSelectAll: (ids: string[]) => void;
  onOpenFilePeek: (fileId: string) => void;
  onChangeCategory: (fileId: string, category: string) => Promise<void>;
  onToggleReview: (file: VaultFileRecord) => Promise<void>;
  onRunOcr: (file: VaultFileRecord) => Promise<void>;
  onDeleteFile: (fileId: string) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
  resultsSlot: React.ReactNode;
}

export function VaultWorkspaceView(props: VaultWorkspaceViewProps) {
  const { contents, activeTab, resultsCount, selectedFileIds, activeFolderId } = props;
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [uploadMenuOpen, setUploadMenuOpen] = useState(false);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [newFolderMode, setNewFolderMode] = useState(false);
  const [folderName, setFolderName] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
        setUploadMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, []);

  const activeFolder = contents.folders.find((f) => f.id === activeFolderId) ?? null;
  const scopeLabel = selectedFileIds.length > 0
    ? `Выбрано: ${formatFileCountRu(selectedFileIds.length)}`
    : `Весь архив (${formatFileCountRu(contents.vault.file_count)})`;

  async function submitFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!folderName.trim()) return;
    await props.onCreateFolder(folderName.trim());
    setFolderName("");
    setNewFolderMode(false);
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-[1160px] flex-col px-8 py-6">
      {/* Top Harvey breadcrumb + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-[13px] text-[var(--text-muted)]">
          <button
            type="button"
            onClick={props.onBackToList}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] px-1.5 py-1 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft width={14} height={14} strokeWidth={1.5} />
            <span>ИИ-Архив</span>
          </button>
          <NavArrowRight width={13} height={13} strokeWidth={1.5} />
          <span className="font-medium text-[var(--text-primary)]">{contents.vault.name}</span>
          {activeFolder && (
            <>
              <NavArrowRight width={13} height={13} strokeWidth={1.5} />
              <span className="text-[var(--text-secondary)]">{activeFolder.name}</span>
            </>
          )}
        </div>

        <div ref={menuRef} className="relative flex items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => { setUploadMenuOpen((v) => !v); setCreateMenuOpen(false); }}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Upload width={14} height={14} strokeWidth={1.5} />
              <span>Загрузить</span>
            </button>
            {uploadMenuOpen && (
              <div className="anim-pop absolute right-0 z-30 mt-1.5 w-[230px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]">
                <button
                  type="button"
                  onClick={() => { setUploadMenuOpen(false); void props.onUploadFromDisk(); }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Upload width={14} height={14} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                  <span>Файлы с компьютера</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setUploadMenuOpen(false); props.onOpenAttachDoc(); }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Page width={14} height={14} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                  <span>Из документов Legal</span>
                </button>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => { setCreateMenuOpen((v) => !v); setUploadMenuOpen(false); }}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[4px] bg-[var(--btn-primary-bg)] px-3.5 text-[13px] font-medium text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90"
            >
              <Plus width={14} height={14} strokeWidth={1.5} />
              <span>Создать</span>
              <NavArrowDown width={13} height={13} strokeWidth={1.5} />
            </button>
            {createMenuOpen && (
              <div
                role="menu"
                aria-label="Анализ архива"
                className="anim-pop absolute right-0 z-30 mt-1.5 w-[256px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]"
              >
                <div className="px-2.5 py-1.5 text-[11px] text-[var(--text-muted)]">
                  Анализ архива ({scopeLabel})
                </div>
                <button
                  type="button"
                  onClick={() => { setCreateMenuOpen(false); props.onStartChat(); }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <ChatBubbleEmpty width={15} height={15} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                  <span>Новый чат по архиву</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setCreateMenuOpen(false); props.onStartReviewTable(); }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Table width={15} height={15} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                  <span>Новая Review Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setCreateMenuOpen(false); props.onStartTimeline(); }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Clock width={15} height={15} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                  <span>Процессуальная хронология</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setCreateMenuOpen(false); props.onOpenDraftModal(); }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <PageEdit width={15} height={15} strokeWidth={1.5} className="text-[var(--text-muted)]" />
                  <span>Создать документ</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hero title + quiet Harvey metadata */}
      <div className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="font-serif text-[34px] leading-[1.12] font-normal tracking-[-0.02em] text-[var(--text-primary)]">
          {contents.vault.name}
        </h1>
        <div className="tabular-nums flex items-center gap-3 text-[13px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <Suitcase width={14} height={14} strokeWidth={1.5} />
            {contents.vault.code || "Архив"}
          </span>
          <span>{formatFileCountRu(contents.vault.file_count)}</span>
          <span>{formatBytesRu(contents.vault.total_size_bytes)}</span>
        </div>
      </div>

      {/* Sub-navigation bar */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => props.onTabChange("files")}
            className={[
              "cursor-pointer border-b-2 pb-2.5 text-[14px] transition-colors",
              activeTab === "files"
                ? "border-[var(--text-primary)] font-medium text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            Файлы
          </button>
          <button
            type="button"
            onClick={() => props.onTabChange("results")}
            className={[
              "cursor-pointer border-b-2 pb-2.5 text-[14px] transition-colors",
              activeTab === "results"
                ? "border-[var(--text-primary)] font-medium text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            Результаты анализа ({resultsCount})
          </button>
        </div>

        {activeTab === "files" && (
          <div className="flex items-center gap-2 pb-2 text-[12px]">
            <span className="text-[var(--text-muted)]">Изменён {formatShortDateRu(contents.vault.updated_at)}</span>
            {activeFolder && (
              <button type="button" onClick={() => props.onSelectFolder(null)} className="cursor-pointer rounded-[4px] border border-[var(--border-hairline)] px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]">
                ← Все файлы
              </button>
            )}
            <button
              type="button"
              onClick={() => setReviewOnly((v) => !v)}
              className={[
                "inline-flex cursor-pointer items-center gap-1 rounded-[4px] border px-2 py-1",
                reviewOnly
                  ? "border-amber-600/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                  : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]",
              ].join(" ")}
            >
              <Bookmark width={12} height={12} strokeWidth={1.5} />
              <span>На проверке ({contents.vault.needs_review_count})</span>
            </button>
            {newFolderMode ? (
              <form onSubmit={(e) => void submitFolder(e)} className="flex items-center gap-1">
                <input
                  autoFocus
                  type="text"
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  placeholder="Название папки..."
                  className="h-7 w-[150px] rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)]"
                />
                <button type="submit" className="h-7 cursor-pointer rounded-[4px] bg-[var(--btn-primary-bg)] px-2 text-[12px] text-[var(--btn-primary-fg)]">OK</button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setNewFolderMode(true)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <FolderPlus width={12} height={12} strokeWidth={1.5} />
                <span>Папка</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main body */}
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
        {activeTab === "files" ? (
          <VaultFilesTable
            folders={contents.folders}
            files={contents.files}
            activeFolderId={activeFolderId}
            selectedFileIds={selectedFileIds}
            reviewOnly={reviewOnly}
            ocrRunningId={props.ocrRunningId}
            ocrStatusText={props.ocrStatusText}
            onSelectFolder={props.onSelectFolder}
            onToggleFileSelect={props.onToggleFileSelect}
            onToggleSelectAll={props.onToggleSelectAll}
            onOpenFilePeek={props.onOpenFilePeek}
            onChangeCategory={props.onChangeCategory}
            onToggleReview={props.onToggleReview}
            onRunOcr={props.onRunOcr}
            onDeleteFile={props.onDeleteFile}
            onDeleteFolder={props.onDeleteFolder}
          />
        ) : (
          props.resultsSlot
        )}
      </div>
    </div>
  );
}
