import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendChatMessage: vi.fn(),
  getChatMessages: vi.fn(),
  listChatThreads: vi.fn(),
  deleteChatThread: vi.fn(),
  listDocuments: vi.fn(),
  listClients: vi.fn(),
  attachClientFile: vi.fn(),
  getDocument: vi.fn(),
  restoreDocumentVersion: vi.fn(),
  onChatStream: vi.fn(),
  dialogOpen: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: mocks.dialogOpen }));
vi.mock("@/lib/ipc", () => ({
  ipc: {
    sendChatMessage: mocks.sendChatMessage,
    getChatMessages: mocks.getChatMessages,
    listChatThreads: mocks.listChatThreads,
    deleteChatThread: mocks.deleteChatThread,
    listDocuments: mocks.listDocuments,
    listClients: mocks.listClients,
    attachClientFile: mocks.attachClientFile,
    getDocument: mocks.getDocument,
    restoreDocumentVersion: mocks.restoreDocumentVersion,
    onChatStream: mocks.onChatStream,
  },
}));

import { ConfirmDialogHost } from "@/components/ui/ConfirmDialogHost";
import { ChatView } from "@/features/chat/ChatView";
import { useAppStore } from "@/store/useAppStore";

describe("ChatView (AI Assistant Home)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listClients.mockResolvedValue([
      { id: "c-1", kind: "org", name: "ООО «Вектор»", short_name: "ООО «Вектор»", inn: "7701234567", ogrn: "", kpp: "", address: "", phone: "", email: "", contact_person: "", matter_summary: "", created_at: "", updated_at: "" },
    ]);
    mocks.getChatMessages.mockResolvedValue([]);
    mocks.listChatThreads.mockResolvedValue([]);
    mocks.listDocuments.mockResolvedValue([]);
    mocks.onChatStream.mockResolvedValue(() => {});
    mocks.getDocument.mockResolvedValue({
      id: "doc-1", title: "Досудебная претензия — ООО «Вектор»", doc_type: "pretension",
      client_id: "c-1", template_id: null, content_json: "{}", plain_text: "",
      claim_amount_kopecks: null, state_duty_kopecks: null, court_type: null, created_at: "", updated_at: "",
    });
    mocks.restoreDocumentVersion.mockResolvedValue({ id: "doc-1", title: "Досудебная претензия — ООО «Вектор»" });
    useAppStore.setState({ activeRoute: "chat", activeDocId: null, activeThreadId: null, activeClientId: null, lawPeek: null });
  });

  afterEach(() => cleanup());

  it("renders calm empty state with greeting, composer controls, and colored CTA chips without extra copy", async () => {
    render(<ChatView />);
    expect(await screen.findByRole("heading", { name: "Чем помочь?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Прикрепить файл" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Диктовка голосом" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Источники и доверитель" }));
    expect(screen.getByLabelText("Доверитель")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Кодексы РФ" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Судебная практика" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Файлы доверителя" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Интернет" })).toBeTruthy();

    for (const label of ["Составить претензию", "Подготовить иск", "Проверить договор", "Подобрать практику"]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
    expect(screen.getAllByRole("button", { name: "Глубокое исследование" }).length).toBeGreaterThanOrEqual(2);
    expect(document.querySelectorAll("p").length).toBe(0);
  });

  it("sends prompt, renders ToolCallTrace, clickable ст. 395 ГК РФ citation, GeneratedDocCard, and rollback CTA", async () => {
    mocks.sendChatMessage.mockResolvedValue({
      thread_id: "t-1", user_message_id: "m-1", assistant_message_id: "m-2",
      content: "Применяется ст. 395 ГК РФ к денежному обязательству. Документ готов.",
      tool_calls: [
        { name: "get_article", args: { code_id: "GK_RF", article_num: "395" }, summary: "Получена ст. 395 ГК РФ", ok: true },
        { name: "update_document", args: { doc_id: "doc-1" }, summary: "Документ обновлён", ok: true },
      ],
      linked_doc_id: "doc-1", rollback_version_id: "ver-99",
    });

    render(<ChatView />);
    const textarea = await screen.findByPlaceholderText(/Задайте правовой вопрос/i);
    fireEvent.change(textarea, { target: { value: "Подготовь претензию по ст. 395 ГК РФ" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });
    await waitFor(() => expect(mocks.sendChatMessage).toHaveBeenCalledTimes(1));

    fireEvent.click(await screen.findByRole("button", { name: "ст. 395 ГК РФ" }));
    expect(useAppStore.getState().lawPeek).toEqual({ codeId: "GK_RF", articleNum: "395" });

    fireEvent.click(screen.getByRole("button", { name: /Ход работы агента/i }));
    expect(screen.getByText("Чтение статьи")).toBeTruthy();

    fireEvent.click(await screen.findByRole("button", { name: "Открыть в редакторе" }));
    expect(useAppStore.getState().activeDocId).toBe("doc-1");
    expect(useAppStore.getState().activeRoute).toBe("editor");

    fireEvent.click(screen.getByRole("button", { name: "Отменить правку ИИ" }));
    await waitFor(() => expect(mocks.restoreDocumentVersion).toHaveBeenCalledWith("doc-1", "ver-99"));
    expect(await screen.findByText("Правка ИИ отменена")).toBeTruthy();
  });

  it("shows clean inline Russian error when attaching a scanned PDF without text layer", async () => {
    mocks.dialogOpen.mockResolvedValue("/tmp/scan.pdf");
    mocks.attachClientFile.mockRejectedValue({ kind: "PdfNoTextLayer", message: "PDF без текстового слоя" });

    render(<ChatView />);
    fireEvent.click(await screen.findByRole("button", { name: "Прикрепить файл" }));
    expect((await screen.findAllByText(/текстового слоя/i)).length).toBeGreaterThan(0);
  });

  it("resets cleanly on Новый чат and does not leak stale store activeDocId into new chats", async () => {
    useAppStore.setState({ activeDocId: "stale-editor-doc" });
    mocks.sendChatMessage.mockResolvedValue({
      thread_id: "t-2", user_message_id: "u-1", assistant_message_id: "a-1",
      content: "Ответ ассистента.", tool_calls: [], linked_doc_id: null, rollback_version_id: null,
    });

    render(<ChatView />);
    const textarea = await screen.findByPlaceholderText(/Задайте правовой вопрос/i);
    fireEvent.change(textarea, { target: { value: "Новый вопрос" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });
    await waitFor(() => expect(mocks.sendChatMessage).toHaveBeenCalledTimes(1));
    expect(mocks.sendChatMessage.mock.calls[0][0].context.active_doc_id).toBeNull();

    fireEvent.click(await screen.findByRole("button", { name: "Новый чат" }));
    expect(await screen.findByRole("heading", { name: "Чем помочь?" })).toBeTruthy();
    expect(useAppStore.getState().activeThreadId).toBeNull();
  });

  it("deletes the active chat thread after red confirmation dialog", async () => {
    mocks.deleteChatThread.mockResolvedValue(undefined);
    mocks.getChatMessages.mockResolvedValue([
      { id: "m-1", role: "user", content: "Старый вопрос", tool_calls: [], linked_doc_id: null },
    ]);
    useAppStore.setState({ activeRoute: "chat", activeThreadId: "t-del" });

    render(<><ChatView /><ConfirmDialogHost /></>);
    expect(await screen.findByText("Старый вопрос")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Удалить текущий чат" }));
    expect(await screen.findByText("Удалить чат?")).toBeTruthy();
    expect(screen.getByText("Вы уверены, что хотите удалить этот чат?")).toBeTruthy();
    const confirmBtns = screen.getAllByRole("button", { name: "Удалить" });
    fireEvent.click(confirmBtns[confirmBtns.length - 1]);
    await waitFor(() => expect(mocks.deleteChatThread).toHaveBeenCalledWith("t-del"));
    expect(useAppStore.getState().activeThreadId).toBeNull();
  });
});
