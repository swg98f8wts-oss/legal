import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listVaults: vi.fn(),
  upsertVault: vi.fn(),
  deleteVault: vi.fn(),
  listVaultContents: vi.fn(),
  listVaultThreads: vi.fn(),
  listVaultAnalyses: vi.fn(),
  createVaultFolder: vi.fn(),
  deleteVaultFolder: vi.fn(),
  importVaultFiles: vi.fn(),
  attachDocToVault: vi.fn(),
  updateVaultFileMeta: vi.fn(),
  deleteVaultFile: vi.fn(),
  getVaultFileDetail: vi.fn(),
  listClients: vi.fn(),
  listDocuments: vi.fn(),
  listChatThreads: vi.fn(),
  saveDocument: vi.fn(),
  runVaultReviewTable: vi.fn(),
  updateVaultAnalysisPayload: vi.fn(),
  onVaultOcrProgress: vi.fn(() => Promise.resolve(() => {})),
  onVaultAnalysisProgress: vi.fn(() => Promise.resolve(() => {})),
  onVaultChatStream: vi.fn(() => Promise.resolve(() => {})),
  dialogOpen: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: mocks.dialogOpen }));
vi.mock("@/lib/ipc", () => ({ ipc: mocks, isTauriRuntime: () => false }));

import { Sidebar } from "@/components/layout/Sidebar";
import { ConfirmDialogHost } from "@/components/ui/ConfirmDialogHost";
import { CitationText } from "@/features/chat/CitationText";
import { VaultReviewTableView } from "@/features/vault/VaultReviewTableView";
import { VaultSourcePeekPanel } from "@/features/vault/VaultSourcePeekPanel";
import { VaultView } from "@/features/vault/VaultView";
import { useAppStore } from "@/store/useAppStore";

const SAMPLE_VAULT = {
  id: "v-1",
  name: "Дело А40-12345/2026",
  code: "А40-12345/2026",
  description: "",
  client_id: null,
  file_count: 2,
  total_size_bytes: 204800,
  needs_review_count: 1,
  created_at: "2026-12-20T10:00:00Z",
  updated_at: "2026-12-23T10:00:00Z",
};

const SAMPLE_FILES = [
  {
    id: "f-1",
    vault_id: "v-1",
    folder_id: null,
    source_doc_id: null,
    filename: "Решение АС.pdf",
    ext: "pdf",
    disk_path: "/tmp/f1.pdf",
    size_bytes: 120000,
    doc_category: "court_decision",
    ocr_status: "ready",
    page_count: 6,
    needs_review: true,
    review_note: "Проверить срок",
    created_at: "2026-12-22T10:00:00Z",
    updated_at: "2026-12-23T10:00:00Z",
  },
  {
    id: "f-2",
    vault_id: "v-1",
    folder_id: null,
    source_doc_id: null,
    filename: "Скан_акта.pdf",
    ext: "pdf",
    disk_path: "/tmp/f2.pdf",
    size_bytes: 84800,
    doc_category: "case_material",
    ocr_status: "needs_ocr",
    page_count: 3,
    needs_review: false,
    review_note: "",
    created_at: "2026-12-22T10:00:00Z",
    updated_at: "2026-12-23T10:00:00Z",
  },
];

