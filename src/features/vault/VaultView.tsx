import { useCallback, useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { VaultChatView } from "@/features/vault/VaultChatView";
import { VaultListView } from "@/features/vault/VaultListView";
import { AttachLegalDocModal, CreateVaultModal, DraftFromVaultModal } from "@/features/vault/VaultModals";
import { runVaultFileOcr } from "@/features/vault/pdfOcrClient";
import { VaultResultsList } from "@/features/vault/VaultResultsList";
import { VaultReviewTableView } from "@/features/vault/VaultReviewTableView";
import { VaultTimelineView } from "@/features/vault/VaultTimelineView";
import { VaultWorkspaceView } from "@/features/vault/VaultWorkspaceView";
import { ipc, isTauriRuntime } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "@/store/useToastStore";
import type {
  ClientRecord, DocumentRecord, VaultAnalysisRecord, VaultContents,
  VaultFileRecord, VaultRecord, VaultThreadRecord,
} from "@/types/legal";

export function VaultView() {
  const {
    activeVaultId, vaultSubView, activeVaultAnalysisId, activeVaultThreadId,
    openVault, setVaultSubView, openVaultPeek, openDocument, refreshRecents,
  } = useAppStore();

  const [vaults, setVaults] = useState<VaultRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [legalDocs, setLegalDocs] = useState<DocumentRecord[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [contents, setContents] = useState<VaultContents | null>(null);
  const [threads, setThreads] = useState<VaultThreadRecord[]>([]);
  const [analyses, setAnalyses] = useState<VaultAnalysisRecord[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [ocrRunningId, setOcrRunningId] = useState<string | null>(null);
  const [ocrStatusText, setOcrStatusText] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [modal, setModal] = useState<"create" | "attach_doc" | "draft" | null>(null);

  const loadVaults = useCallback(async () => {
    setListLoading(true);
    try {
      const [vRows, cRows] = await Promise.all([ipc.listVaults(), ipc.listClients(null)]);
      setVaults(vRows);
      setClients(cRows);
    } finally {
      setListLoading(false);
    }
  }, []);

  const loadWorkspace = useCallback(async (vaultId: string) => {
    try {
      const [c, t, a] = await Promise.all([
        ipc.listVaultContents(vaultId),
        ipc.listVaultThreads(vaultId),
        ipc.listVaultAnalyses(vaultId),
      ]);
      setContents(c);
      setThreads(t);
      setAnalyses(a);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Не удалось загрузить архив", "danger");
      openVault(null);
    }
  }, [openVault]);

  useEffect(() => { void loadVaults(); }, [loadVaults]);

  useEffect(() => {
    if (!activeVaultId) { setContents(null); setSelectedFileIds([]); setActiveFolderId(null); return; }
    void loadWorkspace(activeVaultId);
  }, [activeVaultId, loadWorkspace]);

  // Native Tauri drag-and-drop file import into active vault
  useEffect(() => {
    if (!activeVaultId || !isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    void import("@tauri-apps/api/webview").then(({ getCurrentWebview }) =>
      getCurrentWebview().onDragDropEvent((ev) => {
        if (ev.payload.type === "over") setDragOver(true);
        else if (ev.payload.type === "leave") setDragOver(false);
        else if (ev.payload.type === "drop") {
          setDragOver(false);
          const paths = ev.payload.paths;
          if (paths.length > 0) {
            void ipc.importVaultFiles(activeVaultId, activeFolderId, paths)
              .then((added) => { toast(`Загружено файлов: ${added.length}`); void loadWorkspace(activeVaultId); })
              .catch((e) => toast(e instanceof Error ? e.message : "Ошибка загрузки файлов", "danger"));
          }
        }
      }),
    ).then((fn) => { unlisten = fn; }).catch(() => {});
    return () => { unlisten?.(); };
  }, [activeVaultId, activeFolderId, loadWorkspace]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    void ipc.onVaultOcrProgress((ev) => {
      setOcrStatusText(`${ev.current_page}/${ev.total_pages}`);
    }).then((fn) => { unlisten = fn; }).catch(() => {});
    return () => { unlisten?.(); };
  }, []);

  async function handleUploadFromDisk() {
    if (!activeVaultId) return;
    const picked = await open({
      multiple: true,
      filters: [{ name: "Документы и сканы", extensions: ["pdf", "docx", "txt", "md", "png", "jpg", "jpeg", "webp"] }],
    });
    const paths = Array.isArray(picked) ? picked : typeof picked === "string" ? [picked] : [];
    if (paths.length === 0) return;
    try {
      const added = await ipc.importVaultFiles(activeVaultId, activeFolderId, paths);
      const scans = added.filter((f) => f.ocr_status === "needs_ocr").length;
      toast(scans > 0 ? `Загружено: ${added.length} (сканов для OCR: ${scans})` : `Загружено файлов: ${added.length}`);
      await loadWorkspace(activeVaultId);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Ошибка импорта файлов", "danger");
    }
  }

  async function handleRunOcr(file: VaultFileRecord) {
    if (!activeVaultId || ocrRunningId) return;
    setOcrRunningId(file.id);
    setOcrStatusText("OCR...");
    try {
      await runVaultFileOcr(file, setOcrStatusText);
      toast(`Распознан скан «${file.filename}»`);
      await loadWorkspace(activeVaultId);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Ошибка Vision OCR", "danger");
    } finally {
      setOcrRunningId(null);
      setOcrStatusText("");
    }
  }

  if (!activeVaultId) {
    return (
      <>
        <VaultListView
          vaults={vaults}
          clients={clients}
          loading={listLoading}
          onOpenVault={(id) => openVault(id)}
          onCreateClick={() => setModal("create")}
          onDeleteVault={async (v) => {
            await ipc.deleteVault(v.id);
            toast(`Архив «${v.name}» удалён`);
            await loadVaults();
          }}
        />
        {modal === "create" && (
          <CreateVaultModal
            clients={clients}
            onSubmit={async (data) => {
              const created = await ipc.upsertVault(data);
              toast(`Создан архив «${created.name}»`);
              await loadVaults();
              openVault(created.id);
            }}
            onClose={() => setModal(null)}
          />
        )}
      </>
    );
  }

  if (!contents) {
    return <div className="p-8 text-[14px] text-[var(--text-muted)]">Загрузка архива...</div>;
  }

  const activeAnalysis = analyses.find((a) => a.id === activeVaultAnalysisId) ?? null;

  if (vaultSubView === "chat") {
    return (
      <VaultChatView
        vault={contents.vault}
        threadId={activeVaultThreadId}
        scopeFileIds={selectedFileIds}
        onThreadCreated={(tid) => { setVaultSubView("chat", { threadId: tid }); void loadWorkspace(activeVaultId); }}
        onBack={() => { setVaultSubView("files"); void loadWorkspace(activeVaultId); }}
      />
    );
  }

  if (vaultSubView === "table") {
    return (
      <VaultReviewTableView
        vault={contents.vault}
        analysis={activeAnalysis?.kind === "review_table" ? activeAnalysis : null}
        scopeFileIds={selectedFileIds}
        onSaved={(rec) => { setVaultSubView("table", { analysisId: rec.id }); void loadWorkspace(activeVaultId); }}
        onToggleFileReview={async (fid, next) => { await ipc.updateVaultFileMeta({ file_id: fid, needs_review: next }); void loadWorkspace(activeVaultId); }}
        onBack={() => { setVaultSubView("files"); void loadWorkspace(activeVaultId); }}
      />
    );
  }

  if (vaultSubView === "timeline") {
    return (
      <VaultTimelineView
        vault={contents.vault}
        analysis={activeAnalysis?.kind === "timeline" ? activeAnalysis : null}
        scopeFileIds={selectedFileIds}
        onSaved={(rec) => { setVaultSubView("timeline", { analysisId: rec.id }); void loadWorkspace(activeVaultId); }}
        onBack={() => { setVaultSubView("files"); void loadWorkspace(activeVaultId); }}
      />
    );
  }

  return (
    <div className="relative h-full">
      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-black/25 backdrop-blur-[1px]">
          <div className="rounded-[8px] border border-[var(--text-primary)] bg-[var(--bg-elevated)] px-6 py-4 text-[14px] font-medium text-[var(--text-primary)] shadow-[var(--shadow-popover)]">
            Отпустите файлы, чтобы загрузить в «{contents.vault.name}»
          </div>
        </div>
      )}

      <VaultWorkspaceView
        contents={contents}
        activeTab={vaultSubView === "results" ? "results" : "files"}
        resultsCount={threads.length + analyses.length}
        selectedFileIds={selectedFileIds}
        activeFolderId={activeFolderId}
        ocrRunningId={ocrRunningId}
        ocrStatusText={ocrStatusText}
        onBackToList={() => { openVault(null); void loadVaults(); }}
        onTabChange={(t) => setVaultSubView(t)}
        onSelectFolder={setActiveFolderId}
        onCreateFolder={async (name) => { await ipc.createVaultFolder(activeVaultId, name); await loadWorkspace(activeVaultId); }}
        onUploadFromDisk={handleUploadFromDisk}
        onOpenAttachDoc={() => { void ipc.listDocuments(null, null).then(setLegalDocs).catch(() => {}); setModal("attach_doc"); }}
        onStartChat={() => setVaultSubView("chat", { threadId: null })}
        onStartReviewTable={() => setVaultSubView("table", { analysisId: null })}
        onStartTimeline={() => setVaultSubView("timeline", { analysisId: null })}
        onOpenDraftModal={() => setModal("draft")}
        onToggleFileSelect={(fid) => setSelectedFileIds((prev) => prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid])}
        onToggleSelectAll={(ids) => setSelectedFileIds((prev) => ids.every((id) => prev.includes(id)) ? prev.filter((id) => !ids.includes(id)) : Array.from(new Set([...prev, ...ids])))}
        onOpenFilePeek={(fid) => openVaultPeek({ fileId: fid })}
        onChangeCategory={async (fid, cat) => { await ipc.updateVaultFileMeta({ file_id: fid, doc_category: cat }); await loadWorkspace(activeVaultId); }}
        onToggleReview={async (f) => { await ipc.updateVaultFileMeta({ file_id: f.id, needs_review: !f.needs_review }); await loadWorkspace(activeVaultId); }}
        onRunOcr={handleRunOcr}
        onDeleteFile={async (fid) => { await ipc.deleteVaultFile(fid); setSelectedFileIds((p) => p.filter((x) => x !== fid)); await loadWorkspace(activeVaultId); }}
        onDeleteFolder={async (fid) => { await ipc.deleteVaultFolder(fid); if (activeFolderId === fid) setActiveFolderId(null); await loadWorkspace(activeVaultId); }}
        resultsSlot={
          <VaultResultsList
            threads={threads}
            analyses={analyses}
            onOpenThread={(tid) => setVaultSubView("chat", { threadId: tid })}
            onDeleteThread={async (tid) => { await ipc.deleteChatThread(tid); await loadWorkspace(activeVaultId); }}
            onOpenAnalysis={(a) => setVaultSubView(a.kind === "timeline" ? "timeline" : "table", { analysisId: a.id })}
            onDeleteAnalysis={async (aid) => { await ipc.deleteVaultAnalysis(aid); await loadWorkspace(activeVaultId); }}
          />
        }
      />

      {modal === "attach_doc" && (
        <AttachLegalDocModal
          docs={legalDocs}
          onSelect={async (docId) => {
            await ipc.attachDocToVault(activeVaultId, activeFolderId, docId);
            toast("Документ Legal добавлен в архив");
            await loadWorkspace(activeVaultId);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === "draft" && (
        <DraftFromVaultModal
          scopeCount={selectedFileIds.length > 0 ? selectedFileIds.length : contents.vault.file_count}
          onDraft={async ({ docType, title, instruction }) => {
            const docId = await ipc.draftDocumentFromVault(activeVaultId, selectedFileIds, docType, title, instruction);
            await refreshRecents();
            openDocument(docId);
            toast("Черновик создан по материалам архива");
          }}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
