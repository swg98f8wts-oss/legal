import { useState } from "react";
import type { Editor } from "@tiptap/react";
import { ColorPicker, FillColor } from "iconoir-react";
import { HIGHLIGHT_COLORS, RibbonBtn, TEXT_COLORS } from "./EditorRibbonGroups";

interface EditorColorMenuProps {
  editor: Editor;
}

export function EditorColorMenu({ editor }: EditorColorMenuProps) {
  const [openMenu, setOpenMenu] = useState<"color" | "highlight" | null>(null);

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
    </div>
  );
}
