import { useCallback, useEffect, useRef, useState } from "react";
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
import { A4PageSurface } from "@/features/editor/A4PageSurface";
import { applyAgentEditToEditor } from "@/features/editor/applyAgentEdit";
import { applyAutoHeader, buildPenaltyTableNode, upsertHeaderDutyLines, type PartyRole } from "@/features/editor/AutoHeaderHelper";
import { DateTimeModal } from "@/features/editor/DateTimeModal";
import { DocAiPanel } from "@/features/editor/DocAiPanel";
import { exportEditorToDocx, importDocxIntoEditor } from "@/features/editor/editorDocxActions";
import { EditorStatusBar } from "@/features/editor/EditorStatusBar";
import { EditorToolbar } from "@/features/editor/EditorToolbar";
import { EditorTopBar, type SaveStatus } from "@/features/editor/EditorTopBar";
import { LegalCitationExtension } from "@/features/editor/extensions/LegalCitationExtension";
import { PageBreakExtension, ParagraphFormatExtension } from "@/features/editor/extensions/ParagraphFormatExtension";
import { refreshSpellcheck, RussianSpellcheckExtension, type SpellTypoHit } from "@/features/editor/extensions/RussianSpellcheckExtension";
import { FontSizeExtension, LineHeightExtension, TemplateVarExtension } from "@/features/editor/extensions/WordFormatExtensions";
import { FindReplaceBar } from "@/features/editor/FindReplaceBar";
import { DEFAULT_HEADER_FOOTER, HeaderFooterBar, type HeaderFooterConfig } from "@/features/editor/HeaderFooterBar";
import { DEFAULT_MARGINS, MarginsModal, type PageMargins } from "@/features/editor/MarginsModal";
import { ParagraphModal } from "@/features/editor/ParagraphModal";
import { printEditorDocument } from "@/features/editor/printDocument";
import type { SlashClauseBlock } from "@/features/editor/SlashClausesMenu";
import { addWordToPersonalDict, ensureRussianSpellchecker } from "@/features/editor/spellcheckEngine";
import { SpellPopover } from "@/features/editor/SpellPopover";
import { buildAutoVarMap, replaceTemplateVarsInDoc, TemplateVarsBar } from "@/features/editor/TemplateVarsBar";
import { parseContentJson, useDocumentPersistence } from "@/features/editor/useDocumentPersistence";
import { useEditorMetrics } from "@/features/editor/useEditorMetrics";
import { VersionHistoryModal } from "@/features/editor/VersionHistoryModal";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { MARGIN_PRESET_MAP, useEditorPrefsStore } from "@/store/useEditorPrefsStore";
import { useThemeStore } from "@/store/useThemeStore";
import { toast } from "@/store/useToastStore";
import type { PenaltyResult } from "@/types/legal";

const STATUS_LABELS: Record<SaveStatus, string> = { saved: "Сохранено", saving: "Сохранение...", dirty: "Есть изменения", error: "Ошибка сохранения" };

