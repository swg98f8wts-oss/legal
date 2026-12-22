import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { Xmark } from "iconoir-react";
import {
  applyParagraphFormat,
  getParagraphFormat,
  type ParagraphFormatValues,
} from "@/features/editor/extensions/ParagraphFormatExtension";

interface ParagraphModalProps {
  editor: Editor;
  onClose: () => void;
}

export function ParagraphModal({ editor, onClose }: ParagraphModalProps) {
  const [form, setForm] = useState<ParagraphFormatValues>(() => getParagraphFormat(editor));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function handleSave() {
    applyParagraphFormat(editor, form);
    onClose();
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Настройка абзаца"
        className="anim-pop w-full max-w-[440px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-popover)]"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[16px] font-medium text-[var(--text-primary)]">Абзац</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]">
            <Xmark width={15} height={15} strokeWidth={1.5} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-[12px] text-[var(--text-secondary)]">
          <label className="col-span-2 flex flex-col gap-1">
            <span>Выравнивание</span>
            <select
              value={form.textAlign}
              onChange={(e) => setForm({ ...form, textAlign: e.target.value as ParagraphFormatValues["textAlign"] })}
              className="h-8 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[13px] text-[var(--text-primary)]"
            >
              <option value="left">По левому краю</option>
              <option value="center">По центру</option>
              <option value="right">По правому краю</option>
              <option value="justify">По ширине (стандарт судов РФ)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span>Красная строка</span>
            <select
              value={form.firstLineIndent}
              onChange={(e) => setForm({ ...form, firstLineIndent: e.target.value })}
              className="h-8 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[13px] text-[var(--text-primary)]"
            >
              <option value="">Нет (0 см)</option>
              <option value="1.25cm">1,25 см (ГОСТ)</option>
              <option value="1.5cm">1,5 см</option>
              <option value="2cm">2,0 см</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span>Отступ слева</span>
            <select
              value={form.indentLeft}
              onChange={(e) => setForm({ ...form, indentLeft: e.target.value })}
              className="h-8 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[13px] text-[var(--text-primary)]"
            >
              <option value="">0 см</option>
              <option value="1.25cm">1,25 см</option>
              <option value="2.5cm">2,5 см</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span>Интервал перед</span>
            <select
              value={form.spaceBefore}
              onChange={(e) => setForm({ ...form, spaceBefore: e.target.value })}
              className="h-8 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[13px] text-[var(--text-primary)]"
            >
              <option value="0pt">0 пт</option>
              <option value="6pt">6 пт</option>
              <option value="12pt">12 пт</option>
              <option value="18pt">18 пт</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span>Интервал после</span>
            <select
              value={form.spaceAfter}
              onChange={(e) => setForm({ ...form, spaceAfter: e.target.value })}
              className="h-8 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[13px] text-[var(--text-primary)]"
            >
              <option value="0pt">0 пт</option>
              <option value="6pt">6 пт</option>
              <option value="8pt">8 пт</option>
              <option value="10pt">10 пт</option>
              <option value="12pt">12 пт</option>
            </select>
          </label>

          <label className="col-span-2 flex flex-col gap-1">
            <span>Межстрочный интервал</span>
            <select
              value={form.lineHeight}
              onChange={(e) => setForm({ ...form, lineHeight: e.target.value })}
              className="h-8 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[13px] text-[var(--text-primary)]"
            >
              <option value="1.0">1,0 (Одинарный)</option>
              <option value="1.15">1,15 (Word по умолчанию)</option>
              <option value="1.5">1,5 (Полуторный, ГОСТ)</option>
              <option value="2.0">2,0 (Двойной)</option>
              <option value="2.5">2,5</option>
              <option value="3.0">3,0</option>
            </select>
          </label>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="h-8 cursor-pointer rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
            Отмена
          </button>
          <button type="button" onClick={handleSave} className="h-8 cursor-pointer rounded-[6px] bg-[var(--btn-primary-bg)] px-4 text-[13px] font-medium text-[var(--btn-primary-fg)] hover:opacity-90">
            Применить
          </button>
        </div>
      </div>
    </div>
  );
}
