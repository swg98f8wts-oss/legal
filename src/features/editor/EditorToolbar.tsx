import type { Editor } from "@tiptap/react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowSeparateVertical, Bold, Calculator, Calendar,
  Copy, Cut, Download, Erase, Frame, Italic, List, NumberedListLeft, PageFlip,
  PasteClipboard, Printer, Redo, Search, Slash, Sparks, Strikethrough, Table,
  Underline, Undo, Upload,
} from "iconoir-react";
import { CalculatorPopover } from "@/features/editor/CalculatorPopover";
import { EditorColorMenu } from "@/features/editor/EditorColorMenu";
import { applyParagraphStyle, currentStyleValue, FONT_SIZES, getActiveFontSize, RibbonBtn, RibbonSep } from "@/features/editor/EditorRibbonGroups";
import { EditorWordMenus } from "@/features/editor/EditorWordMenus";
import { insertPageBreak } from "@/features/editor/extensions/ParagraphFormatExtension";
import { applyFontSize } from "@/features/editor/extensions/WordFormatExtensions";
import { FontPicker } from "@/features/editor/FontPicker";
import { SlashClausesMenu, type SlashClauseBlock } from "@/features/editor/SlashClausesMenu";
import { toast } from "@/store/useToastStore";
import type { PenaltyResult } from "@/types/legal";

export type SheetFont = string;

interface EditorToolbarProps {
  editor: Editor | null;
  sheetFont: string;
  onChangeSheetFont: (font: string) => void;
  slashOpen: boolean;
  onToggleSlash: () => void;
  onInsertSlashBlock: (block: SlashClauseBlock) => void;
  calcOpen: boolean;
  onToggleCalc: () => void;
  onInsertDuty: (claimKopecks: number, dutyKopecks: number) => void;
  onInsertPenaltyTable: (result: PenaltyResult) => void;
  findOpen: boolean;
  onToggleFind: () => void;
  onOpenParagraph: () => void;
  onOpenMargins: () => void;
  onOpenDateTime: () => void;
  headerFooterOpen: boolean;
  onToggleHeaderFooter: () => void;
  docAiOpen: boolean;
  onToggleDocAi: () => void;
  onImportDocx: () => void;
  onExportDocx: () => void;
  onPrint: () => void;
}