export function DocumentEditor() {
  const { activeDocId, setRoute, openLawPeek, setEditorInsertText, refreshRecents } = useAppStore();
  const editorPaperDark = useThemeStore((s) => s.editorPaperDark);
  const editorPrefs = useEditorPrefsStore.getState();
  const [role, setRole] = useState<PartyRole>("Истец");
  const [sheetFont, setSheetFont] = useState(() => editorPrefs.defaultDocFont);
  const [sheetZoom, setSheetZoom] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [margins, setMargins] = useState<PageMargins>(() => MARGIN_PRESET_MAP[editorPrefs.defaultMarginPreset] ?? DEFAULT_MARGINS);
  const [headerFooter, setHeaderFooter] = useState<HeaderFooterConfig>(DEFAULT_HEADER_FOOTER);
  const [hfZone, setHfZone] = useState<"header" | "footer" | null>(null);
  const [modal, setModal] = useState<"paragraph" | "margins" | "datetime" | "versions" | null>(null);
  const [spellEnabled, setSpellEnabled] = useState(() => editorPrefs.defaultSpellcheck);
  const [spellHit, setSpellHit] = useState<SpellTypoHit | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [docAiOpen, setDocAiOpen] = useState(false);
  const [docAiMounted, setDocAiMounted] = useState(false);
  const scrollWrapRef = useRef<HTMLDivElement>(null);
  const lastHeaderClientRef = useRef<string | null>(null);

  useEffect(() => {
    setDocAiMounted(false);
    setDocAiOpen(false);
    lastHeaderClientRef.current = null;
  }, [activeDocId]);

  const editor = useEditor({
    editorProps: { attributes: { spellcheck: "true", lang: "ru" } },
    extensions: [
      StarterKit, Underline, TextStyle, FontFamily, Color, Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Table.configure({ resizable: true }), TableRow, TableHeader, TableCell,
      FontSizeExtension, LineHeightExtension, PageBreakExtension, ParagraphFormatExtension, TemplateVarExtension,
      RussianSpellcheckExtension.configure({ enabled: true, onSelectTypo: (h) => setSpellHit(h) }),
      LegalCitationExtension.configure({ onOpenCitation: openLawPeek }),
    ],
    content: { type: "doc", content: [{ type: "paragraph" }] },
  });

  const persist = useDocumentPersistence(activeDocId, editor, refreshRecents);
  const metrics = useEditorMetrics(editor);
  const activeClient = persist.clients.find((c) => c.id === persist.clientId) ?? null;

  useEffect(() => {
    let active = true;
    void ensureRussianSpellchecker().then((sp) => { if (active && sp) refreshSpellcheck(editor, spellEnabled); });
    return () => { active = false; };
  }, [editor, spellEnabled]);

  useEffect(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setSheetZoom((z) => Math.max(0.5, Math.min(2, Math.round((z + delta) * 100) / 100)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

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

  const handlePagesChange = useCallback((cur: number, total: number) => {
    setCurrentPage(cur);
    setPageCount(total);
  }, []);

  const handlePrint = useCallback(() => {
    if (!editor) return;
    printEditorDocument({ html: editor.getHTML(), title: persist.title, sheetFont, margins, headerFooter });
  }, [editor, persist.title, sheetFont, margins, headerFooter]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
        e.preventDefault();
        handlePrint();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlePrint]);

  const handleReloadDoc = useCallback(() => {
    const id = persist.docIdRef.current;
    if (!id || !editor) return;
    void ipc.getDocument(id).then((doc) => { editor.commands.setContent(parseContentJson(doc.content_json), false); persist.runCitationCheck(editor.getText()); }).catch(() => {});
  }, [editor, persist.docIdRef, persist.runCitationCheck]);

  function applyVars(values: Record<string, string>, message: string) {
    if (!editor) return;
    editor.commands.setContent(replaceTemplateVarsInDoc(editor.getJSON(), values), true);
    persist.scheduleSave(); persist.runCitationCheck(editor.getText()); toast(message);
  }

  function handleClientChange(nextClientId: string) {
    persist.setClientId(nextClientId);
    if (persist.docIdRef.current) void ipc.assignDocumentClient(persist.docIdRef.current, nextClientId || null).catch(() => {});
    const picked = persist.clients.find((c) => c.id === nextClientId) ?? null;
    if (editor && picked && metrics.templateVars.some((v) => v.startsWith("client."))) {
      applyVars(buildAutoVarMap(picked, persist.lawyer), `Реквизиты «${picked.short_name || picked.name}» подставлены`);
    } else persist.scheduleSave();
  }

  function handleUpdateHeader() {
    if (!editor) return;
    if (!activeClient && !persist.lawyer?.full_name && !lastHeaderClientRef.current) {
      toast("Выберите доверителя или заполните реквизиты юриста в Настройках");
      return;
    }
    editor.commands.setContent(
      applyAutoHeader(editor.getJSON(), activeClient, persist.lawyer, role, lastHeaderClientRef.current),
      true,
    );
    lastHeaderClientRef.current = activeClient?.name ?? null;
    persist.scheduleSave();
    persist.runCitationCheck(editor.getText());
    toast(activeClient || persist.lawyer?.full_name ? "Шапка документа обновлена" : "Данные доверителя убраны из шапки");
  }

  function handleInsertDuty(claimKopecks: number, dutyKopecks: number) {
    if (!editor) return;
    const fmt = (k: number) => (k / 100).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const replaced = replaceTemplateVarsInDoc(upsertHeaderDutyLines(editor.getJSON(), claimKopecks, dutyKopecks), { "claim.amount": fmt(claimKopecks), state_duty: fmt(dutyKopecks) });
    editor.commands.setContent(replaced, true);
    persist.patchDocMeta({ claim_amount_kopecks: claimKopecks, state_duty_kopecks: dutyKopecks });
    persist.scheduleSave(); toast("Госпошлина добавлена в документ");
  }

  function handleInsertPenaltyTable(result: PenaltyResult) {
    if (!editor) return;
    editor.chain().focus().insertContent(buildPenaltyTableNode(result)).run();
    persist.scheduleSave(); toast("Таблица расчёта вставлена");
  }

  function handleInsertSlashBlock(block: SlashClauseBlock) {
    if (!editor) return;
    const { $from } = editor.state.selection;
    const chain = editor.chain().focus();
    if ($from.parent.type.name === "paragraph" && $from.parent.textContent.trim() === "/") chain.deleteRange({ from: $from.start(), to: $from.end() });
    chain.insertContent(block.nodes).run();
    metrics.setSlashOpen(false); persist.scheduleSave();
  }

  async function runDocxAction(fn: () => Promise<string | null>, fallbackErr: string, markDirty = false) {
    try { const msg = await fn(); if (msg) { if (markDirty) persist.scheduleSave(); toast(msg); } }
    catch (e) { toast(e instanceof Error ? e.message : fallbackErr, "danger"); }
  }

  return (
    <div className="print-flow flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <EditorTopBar title={persist.title} onTitleChange={(v) => { persist.setTitle(v); persist.scheduleSave(); }} clients={persist.clients} clientId={persist.clientId} onClientChange={handleClientChange} role={role} onRoleChange={setRole} onUpdateHeader={handleUpdateHeader} onOpenVersions={() => { void persist.flushSave().then(() => setModal("versions")); }} citations={persist.citations} onOpenCitation={openLawPeek} saveStatus={persist.saveStatus} onBack={() => { void persist.flushSave(); setRoute("documents"); }} />
      <EditorToolbar editor={editor} sheetFont={sheetFont} onChangeSheetFont={setSheetFont} slashOpen={metrics.slashOpen} onToggleSlash={() => { metrics.setSlashOpen((v) => !v); setCalcOpen(false); }} onInsertSlashBlock={handleInsertSlashBlock} calcOpen={calcOpen} onToggleCalc={() => { setCalcOpen((v) => !v); metrics.setSlashOpen(false); }} onInsertDuty={handleInsertDuty} onInsertPenaltyTable={handleInsertPenaltyTable} findOpen={metrics.findOpen} onToggleFind={() => metrics.setFindOpen((v) => !v)} onOpenParagraph={() => setModal("paragraph")} onOpenMargins={() => setModal("margins")} onOpenDateTime={() => setModal("datetime")} headerFooterOpen={hfZone !== null} onToggleHeaderFooter={() => setHfZone((z) => (z ? null : "header"))} docAiOpen={docAiOpen} onToggleDocAi={() => { setDocAiMounted(true); setDocAiOpen((v) => !v); }} onImportDocx={() => editor && void runDocxAction(() => importDocxIntoEditor(editor), "Ошибка импорта .docx", true)} onExportDocx={() => void persist.flushSave().then(() => runDocxAction(() => exportEditorToDocx(persist.docIdRef.current, persist.title), "Ошибка экспорта .docx"))} onPrint={handlePrint} />
      <TemplateVarsBar vars={metrics.templateVars} client={activeClient} lawyer={persist.lawyer} onApply={(vals) => applyVars(vals, "Поля шаблона заполнены")} />
      {hfZone && <HeaderFooterBar config={headerFooter} focusZone={hfZone} onChange={setHeaderFooter} onClose={() => setHfZone(null)} />}
      {metrics.findOpen && editor && <FindReplaceBar editor={editor} onClose={() => metrics.setFindOpen(false)} />}

      <div className="print-flow flex min-h-0 flex-1 overflow-hidden">
        <div ref={scrollWrapRef} className="print-flow min-h-0 flex-1 overflow-auto bg-[var(--bg-canvas)] px-6 py-8">
          <A4PageSurface editor={editor} margins={margins} headerFooter={headerFooter} headerFooterOpen={hfZone !== null} onOpenHeaderFooter={(zone) => setHfZone(zone)} paperDark={editorPaperDark} ctrlHeld={metrics.ctrlHeld} sheetFont={sheetFont} sheetZoom={sheetZoom} onPagesChange={handlePagesChange}>
            <EditorContent editor={editor} />
          </A4PageSurface>
        </div>
        {docAiMounted && editor && (
          <div className={docAiOpen ? "flex h-full shrink-0" : "hidden"}>
            <DocAiPanel key={activeDocId ?? "new"} docId={persist.docIdRef.current} docTitle={persist.title} clientId={persist.clientId || null} getDocumentText={() => editor.getText()} selectedText={metrics.selectedText} onApplyAgentEdit={(edit) => { const snap = applyAgentEditToEditor(editor, edit); persist.scheduleSave(); persist.runCitationCheck(editor.getText()); return snap; }} onRestoreSnapshot={(snap) => { editor.commands.setContent(snap, true); persist.scheduleSave(); }} onReloadDoc={handleReloadDoc} onInsertText={(text) => { editor.chain().focus().insertContent(`\n${text}`).run(); persist.scheduleSave(); }} onReplaceSelection={(text) => { editor.chain().focus().insertContent(text).run(); persist.scheduleSave(); }} onOpenCitation={openLawPeek} onClose={() => setDocAiOpen(false)} />
          </div>
        )}
      </div>

      <EditorStatusBar currentPage={currentPage} pageCount={pageCount} wordCount={metrics.wordCount} charCount={metrics.charCount} saveStatus={STATUS_LABELS[persist.saveStatus]} spellcheckEnabled={spellEnabled} onToggleSpellcheck={() => { const next = !spellEnabled; setSpellEnabled(next); refreshSpellcheck(editor, next); }} sheetZoom={sheetZoom} onChangeZoom={setSheetZoom} />
      {modal === "paragraph" && editor && <ParagraphModal editor={editor} onClose={() => setModal(null)} />}
      {modal === "margins" && <MarginsModal value={margins} onApply={(m) => { setMargins(m); toast("Поля страницы обновлены"); }} onClose={() => setModal(null)} />}
      {modal === "datetime" && editor && <DateTimeModal onInsert={(s) => { editor.chain().focus().insertContent(s).run(); persist.scheduleSave(); }} onClose={() => setModal(null)} />}
      {modal === "versions" && editor && (
        <VersionHistoryModal
          docId={persist.docIdRef.current}
          onRestored={(doc) => {
            persist.patchDocMeta(doc);
            persist.setTitle(doc.title);
            editor.commands.setContent(parseContentJson(doc.content_json), false);
            persist.runCitationCheck(editor.getText());
            void refreshRecents();
          }}
          onClose={() => setModal(null)}
        />
      )}
      {spellHit && editor && <SpellPopover hit={spellHit} onReplace={(rep) => { editor.chain().focus().insertContentAt({ from: spellHit.from, to: spellHit.to }, rep).run(); setSpellHit(null); persist.scheduleSave(); }} onAddToDict={(w) => { addWordToPersonalDict(w); refreshSpellcheck(editor, spellEnabled); setSpellHit(null); toast(`Слово «${w}» добавлено в словарь`); }} onClose={() => setSpellHit(null)} />}
    </div>
  );
}
