import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { Check, LineSpace, NavArrowDown, NumberedListLeft } from "iconoir-react";
import {
  applyMultiLevelList,
  getParagraphFormat,
  setSpaceAfter,
  type MultiLevelStyle,
} from "@/features/editor/extensions/ParagraphFormatExtension";
import { applyLineHeight } from "@/features/editor/extensions/WordFormatExtensions";
import { RibbonBtn } from "./EditorRibbonGroups";

const SPACING_OPTS = [
  { value: "1.0", label: "1,0" },
  { value: "1.15", label: "1,15" },
  { value: "1.5", label: "1,5" },
  { value: "2.0", label: "2,0" },
  { value: "2.5", label: "2,5" },
  { value: "3.0", label: "3,0" },
] as const;

const MULTILEVEL_OPTS: Array<{ style: MultiLevelStyle | null; preview: string; label: string }> = [
  { style: null, preview: "—", label: "Нет" },
  { style: "legal", preview: "1.  1.1.  1.1.1.", label: "Договорный (ГОСТ)" },
  { style: "word-alpha", preview: "1)  а)  i)", label: "Классический Word" },
  { style: "roman", preview: "I.  A.  1.", label: "Римские разделы" },
];

interface EditorWordMenusProps {
  editor: Editor;
  onOpenParagraphModal: () => void;
}

export function EditorWordMenus({ editor, onOpenParagraphModal }: EditorWordMenusProps) {
  const [open, setOpen] = useState<"spacing" | "multilevel" | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  const curLineHeight = getParagraphFormat(editor).lineHeight;
  const curListStyle = String(editor.getAttributes("orderedList").listStyle ?? "");

  return (
    <div ref={wrapRef} className="relative flex items-center gap-0.5">
      <div className="relative">
        <RibbonBtn
          title="Многоуровневый список"
          active={open === "multilevel" || Boolean(curListStyle)}
          onClick={() => setOpen((m) => (m === "multilevel" ? null : "multilevel"))}
        >
          <NumberedListLeft width={14} height={14} strokeWidth={1.5} />
          <NavArrowDown width={10} height={10} strokeWidth={1.5} />
        </RibbonBtn>

        {open === "multilevel" && (
          <div className="anim-pop absolute top-full right-0 z-40 mt-1 w-[228px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]">
            <div className="px-2 py-1 text-[11px] font-medium text-[var(--text-muted)]">
              Многоуровневый список
            </div>
            {MULTILEVEL_OPTS.map((opt) => {
              const active = (opt.style ?? "") === curListStyle && (opt.style === null ? !editor.isActive("orderedList") : editor.isActive("orderedList"));
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => { applyMultiLevelList(editor, opt.style); setOpen(null); }}
                  className={[
                    "flex w-full cursor-pointer items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left text-[12px]",
                    active ? "bg-[var(--bg-hover)] text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">{opt.preview}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{opt.label}</div>
                  </div>
                  {active && <Check width={13} height={13} strokeWidth={1.75} />}
                </button>
              );
            })}
            <div className="mt-1 border-t border-[var(--border-hairline)] px-2 pt-1.5 text-[11px] text-[var(--text-muted)]">
              Tab / Shift+Tab — уровень списка
            </div>
          </div>
        )}
      </div>

      <div className="relative">
        <RibbonBtn
          title="Межстрочный интервал и интервал абзаца"
          active={open === "spacing"}
          onClick={() => setOpen((m) => (m === "spacing" ? null : "spacing"))}
        >
          <LineSpace width={14} height={14} strokeWidth={1.5} />
          <NavArrowDown width={10} height={10} strokeWidth={1.5} />
        </RibbonBtn>

        {open === "spacing" && (
          <div className="anim-pop absolute top-full right-0 z-40 mt-1 w-[240px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]">
            {SPACING_OPTS.map((opt) => {
              const active = curLineHeight === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => { applyLineHeight(editor, opt.value); setOpen(null); }}
                  className="tabular-nums flex w-full cursor-pointer items-center justify-between rounded-[6px] px-2.5 py-1 text-left text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <span>{opt.label}</span>
                  {active && <Check width={13} height={13} strokeWidth={1.75} />}
                </button>
              );
            })}
            <div className="my-1 border-t border-[var(--border-hairline)]" />
            <button
              type="button"
              onClick={() => { setSpaceAfter(editor, "10pt"); setOpen(null); }}
              className="block w-full cursor-pointer rounded-[6px] px-2.5 py-1.5 text-left text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              Добавить интервал после абзаца
            </button>
            <button
              type="button"
              onClick={() => { setSpaceAfter(editor, "0pt"); setOpen(null); }}
              className="block w-full cursor-pointer rounded-[6px] px-2.5 py-1.5 text-left text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              Удалить интервал после абзаца
            </button>
            <div className="my-1 border-t border-[var(--border-hairline)]" />
            <button
              type="button"
              onClick={() => { setOpen(null); onOpenParagraphModal(); }}
              className="block w-full cursor-pointer rounded-[6px] px-2.5 py-1.5 text-left text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              Настройка абзаца...
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
