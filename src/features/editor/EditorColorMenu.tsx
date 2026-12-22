import { useState } from "react";
import type { Editor } from "@tiptap/react";
import { ColorPicker, FillColor, LineSpace } from "iconoir-react";
import { applyLineHeight } from "@/features/editor/extensions/WordFormatExtensions";
import { HIGHLIGHT_COLORS, LINE_HEIGHTS, RibbonBtn, TEXT_COLORS } from "./EditorRibbonGroups";

interface EditorColorMenuProps {
  editor: Editor;
}

export function EditorColorMenu({ editor }: EditorColorMenuProps) {
  const [openMenu, setOpenMenu] = useState<"color" | "highlight" | "line" | null>(null);

  return (
    <div className="relative flex items-center gap-0.5">
      <div className="relative">
        <RibbonBtn
          title="Цвет текста"
          active={openMenu === "color"}
          onClick={() => setOpenMenu((m) => (m === "color" ? null : "color"))}
        >
          <ColorPicker width={14} height={14} strokeWidth={1.5} />
        </RibbonBtn>
        {openMenu === "color" && (
          <div className="anim-pop absolute top-full left-0 z-40 mt-1 flex items-center gap-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]">
            {TEXT_COLORS.map((c) => (
              <button
                key={c.label}
                type="button"
                title={c.label}
                aria-label={c.label}
                onClick={() => {
                  if (c.value) editor.chain().focus().setColor(c.value).run();
                  else editor.chain().focus().unsetColor().run();
                  setOpenMenu(null);
                }}
                className="h-5 w-5 cursor-pointer rounded-[4px] border border-[var(--border-hairline)]"
                style={{ backgroundColor: c.value || "transparent" }}
              />
            ))}
          </div>
        )}
      </div>

      <div className="relative">
        <RibbonBtn
          title="Цвет выделения текста"
          active={openMenu === "highlight"}
          onClick={() => setOpenMenu((m) => (m === "highlight" ? null : "highlight"))}
        >
          <FillColor width={14} height={14} strokeWidth={1.5} />
        </RibbonBtn>
        {openMenu === "highlight" && (
          <div className="anim-pop absolute top-full left-0 z-40 mt-1 flex items-center gap-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]">
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.label}
                type="button"
                title={c.label}
                aria-label={c.label}
                onClick={() => {
                  if (c.value) editor.chain().focus().setHighlight({ color: c.value }).run();
                  else editor.chain().focus().unsetHighlight().run();
                  setOpenMenu(null);
                }}
                className="h-5 w-5 cursor-pointer rounded-[4px] border border-[var(--border-hairline)]"
                style={{ backgroundColor: c.value || "transparent" }}
              />
            ))}
          </div>
        )}
      </div>

      <div className="relative">
        <RibbonBtn
          title="Межстрочный интервал"
          active={openMenu === "line"}
          onClick={() => setOpenMenu((m) => (m === "line" ? null : "line"))}
        >
          <LineSpace width={14} height={14} strokeWidth={1.5} />
        </RibbonBtn>
        {openMenu === "line" && (
          <div className="anim-pop absolute top-full left-0 z-40 mt-1 flex flex-col rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-popover)]">
            {LINE_HEIGHTS.map((lh) => (
              <button
                key={lh}
                type="button"
                onClick={() => { applyLineHeight(editor, lh); setOpenMenu(null); }}
                className="tabular-nums cursor-pointer rounded-[4px] px-2.5 py-1 text-left text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                {lh}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