describe("ИИ-Архив (Harvey Vault) UI & Source Verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({
      activeRoute: "vault",
      activeVaultId: null,
      vaultSubView: "files",
      activeVaultAnalysisId: null,
      activeVaultThreadId: null,
      vaultPeek: null,
      lawPeek: null,
    });
    mocks.listVaults.mockResolvedValue([SAMPLE_VAULT]);
    mocks.listClients.mockResolvedValue([]);
    mocks.listDocuments.mockResolvedValue([]);
    mocks.listChatThreads.mockResolvedValue([]);
    mocks.listVaultContents.mockResolvedValue({ vault: SAMPLE_VAULT, folders: [], files: SAMPLE_FILES });
    mocks.listVaultThreads.mockResolvedValue([]);
    mocks.listVaultAnalyses.mockResolvedValue([]);
    mocks.deleteVault.mockResolvedValue(undefined);
    mocks.getVaultFileDetail.mockResolvedValue({
      file: SAMPLE_FILES[0],
      chunks: [
        { id: "c-1", vault_id: "v-1", file_id: "f-1", chunk_index: 0, page_number: 1, location_label: "стр. 1", content: "Вводная часть решения." },
        { id: "c-2", vault_id: "v-1", file_id: "f-1", chunk_index: 1, page_number: 4, location_label: "стр. 4", content: "Суд приходит к выводу о пропуске срока исковой давности." },
      ],
    });
    mocks.updateVaultFileMeta.mockImplementation(async (p) => ({ ...SAMPLE_FILES[0], ...p }));
    mocks.saveDocument.mockResolvedValue({ id: "doc-new", title: "Review Table" });
  });

  afterEach(() => cleanup());

  it("renders ИИ-Архив in Sidebar, opens Harvey-style files table with OCR pill & + Создать menu, and confirms delete", async () => {
    render(
      <>
        <Sidebar />
        <VaultView />
        <ConfirmDialogHost />
      </>,
    );

    expect(screen.getByRole("button", { name: "ИИ-Архив" })).toBeTruthy();
    const row = await screen.findByText("Дело А40-12345/2026");

    // Delete requires red confirmation modal
    fireEvent.click(screen.getByRole("button", { name: "Удалить архив Дело А40-12345/2026" }));
    expect(await screen.findByText("Удалить архив?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Отмена" }));
    expect(mocks.deleteVault).not.toHaveBeenCalled();

    // Open archive workspace
    fireEvent.click(row);
    expect(await screen.findByText("Решение АС.pdf")).toBeTruthy();
    expect(screen.getByRole("button", { name: /OCR/i })).toBeTruthy();

    // Open Harvey + Создать dropdown
    fireEvent.click(screen.getByRole("button", { name: /Создать/i }));
    expect(screen.getByText("Новый чат по архиву")).toBeTruthy();
    expect(screen.getByText("Новая Review Table")).toBeTruthy();
    expect(screen.getByText("Процессуальная хронология")).toBeTruthy();
    expect(screen.getByText("Создать документ")).toBeTruthy();
  });

  it("renders clickable vault citation pill in CitationText and opens VaultSourcePeekPanel with highlighted chunk", async () => {
    const openVaultPeek = useAppStore.getState().openVaultPeek;
    render(
      <>
        <CitationText
          text="Истец пропустил срок [[vault:f-1:c-2|Решение АС, стр. 4]]."
          onOpenCitation={vi.fn()}
          onOpenVaultSource={openVaultPeek}
        />
        <VaultSourcePeekPanel />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Решение АС, стр\. 4/i }));
    const citedText = await screen.findByText(/пропуске срока исковой давности/i);
    expect(citedText.closest("[data-highlighted]")?.getAttribute("data-highlighted")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "На проверке" }));
    await waitFor(() => expect(mocks.updateVaultFileMeta).toHaveBeenCalledWith(expect.objectContaining({ file_id: "f-1", needs_review: false })));
  });

  it("renders Review Table cells with source citations and exports to Legal document editor", async () => {
    const analysis = {
      id: "an-1",
      vault_id: "v-1",
      kind: "review_table",
      title: "Анализ решений",
      scope_file_ids: ["f-1"],
      payload: {
        columns: [{ id: "holding", name: "Ключевой вывод", prompt: "Вывод суда" }],
        rows: [
          {
            file_id: "f-1",
            filename: "Решение АС.pdf",
            doc_category: "court_decision",
            needs_review: false,
            cells: {
              holding: {
                value: "В иске отказано по давности",
                file_id: "f-1",
                chunk_id: "c-2",
                location_label: "стр. 4",
                quote: "пропуске срока исковой давности",
                needs_review: false,
              },
            },
          },
        ],
      },
      created_at: "2026-12-23T10:00:00Z",
      updated_at: "2026-12-23T10:00:00Z",
    };

    render(
      <VaultReviewTableView
        vault={SAMPLE_VAULT}
        analysis={analysis}
        scopeFileIds={["f-1"]}
        onSaved={vi.fn()}
        onToggleFileReview={vi.fn(async () => {})}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText("В иске отказано по давности")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "стр. 4" }));
    expect(useAppStore.getState().vaultPeek).toEqual(expect.objectContaining({ fileId: "f-1", chunkId: "c-2" }));

    fireEvent.click(screen.getByRole("button", { name: "В редактор" }));
    await waitFor(() => expect(mocks.saveDocument).toHaveBeenCalledTimes(1));
  });
});
