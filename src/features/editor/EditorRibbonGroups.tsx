import type { ReactNode } from "react";
import type { Editor } from "@tiptap/react";

export const FONT_SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36, 48] as const;

export const TEXT_COLORS = [
  { label: "По умолчанию", value: "" },
  { label: "Чёрный", value: "#0F0E0D" },
  { label: "Графит", value: "#4A4742" },
  { label: "Бордовый", value: "#9E3B33" },
  { label: "Тёмно-синий", value: "#1E4D8C" },
  { label: "Тёмно-зелёный", value: "#1F6B48" },
] as const;

export const HIGHLIGHT_COLORS = [
  { label: "Без выделения", value: "" },
  { label: "Жёлтый", value: "#FEF3B7" },
  { label: "Песочный", value: "#EAE6DC" },
  { label: "Мятный", value: "#D7F3E3" },
  { label: "Розовый", value: "#FBE0DE" },
] as const;

export const LINE_HEIGHTS = ["1.0", "1.15", "1.5", "2.0"] as const;

export function RibbonBtn({
  active = false,
  disabled = false,
  title,
  onClick,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={[
        "inline-flex h-7 min-w-7 cursor-pointer items-center justify-center gap-1 rounded-[4px] px-1.5 text-[12px] font-medium disabled:pointer-events-none disabled:opacity-35",
        active
          ? "bg-[var(--bg-hover)] text-[var(--text-primary)]"
          : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

export function RibbonSep() {
  return <span className="mx-1 h-5 w-px shrink-0 bg-[var(--border-hairline)]" />;
}

export function currentStyleValue(editor: Editor): string {
  if (editor.isActive("heading", { level: 1 })) return "h1";
  if (editor.isActive("heading", { level: 2 })) return "h2";
  if (editor.isActive("heading", { level: 3 })) return "h3";
  if (editor.isActive("blockquote")) return "quote";
  return "p";
}

export function applyParagraphStyle(editor: Editor, style: string): void {
  const chain = editor.chain().focus();
  if (style === "h1") chain.setHeading({ level: 1 }).run();
  else if (style === "h2") chain.setHeading({ level: 2 }).run();
  else if (style === "h3") chain.setHeading({ level: 3 }).run();
  else if (style === "quote") chain.toggleBlockquote().run();
  else chain.setParagraph().run();
}

export function getActiveFontSize(editor: Editor): number {
  const raw = String(editor.getAttributes("textStyle").fontSize ?? "");
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n >= 8 ? n : 12;
}
