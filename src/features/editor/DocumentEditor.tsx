import { useEffect, useState } from "react";
import Color from "@tiptap/extension-color";
import FontFamily from "@tiptap/extension-font-family";
import Highlight from "@tiptap/extension-highlight";
import Table from "@tiptap/extension-table";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import TableRow from "@tiptap/extension-table-row";
import TextAlign from "@tiptap/extension-text-align";
import TextStyle from "@tiptap/extension-text-style";
import Underline from "@tiptap/extension-underline";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { applyAutoHeader, buildPenaltyTableNode, upsertHeaderDutyLines, type PartyRole } from "@/features/editor/AutoHeaderHelper";
import { DocAiPanel } from "@/features/editor/DocAiPanel";
import { exportEditorToDocx, importDocxIntoEditor } from "@/features/editor/editorDocxActions";
import { EditorStatusBar } from "@/features/editor/EditorStatusBar";
import { EditorToolbar } from "@/features/editor/EditorToolbar";
import { EditorTopBar, type SaveStatus } from "@/features/editor/EditorTopBar";
import { LegalCitationExtension } from "@/features/editor/extensions/LegalCitationExtension";
import { FontSizeExtension, LineHeightExtension, TemplateVarExtension } from "@/features/editor/extensions/WordFormatExtensions";
import { FindReplaceBar } from "@/features/editor/FindReplaceBar";
import type { SlashClauseBlock } from "@/features/editor/SlashClausesMenu";
import { buildAutoVarMap, replaceTemplateVarsInDoc, TemplateVarsBar } from "@/features/editor/TemplateVarsBar";
import { useDocumentPersistence } from "@/features/editor/useDocumentPersistence";
import { useEditorMetrics } from "@/features/editor/useEditorMetrics";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { useThemeStore } from "@/store/useThemeStore";
import { toast } from "@/store/useToastStore";
import type { PenaltyResult } from "@/types/legal";

const STATUS_LABELS: Record<SaveStatus, string> = {
  saved: "Сохранено", saving: "Сохранение...", dirty: "Есть изменения", error: "Ошибка сохранения",
};

