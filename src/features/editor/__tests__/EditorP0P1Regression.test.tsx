import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/react";
import type { DocumentRecord } from "@/types/legal";

const mocks = vi.hoisted(() => ({
  getDocument: vi.fn(),
  saveDocument: vi.fn(),
  listClients: vi.fn(),
  getSettings: vi.fn(),
  checkDocumentCitations: vi.fn(),
  listDocumentVersions: vi.fn(),
  restoreDocumentVersion: vi.fn(),
}));

vi.mock("@/lib/ipc", () => ({ ipc: mocks }));
vi.mock("@/features/editor/spellcheckEngine", () => ({
  getRussianSuggestions: () => ["договор"],
}));

import { SpellPopover } from "@/features/editor/SpellPopover";
import { useDocumentPersistence } from "@/features/editor/useDocumentPersistence";
import { VersionHistoryModal } from "@/features/editor/VersionHistoryModal";

function makeDoc(id: string, title: string): DocumentRecord {
  return {
    id,
    title,
    doc_type: "other",
    client_id: null,
    template_id: null,
    content_json: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: title }] }] }),
    plain_text: title,
    claim_amount_kopecks: null,
    state_duty_kopecks: null,
    court_type: null,
    created_at: "2026-12-27T10:00:00Z",
    updated_at: "2026-12-27T10:00:00Z",
  };
}

describe("Editor P0/P1 regressions (persistence race, SpellPopover, VersionHistoryModal)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listClients.mockResolvedValue([]);
    mocks.getSettings.mockResolvedValue({ lawyer: null });
    mocks.checkDocumentCitations.mockResolvedValue([]);
  });

  afterEach(() => cleanup());

  it("ignores stale in-flight save from Doc A after switching to Doc B (P0-1)", async () => {
    const docA = makeDoc("doc-a", "Документ A");
    const docB = makeDoc("doc-b", "Документ B");
    mocks.getDocument.mockImplementation((id: string) => Promise.resolve(id === "doc-a" ? docA : docB));

    let resolveSaveA!: (doc: DocumentRecord) => void;
    mocks.saveDocument
      .mockImplementationOnce(() => new Promise<DocumentRecord>((res) => { resolveSaveA = res; }))
      .mockResolvedValueOnce(docB);

    const fakeEditor = {
      getJSON: () => ({ type: "doc", content: [{ type: "paragraph" }] }),
      getText: () => "",
      commands: { setContent: vi.fn() },
    } as unknown as Editor;

    const { result, rerender } = renderHook(
      ({ activeDocId }) => useDocumentPersistence(activeDocId, fakeEditor, async () => {}),
      { initialProps: { activeDocId: "doc-a" as string | null } },
    );

    await waitFor(() => expect(result.current.title).toBe("Документ A"));
    act(() => { result.current.scheduleSave(); });

    // Switch to Doc B while Doc A cleanup save is still in-flight
    rerender({ activeDocId: "doc-b" });
    await waitFor(() => expect(result.current.title).toBe("Документ B"));
    expect(mocks.saveDocument).toHaveBeenCalledTimes(1);
    expect(mocks.saveDocument.mock.calls[0][0].id).toBe("doc-a");

    // Late resolution of Doc A save must NOT overwrite docIdRef back to doc-a
    await act(async () => { resolveSaveA(docA); });
    expect(result.current.docIdRef.current).toBe("doc-b");

    act(() => { result.current.scheduleSave(); });
    await act(async () => { await result.current.flushSave(); });
    expect(mocks.saveDocument).toHaveBeenCalledTimes(2);
    expect(mocks.saveDocument.mock.calls[1][0].id).toBe("doc-b");
  });

  it("SpellPopover prevents mousedown blur and triggers onReplace / onAddToDict (P1-2)", () => {
    const onReplace = vi.fn();
    const onAddToDict = vi.fn();
    const onClose = vi.fn();

    render(
      <SpellPopover
        hit={{ word: "догавор", from: 1, to: 8, x: 100, y: 120 }}
        onReplace={onReplace}
        onAddToDict={onAddToDict}
        onClose={onClose}
      />,
    );

    const sugBtn = screen.getByRole("button", { name: "договор" });
    const mdEvt = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    sugBtn.dispatchEvent(mdEvt);
    expect(mdEvt.defaultPrevented).toBe(true);
    fireEvent.click(sugBtn);
    expect(onReplace).toHaveBeenCalledWith("договор");

    const addBtn = screen.getByRole("button", { name: "Добавить в словарь" });
    fireEvent.click(addBtn);
    expect(onAddToDict).toHaveBeenCalledWith("догавор");
  });

  it("VersionHistoryModal lists versions and restores selected snapshot (P1-4)", async () => {
    const restoredDoc = makeDoc("doc-1", "Восстановленный договор");
    mocks.listDocumentVersions.mockResolvedValue([
      { id: "v-2", document_id: "doc-1", content_json: "{}", source: "agent", created_at: "2026-12-27T12:00:00Z" },
    ]);
    mocks.restoreDocumentVersion.mockResolvedValue(restoredDoc);
    const onRestored = vi.fn();
    const onClose = vi.fn();

    render(<VersionHistoryModal docId="doc-1" onRestored={onRestored} onClose={onClose} />);
    expect(await screen.findByText("Снимок до правки Агента")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Восстановить" }));
    await waitFor(() => expect(mocks.restoreDocumentVersion).toHaveBeenCalledWith("doc-1", "v-2"));
    expect(onRestored).toHaveBeenCalledWith(restoredDoc);
    expect(onClose).toHaveBeenCalled();
  });
});
