import type { Editor } from "@tiptap/react";
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Calculator, Download,
  Italic, List, NumberedListLeft, Printer, Slash, Table, Underline, Upload,
} from "iconoir-react";
import { CalculatorPopover } from "@/features/editor/CalculatorPopover";
import { SlashClausesMenu, type SlashClauseBlock } from "@/features/editor/SlashClausesMenu";
import type { PenaltyResult } from "@/types/legal";

export type SheetFont = "times" | "serif" | "sans";

interface EditorToolbarProps {
  editor: Editor | null;
  sheetFont: SheetFont;
  onChangeSheetFont: (font: SheetFont) => void;
  slashOpen: boolean;
  onToggleSlash: () => void;
  onInsertSlashBlock: (block: SlashClauseBlock) => void;
  calcOpen: boolean;
  onToggleCalc: () => void;
  onInsertDuty: (claimKopecks: number, dutyKopecks: number) => void;
  onInsertPenaltyTable: (result: PenaltyResult) => void;
  onImportDocx: () => void;
  onExportDocx: () => void;
  onPrint: () => void;
}

function ToolBtn({ active = false, title, onClick, children }: { active?: boolean; title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={[
        "inline-flex h-7 min-w-7 cursor-pointer items-center justify-center gap-1 rounded-[4px] px-1.5 text-[12px] font-medium transition-colors duration-[var(--duration-fast)]",
        active ? "bg-[var(--bg-hover)] text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

export function EditorToolbar({
  editor, sheetFont, onChangeSheetFont, slashOpen, onToggleSlash, onInsertSlashBlock,
  calcOpen, onToggleCalc, onInsertDuty, onInsertPenaltyTable, onImportDocx, onExportDocx, onPrint,
}: EditorToolbarProps) {
  if (!editor) return null;

  return (
    <div className="no-print relative flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-1.5">
      <div className="relative flex flex-wrap items-center gap-0.5">
        <ToolBtn title="Жирный" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}><Bold width={14} height={14} strokeWidth={1.5} /></ToolBtn>
        <ToolBtn title="Курсив" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic width={14} height={14} strokeWidth={1.5} /></ToolBtn>
        <ToolBtn title="Подчёркнутый" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}><Underline width={14} height={14} strokeWidth={1.5} /></ToolBtn>
        <span className="mx-1 h-4 w-px bg-[var(--border-hairline)]" />
        <ToolBtn title="Заголовок 1" active={editor.isActive("heading", { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}>H1</ToolBtn>
        <ToolBtn title="Заголовок 2" active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>H2</ToolBtn>
        <span className="mx-1 h-4 w-px bg-[var(--border-hairline)]" />
        <ToolBtn title="По левому краю" active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()}><AlignLeft width={14} height={14} strokeWidth={1.5} /></ToolBtn>
        <ToolBtn title="По центру" active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()}><AlignCenter width={14} height={14} strokeWidth={1.5} /></ToolBtn>
        <ToolBtn title="По правому краю" active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()}><AlignRight width={14} height={14} strokeWidth={1.5} /></ToolBtn>
        <span className="mx-1 h-4 w-px bg-[var(--border-hairline)]" />
        <ToolBtn title="Маркированный список" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}><List width={14} height={14} strokeWidth={1.5} /></ToolBtn>
        <ToolBtn title="Нумерованный список" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}><NumberedListLeft width={14} height={14} strokeWidth={1.5} /></ToolBtn>
        <ToolBtn title="Вставить таблицу" onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table width={14} height={14} strokeWidth={1.5} /></ToolBtn>
        <span className="mx-1 h-4 w-px bg-[var(--border-hairline)]" />
        <ToolBtn title="Юридические блоки (/)" active={slashOpen} onClick={onToggleSlash}>
          <Slash width={14} height={14} strokeWidth={1.5} />
          <span>Блоки</span>
        </ToolBtn>
        <select
          aria-label="Шрифт документа"
          value={sheetFont}
          onChange={(e) => onChangeSheetFont(e.target.value as SheetFont)}
          className="ml-1 h-7 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 text-[12px] text-[var(--text-secondary)]"
        >
          <option value="times">Times New Roman</option>
          <option value="serif">PT Serif</option>
          <option value="sans">Golos Text</option>
        </select>
        {slashOpen && <SlashClausesMenu onSelect={onInsertSlashBlock} onClose={onToggleSlash} />}
      </div>

      <div className="relative flex flex-wrap items-center gap-1">
        <ToolBtn title="Пошлина и 395" active={calcOpen} onClick={onToggleCalc}>
          <Calculator width={14} height={14} strokeWidth={1.5} />
          <span>Пошлина и 395</span>
        </ToolBtn>
        <ToolBtn title="Импорт .docx" onClick={onImportDocx}>
          <Upload width={14} height={14} strokeWidth={1.5} />
          <span>Импорт .docx</span>
        </ToolBtn>
        <ToolBtn title="Экспорт .docx" onClick={onExportDocx}>
          <Download width={14} height={14} strokeWidth={1.5} />
          <span>Экспорт .docx</span>
        </ToolBtn>
        <ToolBtn title="Печать / PDF" onClick={onPrint}>
          <Printer width={14} height={14} strokeWidth={1.5} />
          <span>Печать / PDF</span>
        </ToolBtn>
        {calcOpen && (
          <CalculatorPopover onClose={onToggleCalc} onInsertDuty={onInsertDuty} onInsertPenaltyTable={onInsertPenaltyTable} />
        )}
      </div>
    </div>
  );
}