export function DocumentEditor() {
  const { activeDocId, setRoute, openLawPeek, setEditorInsertText, refreshRecents } = useAppStore();
  const editorPaperDark = useThemeStore((s) => s.editorPaperDark);
  const [role, setRole] = useState<PartyRole>("Истец");
  const [sheetFont, setSheetFont] = useState("Times New Roman");
  const [sheetZoom, setSheetZoom] = useState(1);
  const [calcOpen, setCalcOpen] = useState(false);
  const [docAiOpen, setDocAiOpen] = useState(false);

  const editor = useEditor({
    extensions: [
      StarterKit, Underline, TextStyle, FontFamily, Color, Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Table.configure({ resizable: true }), TableRow, TableHeader, TableCell,
      FontSizeExtension, LineHeightExtension, TemplateVarExtension,
      LegalCitationExtension.configure({ onOpenCitation: openLawPeek }),
    ],
    content: { type: "doc", content: [{ type: "paragraph" }] },
  });

  const persist = useDocumentPersistence(activeDocId, editor, refreshRecents);
  const metrics = useEditorMetrics(editor);
  const activeClient = persist.clients.find((c) => c.id === persist.clientId) ?? null;

  useEffect(() => {
    if (!editor) return;
    const onUpdate = () => { persist.scheduleSave(); persist.scheduleCitationCheck(editor.getText()); };
    const onBlur = () => { void persist.flushSave(); };
    editor.on("update", onUpdate); editor.on("blur", onBlur);
    return () => { editor.off("update", onUpdate); editor.off("blur", onBlur); };
  }, [editor, persist.scheduleSave, persist.scheduleCitationCheck, persist.flushSave]);

  useEffect(() => {
    if (!editor) return;
    setEditorInsertText((text: string) => { editor.chain().focus().insertContent(text).run(); persist.scheduleSave(); });
    return () => setEditorInsertText(null);
  }, [editor, setEditorInsertText, persist.scheduleSave]);

  function applyVars(values: Record<string, string>, message: string) {
    if (!editor) return;
    editor.commands.setContent(replaceTemplateVarsInDoc(editor.getJSON(), values), true);
    persist.scheduleSave();
    persist.runCitationCheck(editor.getText());
    toast(message);
  }

  function handleClientChange(nextClientId: string) {
    persist.setClientId(nextClientId);
    if (persist.docIdRef.current) void ipc.assignDocumentClient(persist.docIdRef.current, nextClientId || null).catch(() => {});
    const picked = persist.clients.find((c) => c.id === nextClientId) ?? null;
    if (editor && picked && metrics.templateVars.some((v) => v.startsWith("client."))) {
      applyVars(buildAutoVarMap(picked, persist.lawyer), `Реквизиты «${picked.short_name || picked.name}» подставлены`);
    } else {
      persist.scheduleSave();
    }
  }

  function handleUpdateHeader() {
    if (!editor) return;
    editor.commands.setContent(applyAutoHeader(editor.getJSON(), activeClient, persist.lawyer, role), true);
    persist.scheduleSave();
    persist.runCitationCheck(editor.getText());
    toast("Шапка документа обновлена");
  }

  function handleInsertDuty(claimKopecks: number, dutyKopecks: number) {
    if (!editor) return;
    const fmt = (k: number) => (k / 100).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const withDuty = upsertHeaderDutyLines(editor.getJSON(), claimKopecks, dutyKopecks);
    const replaced = replaceTemplateVarsInDoc(withDuty, { "claim.amount": fmt(claimKopecks), state_duty: fmt(dutyKopecks) });
    editor.commands.setContent(replaced, true);
    persist.patchDocMeta({ claim_amount_kopecks: claimKopecks, state_duty_kopecks: dutyKopecks });
    persist.scheduleSave();
    toast("Госпошлина добавлена в документ");
  }

  function handleInsertPenaltyTable(result: PenaltyResult) {
    if (!editor) return;
    editor.chain().focus().insertContent(buildPenaltyTableNode(result)).run();
    persist.scheduleSave();
    toast("Таблица расчёта вставлена");
  }

  function handleInsertSlashBlock(block: SlashClauseBlock) {
    if (!editor) return;
    const { $from } = editor.state.selection;
    const chain = editor.chain().focus();
    if ($from.parent.type.name === "paragraph" && $from.parent.textContent === "/") chain.deleteRange({ from: $from.start(), to: $from.end() });
    chain.insertContent(block.nodes).run();
    metrics.setSlashOpen(false);
    persist.scheduleSave();
  }

  async function runDocxAction(fn: () => Promise<string | null>, fallbackErr: string, markDirty = false) {
    try {
      const msg = await fn();
      if (msg) { if (markDirty) persist.scheduleSave(); toast(msg); }
    } catch (e) { toast(e instanceof Error ? e.message : fallbackErr, "danger"); }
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
        slashOpen={metrics.slashOpen} onToggleSlash={() => { metrics.setSlashOpen((v) => !v); setCalcOpen(false); }}
        onInsertSlashBlock={handleInsertSlashBlock} calcOpen={calcOpen}
        onToggleCalc={() => { setCalcOpen((v) => !v); metrics.setSlashOpen(false); }}
        onInsertDuty={handleInsertDuty} onInsertPenaltyTable={handleInsertPenaltyTable}
        findOpen={metrics.findOpen} onToggleFind={() => metrics.setFindOpen((v) => !v)}
        docAiOpen={docAiOpen} onToggleDocAi={() => setDocAiOpen((v) => !v)}
        onImportDocx={() => editor && void runDocxAction(() => importDocxIntoEditor(editor), "Ошибка импорта .docx", true)}
        onExportDocx={() => void persist.flushSave().then(() => runDocxAction(() => exportEditorToDocx(persist.docIdRef.current, persist.title), "Ошибка экспорта .docx"))}
        onPrint={() => window.print()}
      />
      <TemplateVarsBar vars={metrics.templateVars} client={activeClient} lawyer={persist.lawyer} onApply={(vals) => applyVars(vals, "Поля шаблона заполнены")} />
      {metrics.findOpen && editor && <FindReplaceBar editor={editor} onClose={() => metrics.setFindOpen(false)} />}
      <div className="print-flow flex min-h-0 flex-1 overflow-hidden">
        <div className="print-flow min-h-0 flex-1 overflow-auto bg-[var(--bg-canvas)] px-6 py-8">
          <div
            data-testid="a4-sheet"
            className={`tiptap-a4 mx-auto w-full max-w-[794px] border px-[72px] py-[64px] transition-colors duration-[var(--duration-normal)] ${editorPaperDark ? "paper-dark" : "paper-white"} ${metrics.ctrlHeld ? "ctrl-held" : ""}`}
            style={{ fontFamily: `"${sheetFont}", "PT Serif", Georgia, serif`, zoom: sheetZoom }}
          >
            <EditorContent editor={editor} />
          </div>
        </div>
        {docAiOpen && editor && (
          <DocAiPanel
            docId={persist.docIdRef.current} docTitle={persist.title} clientId={persist.clientId || null}
            getDocumentText={() => editor.getText()} selectedText={metrics.selectedText}
            onInsertText={(text) => { editor.chain().focus().insertContent(`\n${text}`).run(); persist.scheduleSave(); }}
            onReplaceSelection={(text) => { editor.chain().focus().insertContent(text).run(); persist.scheduleSave(); }}
            onOpenCitation={openLawPeek} onClose={() => setDocAiOpen(false)}
          />
        )}
      </div>
      <EditorStatusBar wordCount={metrics.wordCount} charCount={metrics.charCount} saveStatus={STATUS_LABELS[persist.saveStatus]} sheetZoom={sheetZoom} onChangeZoom={setSheetZoom} />
    </div>
  );
}
