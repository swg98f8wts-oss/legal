import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockSendChatMessage,
  mockGetChatMessages,
  mockListChatThreads,
  mockListDocuments,
  mockListClients,
  mockAttachClientFile,
  mockGetDocument,
  mockRestoreDocumentVersion,
  mockOnChatStream,
  mockDialogOpen,
} = vi.hoisted(() => ({
  mockSendChatMessage: vi.fn(),
  mockGetChatMessages: vi.fn(),
  mockListChatThreads: vi.fn(),
  mockListDocuments: vi.fn(),
  mockListClients: vi.fn(),
  mockAttachClientFile: vi.fn(),
  mockGetDocument: vi.fn(),
  mockRestoreDocumentVersion: vi.fn(),
  mockOnChatStream: vi.fn(),
  mockDialogOpen: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: mockDialogOpen,
}));

vi.mock("@/lib/ipc", () => ({
  ipc: {
    sendChatMessage: mockSendChatMessage,
    getChatMessages: mockGetChatMessages,
    listChatThreads: mockListChatThreads,
    listDocuments: mockListDocuments,
    listClients: mockListClients,
    attachClientFile: mockAttachClientFile,
    getDocument: mockGetDocument,
    restoreDocumentVersion: mockRestoreDocumentVersion,
    onChatStream: mockOnChatStream,
  },
}));

import { ChatView } from "@/features/chat/ChatView";
import { useAppStore } from "@/store/useAppStore";

describe("ChatView (AI Assistant Home)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListClients.mockResolvedValue([
      { id: "c-1", kind: "org", name: "ООО «Вектор»", short_name: "ООО «Вектор»", inn: "7701234567", ogrn: "", kpp: "", address: "", phone: "", email: "", contact_person: "", matter_summary: "", created_at: "", updated_at: "" },
    ]);
    mockGetChatMessages.mockResolvedValue([]);
    mockListChatThreads.mockResolvedValue([]);
    mockListDocuments.mockResolvedValue([]);
    mockOnChatStream.mockResolvedValue(() => {});
    mockGetDocument.mockResolvedValue({
      id: "doc-1", title: "Досудебная претензия — ООО «Вектор»", doc_type: "pretension",
      client_id: "c-1", template_id: null, content_json: "{}", plain_text: "",
      claim_amount_kopecks: null, state_duty_kopecks: null, court_type: null, created_at: "", updated_at: "",
    });
    mockRestoreDocumentVersion.mockResolvedValue({ id: "doc-1", title: "Досудебная претензия — ООО «Вектор»" });
    useAppStore.setState({
      activeRoute: "chat", activeDocId: null, activeThreadId: null, activeClientId: null, lawPeek: null,
    });
  });

  afterEach(() => cleanup());

  it("renders calm empty state with greeting, composer controls, and 4 exact CTA chips without extra copy", async () => {
    render(<ChatView />);
    const heading = await screen.findByRole("heading", { name: "Чем помочь?" });
    expect(heading).toBeTruthy();

    expect(screen.getByRole("button", { name: "+ Файл" })).toBeTruthy();
    expect(screen.getByLabelText("Доверитель")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Кодексы" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Практика" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Файлы" })).toBeTruthy();

    for (const label of ["Составить претензию", "Подготовить иск", "Проверить договор", "Подобрать практику"]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
    expect(document.querySelectorAll("p").length).toBe(0);
  });

  it("sends prompt, renders ToolCallTrace, clickable ст. 395 ГК РФ citation, GeneratedDocCard, and rollback CTA", async () => {
    mockSendChatMessage.mockResolvedValue({
      thread_id: "t-1",
      user_message_id: "m-1",
      assistant_message_id: "m-2",
      content: "Применяется ст. 395 ГК РФ к денежному обязательству. Документ готов.",
      tool_calls: [
        { name: "get_article", args: { code_id: "GK_RF", article_num: "395" }, summary: "Получена ст. 395 ГК РФ", ok: true },
        { name: "update_document", args: { doc_id: "doc-1" }, summary: "Документ обновлён", ok: true },
      ],
      linked_doc_id: "doc-1",
      rollback_version_id: "ver-99",
    });

    render(<ChatView />);
    const textarea = await screen.findByPlaceholderText(/Задайте правовой вопрос/i);
    fireEvent.change(textarea, { target: { value: "Подготовь претензию по ст. 395 ГК РФ" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => expect(mockSendChatMessage).toHaveBeenCalledTimes(1));

    const citeBtn = await screen.findByRole("button", { name: "ст. 395 ГК РФ" });
    fireEvent.click(citeBtn);
    expect(useAppStore.getState().lawPeek).toEqual({ codeId: "GK_RF", articleNum: "395" });

    const traceToggle = screen.getByRole("button", { name: /Действия ассистента/i });
    fireEvent.click(traceToggle);
    expect(screen.getByText("Чтение статьи")).toBeTruthy();

    const openBtn = await screen.findByRole("button", { name: "Открыть в редакторе" });
    fireEvent.click(openBtn);
    expect(useAppStore.getState().activeDocId).toBe("doc-1");
    expect(useAppStore.getState().activeRoute).toBe("editor");

    const rollbackBtn = screen.getByRole("button", { name: "Отменить правку ИИ" });
    fireEvent.click(rollbackBtn);
    await waitFor(() => expect(mockRestoreDocumentVersion).toHaveBeenCalledWith("doc-1", "ver-99"));
    expect(await screen.findByText("Правка ИИ отменена")).toBeTruthy();
  });

  it("shows clean inline Russian error when attaching a scanned PDF without text layer", async () => {
    mockDialogOpen.mockResolvedValue("/tmp/scan.pdf");
    mockAttachClientFile.mockRejectedValue({ kind: "PdfNoTextLayer", message: "PDF без текстового слоя" });

    render(<ChatView />);
    const attachBtn = await screen.findByRole("button", { name: "+ Файл" });
    fireEvent.click(attachBtn);

    expect(await screen.findByText(/текстового слоя/i)).toBeTruthy();
  });
});