export function EditorToolbar(props: EditorToolbarProps) {
  const {
    editor, sheetFont, onChangeSheetFont, slashOpen, onToggleSlash, onInsertSlashBlock,
    calcOpen, onToggleCalc, onInsertDuty, onInsertPenaltyTable, findOpen, onToggleFind,
    onOpenParagraph, onOpenMargins, onOpenDateTime, headerFooterOpen, onToggleHeaderFooter,
    docAiOpen, onToggleDocAi, onImportDocx, onExportDocx, onPrint,
  } = props;
  if (!editor) return null;

  const fontSize = getActiveFontSize(editor);
  const activeFont = (editor.getAttributes("textStyle").fontFamily as string | undefined) || sheetFont;

  function stepSize(dir: 1 | -1) {
    if (!editor) return;
    const idx = FONT_SIZES.findIndex((s) => s >= fontSize);
    const nextIdx = Math.min(FONT_SIZES.length - 1, Math.max(0, (idx === -1 ? 4 : idx) + dir));
    applyFontSize(editor, `${FONT_SIZES[nextIdx]}pt`);
  }

  async function handleClipboard(action: "copy" | "cut" | "paste") {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const selected = editor.state.doc.textBetween(from, to, "\n");
    try {
      if (action === "copy" && selected) { await navigator.clipboard.writeText(selected); toast("Фрагмент скопирован"); }
      else if (action === "cut" && selected) { await navigator.clipboard.writeText(selected); editor.chain().focus().deleteSelection().run(); }
      else if (action === "paste") { const text = await navigator.clipboard.readText(); if (text) editor.chain().focus().insertContent(text).run(); }
    } catch { toast("Буфер обмена недоступен — используйте Ctrl+C / Ctrl+V", "danger"); }
  }

  return (
    <div className="no-print relative flex flex-col gap-1 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5">
      <div className="relative flex flex-wrap items-center gap-0.5">
        <RibbonBtn title="Отменить (Ctrl+Z)" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}><Undo width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="Повторить (Ctrl+Y)" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}><Redo width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="Вырезать (Ctrl+X)" onClick={() => void handleClipboard("cut")}><Cut width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="Копировать (Ctrl+C)" onClick={() => void handleClipboard("copy")}><Copy width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="Вставить (Ctrl+V)" onClick={() => void handleClipboard("paste")}><PasteClipboard width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="Очистить форматирование" onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}><Erase width={14} height={14} strokeWidth={1.5} /></RibbonBtn>

        <RibbonSep />
        <FontPicker value={activeFont} onSelect={(f) => { if (editor.state.selection.empty) onChangeSheetFont(f); editor.chain().focus().setFontFamily(f).run(); }} />
        <select aria-label="Размер шрифта" value={fontSize} onChange={(e) => applyFontSize(editor, `${e.target.value}pt`)} className="tabular-nums h-7 w-[52px] cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1 text-[12px] text-[var(--text-primary)]">
          {FONT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <RibbonBtn title="Увеличить шрифт" onClick={() => stepSize(1)}><span className="text-[12px]">A↑</span></RibbonBtn>
        <RibbonBtn title="Уменьшить шрифт" onClick={() => stepSize(-1)}><span className="text-[11px]">A↓</span></RibbonBtn>

        <RibbonSep />
        <RibbonBtn title="Жирный (Ctrl+B)" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}><Bold width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="Курсив (Ctrl+I)" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="Подчёркнутый (Ctrl+U)" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}><Underline width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="Зачёркнутый" active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <EditorColorMenu editor={editor} />

        <RibbonSep />
        <RibbonBtn title="По левому краю" active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()}><AlignLeft width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="По центру" active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()}><AlignCenter width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="По правому краю" active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()}><AlignRight width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="По ширине (стандарт судов РФ)" active={editor.isActive({ textAlign: "justify" })} onClick={() => editor.chain().focus().setTextAlign("justify").run()}><AlignJustify width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="Маркированный список" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}><List width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <RibbonBtn title="Нумерованный список" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}><NumberedListLeft width={14} height={14} strokeWidth={1.5} /></RibbonBtn>
        <EditorWordMenus editor={editor} onOpenParagraphModal={onOpenParagraph} />
      </div>

      <div className="relative flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-1">
        <div className="relative flex flex-wrap items-center gap-1">
          <select aria-label="Стиль абзаца" value={currentStyleValue(editor)} onChange={(e) => applyParagraphStyle(editor, e.target.value)} className="h-7 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)]">
            <option value="p">Обычный текст</option>
            <option value="h1">Заголовок 1</option>
            <option value="h2">Заголовок 2</option>
            <option value="h3">Заголовок 3</option>
            <option value="quote">Цитата</option>
          </select>
          <RibbonBtn title="Поля страницы (мм / ГОСТ)" onClick={onOpenMargins}><Frame width={14} height={14} strokeWidth={1.5} /><span>Поля</span></RibbonBtn>
          <RibbonBtn title="Колонтитулы и нумерация страниц" active={headerFooterOpen} onClick={onToggleHeaderFooter}><PageFlip width={14} height={14} strokeWidth={1.5} /><span>Колонтитулы</span></RibbonBtn>
          <RibbonBtn title="Вставить разрыв страницы (Ctrl+Enter)" onClick={() => insertPageBreak(editor)}><ArrowSeparateVertical width={14} height={14} strokeWidth={1.5} /><span>Разрыв стр.</span></RibbonBtn>
          <RibbonBtn title="Вставить дату и время" onClick={onOpenDateTime}><Calendar width={14} height={14} strokeWidth={1.5} /><span>Дата и время</span></RibbonBtn>
          <RibbonBtn title="Вставить таблицу 3×3" onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table width={14} height={14} strokeWidth={1.5} /><span>Таблица</span></RibbonBtn>
          {editor.isActive("table") && (
            <>
              <RibbonBtn title="Добавить строку" onClick={() => editor.chain().focus().addRowAfter().run()}>+Стр</RibbonBtn>
              <RibbonBtn title="Удалить строку" onClick={() => editor.chain().focus().deleteRow().run()}>−Стр</RibbonBtn>
              <RibbonBtn title="Добавить столбец" onClick={() => editor.chain().focus().addColumnAfter().run()}>+Стлб</RibbonBtn>
              <RibbonBtn title="Удалить столбец" onClick={() => editor.chain().focus().deleteColumn().run()}>−Стлб</RibbonBtn>
              <RibbonBtn title="Удалить таблицу" onClick={() => editor.chain().focus().deleteTable().run()}>×Табл</RibbonBtn>
            </>
          )}
          <RibbonBtn title="Юридические блоки (/)" active={slashOpen} onClick={onToggleSlash}><Slash width={14} height={14} strokeWidth={1.5} /><span>Блоки</span></RibbonBtn>
          <RibbonBtn title="Госпошлина и ст. 395 ГК" active={calcOpen} onClick={onToggleCalc}><Calculator width={14} height={14} strokeWidth={1.5} /><span>Пошлина</span></RibbonBtn>
          <RibbonBtn title="Найти и заменить (Ctrl+F)" active={findOpen} onClick={onToggleFind}><Search width={14} height={14} strokeWidth={1.5} /><span>Найти</span></RibbonBtn>
          {slashOpen && <SlashClausesMenu onSelect={onInsertSlashBlock} onClose={onToggleSlash} />}
          {calcOpen && <CalculatorPopover onClose={onToggleCalc} onInsertDuty={onInsertDuty} onInsertPenaltyTable={onInsertPenaltyTable} />}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <RibbonBtn title="Импорт .docx" onClick={onImportDocx}><Upload width={14} height={14} strokeWidth={1.5} /><span>Импорт</span></RibbonBtn>
          <RibbonBtn title="Экспорт .docx" onClick={onExportDocx}><Download width={14} height={14} strokeWidth={1.5} /><span>.docx</span></RibbonBtn>
          <RibbonBtn title="Печать / PDF" onClick={onPrint}><Printer width={14} height={14} strokeWidth={1.5} /><span>Печать</span></RibbonBtn>
          <RibbonSep />
          <button
            type="button"
            onClick={onToggleDocAi}
            aria-pressed={docAiOpen}
            className={[
              "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[4px] border px-2.5 text-[12px] font-medium",
              docAiOpen
                ? "border-[var(--text-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]",
            ].join(" ")}
          >
            <Sparks width={14} height={14} strokeWidth={1.5} className={docAiOpen ? "" : "text-[var(--text-secondary)]"} />
            <span>Агент</span>
          </button>
        </div>
      </div>
    </div>
  );
}
