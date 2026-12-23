import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StreamEventPayload } from "@/types/legal";

let streamHandler: ((ev: StreamEventPayload) => void) | null = null;

const mocks = vi.hoisted(() => ({
  sendChatMessage: vi.fn(),
  cancelChatStream: vi.fn(),
  restoreDocumentVersion: vi.fn(),
  onChatStream: vi.fn(),
}));

vi.mock("@/lib/ipc", () => ({
  ipc: {
    sendChatMessage: mocks.sendChatMessage,
    cancelChatStream: mocks.cancelChatStream,
    restoreDocumentVersion: mocks.restoreDocumentVersion,
    onChatStream: mocks.onChatStream,
  },
}));

import { DocAiPanel } from "@/features/editor/DocAiPanel";

describe("DocAiPanel (Streaming, Stop & External Undo)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    streamHandler = null;
    mocks.cancelChatStream.mockResolvedValue(true);
    mocks.restoreDocumentVersion.mockResolvedValue({ id: "doc-1" });
    mocks.onChatStream.mockImplementation((cb: (ev: StreamEventPayload) => void) => {
      streamHandler = cb;
      return Promise.resolve(() => { streamHandler = null; });
    });
  });

  afterEach(() => cleanup());

  it("streams only events matching request_id, supports Stop, and wires Undo for external rollback_version_id", async () => {
    let resolveTurn!: (v: unknown) => void;
    mocks.sendChatMessage.mockImplementation(() => new Promise((r) => { resolveTurn = r; }));

    const onReloadDoc = vi.fn();
    render(
      <DocAiPanel
        docId="doc-1"
        docTitle="Договор поставки"
        clientId="c-1"
        getDocumentText={() => "Текст договора"}
        selectedText=""
        onApplyAgentEdit={() => null}
        onRestoreSnapshot={() => {}}
        onReloadDoc={onReloadDoc}
        onInsertText={() => {}}
        onReplaceSelection={() => {}}
        onOpenCitation={() => {}}
        onClose={() => {}}
      />,
    );

    const input = screen.getByPlaceholderText(/Попросите Агента/i);
    fireEvent.change(input, { target: { value: "Добавь пункт про неустойку" } });
    fireEvent.click(screen.getByRole("button", { name: "Отправить Агенту" }));

    await waitFor(() => expect(mocks.sendChatMessage).toHaveBeenCalledTimes(1));
    const reqId = mocks.sendChatMessage.mock.calls[0][0].context.request_id as string;
    expect(typeof reqId).toBe("string");

    act(() => {
      streamHandler?.({ kind: "delta", thread_id: "t-other", request_id: "unrelated-req", delta: "ЧУЖОЙ ТЕКСТ" });
      streamHandler?.({ kind: "delta", thread_id: "t-1", request_id: reqId, delta: "Обновляю договор..." });
    });
    expect(screen.getByText(/Обновляю договор\.\.\./)).toBeTruthy();
    expect(screen.queryByText(/ЧУЖОЙ ТЕКСТ/)).toBeNull();

    const stopBtn = screen.getByRole("button", { name: "Остановить генерацию" });
    fireEvent.click(stopBtn);
    await waitFor(() => expect(mocks.cancelChatStream).toHaveBeenCalledWith(reqId));

    act(() => {
      resolveTurn({
        thread_id: "t-1",
        user_message_id: "u-1",
        assistant_message_id: "a-1",
        content: "Пункт о неустойке добавлен.",
        tool_calls: [{ name: "update_document", args: { doc_id: "doc-1" }, summary: "Обновлено", ok: true }],
        linked_doc_id: "doc-1",
        rollback_version_id: "ver-42",
        doc_edit: null,
      });
    });

    await waitFor(() => expect(onReloadDoc).toHaveBeenCalledTimes(1));
    const undoBtn = await screen.findByRole("button", { name: "Отменить" });
    fireEvent.click(undoBtn);
    await waitFor(() => expect(mocks.restoreDocumentVersion).toHaveBeenCalledWith("doc-1", "ver-42"));
    expect(onReloadDoc).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("Правка отменена")).toBeTruthy();
  });

  it("preserves existing local doc_edit apply and snapshot Undo flow", async () => {
    const snap = { type: "doc", content: [{ type: "paragraph" }] };
    const onApply = vi.fn(() => snap);
    const onRestore = vi.fn();
    mocks.sendChatMessage.mockResolvedValue({
      thread_id: "t-loc",
      user_message_id: "u-1",
      assistant_message_id: "a-1",
      content: "Добавил форс-мажор.",
      tool_calls: [],
      linked_doc_id: null,
      rollback_version_id: null,
      doc_edit: { mode: "append", target: null, content: "ФОРС-МАЖОР", summary: "Раздел «Форс-мажор» добавлен" },
    });

    render(
      <DocAiPanel
        docId="doc-1"
        docTitle="Договор"
        clientId={null}
        getDocumentText={() => "Текст"}
        selectedText=""
        onApplyAgentEdit={onApply}
        onRestoreSnapshot={onRestore}
        onReloadDoc={() => {}}
        onInsertText={() => {}}
        onReplaceSelection={() => {}}
        onOpenCitation={() => {}}
        onClose={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Добавить форс-мажор" }));
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole("button", { name: "Отменить" }));
    expect(onRestore).toHaveBeenCalledWith(snap);
  });
});
