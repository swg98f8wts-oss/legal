import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendChatMessage: vi.fn(),
  cancelChatStream: vi.fn(),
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
    cancelChatStream: mocks.cancelChatStream,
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
import { ReasoningTrace } from "@/features/chat/ReasoningTrace";
import { useAppStore } from "@/store/useAppStore";

describe("ChatView (AI Assistant Home)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.cancelChatStream.mockResolvedValue(true);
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

  it("propagates all 4 source toggles to sendChatMessage and persists them across remounts", async () => {
    mocks.sendChatMessage.mockResolvedValue({
      thread_id: "t-src", user_message_id: "u-1", assistant_message_id: "a-1",
      content: "Готово.", tool_calls: [], linked_doc_id: null, rollback_version_id: null,
    });

    const { unmount } = render(<ChatView />);
    fireEvent.click(await screen.findByRole("button", { name: "Источники и доверитель" }));
    fireEvent.click(screen.getByRole("button", { name: "Кодексы РФ" }));
    fireEvent.click(screen.getByRole("button", { name: "Интернет" }));

    const textarea = screen.getByPlaceholderText(/Задайте правовой вопрос/i);
    fireEvent.change(textarea, { target: { value: "Проверь источники" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });
    await waitFor(() => expect(mocks.sendChatMessage).toHaveBeenCalledTimes(1));
    expect(mocks.sendChatMessage.mock.calls[0][0].context).toMatchObject({
      use_codes: false,
      use_practice: true,
      use_files: true,
      use_web: false,
    });

    unmount();
    render(<ChatView />);
    fireEvent.click(await screen.findByRole("button", { name: "Источники и доверитель" }));
    expect(screen.getByRole("button", { name: "Кодексы РФ" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Интернет" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Судебная практика" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("invokes cancelChatStream with matching request_id when clicking Stop mid-generation", async () => {
    let resolveTurn!: (v: unknown) => void;
    mocks.sendChatMessage.mockImplementation(() => new Promise((r) => { resolveTurn = r; }));

    render(<ChatView />);
    const textarea = await screen.findByPlaceholderText(/Задайте правовой вопрос/i);
    fireEvent.change(textarea, { target: { value: "Долгий анализ" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    const stopBtn = await screen.findByRole("button", { name: "Остановить генерацию" });
    const reqId = mocks.sendChatMessage.mock.calls[0][0].context.request_id;
    expect(typeof reqId).toBe("string");

    fireEvent.click(stopBtn);
    await waitFor(() => expect(mocks.cancelChatStream).toHaveBeenCalledWith(reqId));
    resolveTurn({
      thread_id: "t-stop", user_message_id: "u-1", assistant_message_id: "a-1",
      content: "", tool_calls: [], linked_doc_id: null, rollback_version_id: null,
    });
  });

  it("renders dedicated API error banner with Retry, opens VaultSourcePeek on [[vault:...]] pill, and renders Markdown tables", async () => {
    mocks.sendChatMessage.mockRejectedValueOnce(new Error("Ошибка сети ИИ-провайдера"));
    mocks.sendChatMessage.mockResolvedValueOnce({
      thread_id: "t-md", user_message_id: "u-2", assistant_message_id: "a-2",
      content: "| Норма | Сумма |\n| --- | --- |\n| ст. 395 ГК РФ | 100 000 ₽ |\n| [[vault:f1:c1|Договор, стр. 2]] | Риск |",
      tool_calls: [], linked_doc_id: null, rollback_version_id: null,
    });

    render(<ChatView />);
    const textarea = await screen.findByPlaceholderText(/Задайте правовой вопрос/i);
    fireEvent.change(textarea, { target: { value: "Покажи таблицу" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    expect(await screen.findByText(/Ошибка сети ИИ-провайдера/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Повторить запрос" }));

    const vaultBtn = await screen.findByRole("button", { name: "Договор, стр. 2" });
    fireEvent.click(vaultBtn);
    expect(useAppStore.getState().vaultPeek).toMatchObject({ fileId: "f1", chunkId: "c1" });
    expect(document.querySelectorAll("table").length).toBe(1);
    expect(screen.getByText("100 000 ₽")).toBeTruthy();
  });

  it("allows collapsing and re-expanding ReasoningTrace while AI is still streaming", () => {
    render(
      <ReasoningTrace
        isStreaming
        reasoningText="Анализирую положения ст. 395 ГК РФ и Пленума ВС РФ № 7"
        tools={[{ name: "get_article", args: {}, summary: "ст. 395 ГК РФ", ok: true }]}
      />,
    );

    const toggle = screen.getByRole("button", { name: /Рассуждаю/i });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/Анализирую положения ст\. 395/)).toBeTruthy();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText(/Анализирую положения ст\. 395/)).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/Анализирую положения ст\. 395/)).toBeTruthy();
  });

  it("lets user select text in an assistant answer and ask a follow-up question about it", async () => {
    mocks.sendChatMessage
      .mockResolvedValueOnce({
        thread_id: "t-q",
        user_message_id: "u-1",
        assistant_message_id: "a-1",
        content: "Проценты начисляются по ключевой ставке Банка России за каждый день просрочки.",
        tool_calls: [],
        linked_doc_id: null,
        rollback_version_id: null,
      })
      .mockResolvedValueOnce({
        thread_id: "t-q",
        user_message_id: "u-2",
        assistant_message_id: "a-2",
        content: "Формула расчёта процентов приведена ниже.",
        tool_calls: [],
        linked_doc_id: null,
        rollback_version_id: null,
      });

    render(<ChatView />);
    const textarea = await screen.findByPlaceholderText(/Задайте правовой вопрос/i);
    fireEvent.change(textarea, { target: { value: "Как считаются проценты?" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    const answerText = await screen.findByText(/ключевой ставке Банка России/);
    const rangeMock = {
      commonAncestorContainer: answerText,
      getBoundingClientRect: () => ({ top: 120, left: 200, width: 140, height: 18, right: 340, bottom: 138 }),
    };
    const removeAllRanges = vi.fn();
    const selSpy = vi.spyOn(window, "getSelection").mockReturnValue({
      isCollapsed: false,
      rangeCount: 1,
      toString: () => "ключевой ставке Банка России",
      getRangeAt: () => rangeMock,
      removeAllRanges,
    } as unknown as Selection);

    fireEvent.mouseUp(answerText);
    const askBtn = await screen.findByRole("button", { name: /Спросить по выделенному/i });
    fireEvent.click(askBtn);
    selSpy.mockRestore();

    expect(await screen.findByText(/ключевой ставке Банка России/, { selector: "[data-quote-preview]" })).toBeTruthy();

    const followInput = screen.getByPlaceholderText(/Задайте правовой вопрос/i);
    fireEvent.change(followInput, { target: { value: "Какая ставка действует сейчас?" } });
    fireEvent.keyDown(followInput, { key: "Enter", shiftKey: false });

    await waitFor(() => expect(mocks.sendChatMessage).toHaveBeenCalledTimes(2));
    const sentPrompt = mocks.sendChatMessage.mock.calls[1][0].prompt as string;
    expect(sentPrompt).toContain("ключевой ставке Банка России");
    expect(sentPrompt).toContain("Какая ставка действует сейчас?");
    expect(document.querySelector("[data-quote-preview]")).toBeNull();
  });

  it("stops an in-flight chat request and restores the draft prompt on cancel", async () => {
    let rejectPending!: (err: unknown) => void;
    mocks.sendChatMessage.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectPending = reject;
        }),
    );

    render(<ChatView />);
    const textarea = (await screen.findByPlaceholderText(/Задайте правовой вопрос/i)) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Подготовь правовой анализ договора" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    const stopBtn = await screen.findByRole("button", { name: "Остановить генерацию" });
    expect(stopBtn.textContent).toContain("Стоп");
    fireEvent.click(stopBtn);

    await waitFor(() => expect(mocks.cancelChatStream).toHaveBeenCalledTimes(1));
    const sentReqId = mocks.sendChatMessage.mock.calls[0][0].context.request_id as string;
    expect(mocks.cancelChatStream).toHaveBeenCalledWith(sentReqId);

    rejectPending({ kind: "Cancelled", message: "Генерация остановлена пользователем" });

    await waitFor(() => {
      const restored = screen.getByPlaceholderText(/Задайте правовой вопрос/i) as HTMLTextAreaElement;
      expect(restored.value).toBe("Подготовь правовой анализ договора");
    });
  });
});
