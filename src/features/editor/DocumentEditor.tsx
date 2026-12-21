import { useEffect, useState } from "react";
import Table from "@tiptap/extension-table";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import TableRow from "@tiptap/extension-table-row";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { applyAutoHeader, buildPenaltyTableNode, upsertHeaderDutyLines, type PartyRole } from "@/features/editor/AutoHeaderHelper";
import { exportEditorToDocx, importDocxIntoEditor } from "@/features/editor/editorDocxActions";
import { EditorToolbar, type SheetFont } from "@/features/editor/EditorToolbar";
import { EditorTopBar } from "@/features/editor/EditorTopBar";
import { LegalCitationExtension } from "@/features/editor/extensions/LegalCitationExtension";
import type { SlashClauseBlock } from "@/features/editor/SlashClausesMenu";
import { useDocumentPersistence } from "@/features/editor/useDocumentPersistence";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import type { PenaltyResult } from "@/types/legal";

const FONT_FAMILIES: Record<SheetFont, string> = {
  times: '"Times New Roman", "PT Serif", Georgia, serif',
  serif: '"PT Serif", "Source Serif 4 Variable", Georgia, serif',
  sans: '"Golos Text", "Inter", system-ui, sans-serif',
};

export function DocumentEditor() {
  const { activeDocId, setRoute, openLawPeek, setEditorInsertText, refreshRecents } = useAppStore();
  const [role, setRole] = useState<PartyRole>("Истец");
  const [sheetFont, setSheetFont] = useState<SheetFont>("times");
  const [slashOpen, setSlashOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const editor = useEditor({
    extensions: [
      StarterKit, Underline, TextAlign.configure({ types: ["heading", "paragraph"] }),
      Table.configure({ resizable: true }), TableRow, TableHeader, TableCell,
      LegalCitationExtension.configure({ onOpenCitation: openLawPeek }),
    ],
    content: { type: "doc", content: [{ type: "paragraph" }] },
  });
  const persist = useDocumentPersistence(activeDocId, editor, refreshRecents);

  useEffect(() => {
    if (!editor) return;
    const onUpdate = () => {
      persist.scheduleSave();
      persist.scheduleCitationCheck(editor.getText());
      const { $from } = editor.state.selection;
      setSlashOpen($from.parent.type.name === "paragraph" && $from.parent.textContent === "/");
    };
    const onBlur = () => { void persist.flushSave(); };
    editor.on("update", onUpdate); editor.on("blur", onBlur);
    return () => { editor.off("update", onUpdate); editor.off("blur", onBlur); };
  }, [editor, persist.scheduleSave, persist.scheduleCitationCheck, persist.flushSave]);

  useEffect(() => {
    if (!editor) return;
    setEditorInsertText((text: string) => { editor.chain().focus().insertContent(text).run(); persist.scheduleSave(); });
    return () => setEditorInsertText(null);
  }, [editor, setEditorInsertText, persist.scheduleSave]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => setCtrlHeld(e.ctrlKey || e.metaKey);
    const onBlur = () => setCtrlHeld(false);
    window.addEventListener("keydown", onKey); window.addEventListener("keyup", onKey); window.addEventListener("blur", onBlur);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); window.removeEventListener("blur", onBlur); };
  }, []);

  function handleClientChange(nextClientId: string) {
    persist.setClientId(nextClientId);
    if (persist.docIdRef.current) void ipc.assignDocumentClient(persist.docIdRef.current, nextClientId || null).catch(() => {});
    persist.scheduleSave();
  }

  function handleUpdateHeader() {
    if (!editor) return;
    const client = persist.clients.find((c) => c.id === persist.clientId) ?? null;
    editor.commands.setContent(applyAutoHeader(editor.getJSON(), client, persist.lawyer, role), true);
    persist.scheduleSave();
    persist.runCitationCheck(editor.getText());
  }

  function handleInsertDuty(claimKopecks: number, dutyKopecks: number) {
    if (!editor) return;
    editor.commands.setContent(upsertHeaderDutyLines(editor.getJSON(), claimKopecks, dutyKopecks), true);
    persist.patchDocMeta({ claim_amount_kopecks: claimKopecks, state_duty_kopecks: dutyKopecks });
    persist.scheduleSave();
  }

  function handleInsertPenaltyTable(result: PenaltyResult) {
    if (!editor) return;
    editor.chain().focus().insertContent(buildPenaltyTableNode(result)).run();
    persist.scheduleSave();
  }

  function handleInsertSlashBlock(block: SlashClauseBlock) {
    if (!editor) return;
    const { $from } = editor.state.selection;
    const chain = editor.chain().focus();
    if ($from.parent.type.name === "paragraph" && $from.parent.textContent === "/") chain.deleteRange({ from: $from.start(), to: $from.end() });
    chain.insertContent(block.nodes).run();
    setSlashOpen(false);
    persist.scheduleSave();
  }

  async function runDocxAction(fn: () => Promise<string | null>, fallbackErr: string, markDirty = false) {
    try {
      const msg = await fn();
      if (msg) { if (markDirty) persist.scheduleSave(); setNotice(msg); }
    } catch (e) { setNotice(e instanceof Error ? e.message : fallbackErr); }
  }

  return (
    <div className="print-flow flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <EditorTopBar
        title={persist.title} onTitleChange={(v) => { persist.setTitle(v); persist.scheduleSave(); }}
        clients={persist.clients} clientId={persist.clientId} onClientChange={handleClientChange}
        role={role} onRoleChange={setRole} onUpdateHeader={handleUpdateHeader}
        citations={persist.citations} onOpenCitation={openLawPeek}
        saveStatus={persist.saveStatus} onBack={() => { void persist.flushSave(); setRoute("documents"); }}
      />
      <EditorToolbar
        editor={editor} sheetFont={sheetFont} onChangeSheetFont={setSheetFont}
        slashOpen={slashOpen} onToggleSlash={() => { setSlashOpen((v) => !v); setCalcOpen(false); }}
        onInsertSlashBlock={handleInsertSlashBlock} calcOpen={calcOpen}
        onToggleCalc={() => { setCalcOpen((v) => !v); setSlashOpen(false); }}
        onInsertDuty={handleInsertDuty} onInsertPenaltyTable={handleInsertPenaltyTable}
        onImportDocx={() => editor && void runDocxAction(() => importDocxIntoEditor(editor), "Ошибка импорта .docx", true)}
        onExportDocx={() => void persist.flushSave().then(() => runDocxAction(() => exportEditorToDocx(persist.docIdRef.current, persist.title), "Ошибка экспорта .docx"))}
        onPrint={() => window.print()}
      />
      {notice && (
        <div className="no-print flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-1.5 text-[12px] text-[var(--text-secondary)]">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]">Скрыть</button>
        </div>
      )}
      <div className="print-flow min-h-0 flex-1 overflow-y-auto px-6 py-8">
        <div className={`tiptap-a4 mx-auto w-full max-w-[794px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-[72px] py-[64px] ${ctrlHeld ? "ctrl-held" : ""}`} style={{ fontFamily: FONT_FAMILIES[sheetFont] }}>
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
