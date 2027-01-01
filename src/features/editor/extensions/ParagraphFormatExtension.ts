import { Extension, Node, type Editor } from "@tiptap/react";

export type MultiLevelStyle = "legal" | "word-alpha" | "roman";

export interface ParagraphFormatValues {
  textAlign: "left" | "center" | "right" | "justify";
  firstLineIndent: string;
  indentLeft: string;
  spaceBefore: string;
  spaceAfter: string;
  lineHeight: string;
}

export function getParagraphFormat(editor: Editor): ParagraphFormatValues {
  const attrs = editor.isActive("heading")
    ? editor.getAttributes("heading")
    : editor.getAttributes("paragraph");
  return {
    textAlign: (attrs.textAlign as ParagraphFormatValues["textAlign"]) || "left",
    firstLineIndent: String(attrs.firstLineIndent ?? ""),
    indentLeft: String(attrs.indentLeft ?? ""),
    spaceBefore: String(attrs.spaceBefore ?? ""),
    spaceAfter: String(attrs.spaceAfter ?? "8pt"),
    lineHeight: String(attrs.lineHeight ?? "1.5"),
  };
}

export function applyParagraphFormat(editor: Editor, vals: ParagraphFormatValues): void {
  const node = editor.isActive("heading") ? "heading" : "paragraph";
  editor
    .chain()
    .focus()
    .setTextAlign(vals.textAlign)
    .updateAttributes(node, {
      firstLineIndent: vals.firstLineIndent || null,
      indentLeft: vals.indentLeft || null,
      spaceBefore: vals.spaceBefore || null,
      spaceAfter: vals.spaceAfter || null,
      lineHeight: vals.lineHeight || null,
    })
    .run();
}

export function setSpaceAfter(editor: Editor, pt: string): void {
  const node = editor.isActive("heading") ? "heading" : "paragraph";
  editor.chain().focus().updateAttributes(node, { spaceAfter: pt }).run();
}

export function applyMultiLevelList(editor: Editor, style: MultiLevelStyle | null): void {
  if (!style) {
    if (editor.isActive("orderedList")) editor.chain().focus().toggleOrderedList().run();
    return;
  }
  const chain = editor.chain().focus();
  if (!editor.isActive("orderedList")) chain.toggleOrderedList();
  chain.updateAttributes("orderedList", { listStyle: style }).run();
}

export function insertPageBreak(editor: Editor): void {
  editor.chain().focus().insertContent([{ type: "pageBreak" }, { type: "paragraph" }]).run();
}

export const PageBreakExtension = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML() {
    return [{ tag: 'hr[data-page-break="true"]' }];
  },
  renderHTML() {
    return ["hr", { "data-page-break": "true", class: "manual-page-break" }];
  },
  addKeyboardShortcuts() {
    return {
      "Mod-Enter": () => {
        insertPageBreak(this.editor);
        return true;
      },
    };
  },
});

export const ParagraphFormatExtension = Extension.create({
  name: "paragraphFormat",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          firstLineIndent: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.textIndent || null,
            renderHTML: (attrs: Record<string, unknown>) =>
              typeof attrs.firstLineIndent === "string" && attrs.firstLineIndent
                ? { style: `text-indent: ${attrs.firstLineIndent}` }
                : {},
          },
          indentLeft: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.marginLeft || null,
            renderHTML: (attrs: Record<string, unknown>) =>
              typeof attrs.indentLeft === "string" && attrs.indentLeft
                ? { style: `margin-left: ${attrs.indentLeft}` }
                : {},
          },
          spaceBefore: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.getPropertyValue("--space-before") || el.style.marginTop || null,
            renderHTML: (attrs: Record<string, unknown>) =>
              typeof attrs.spaceBefore === "string" && attrs.spaceBefore
                ? { style: `--space-before: ${attrs.spaceBefore}` }
                : {},
          },
          spaceAfter: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.getPropertyValue("--space-after") || el.style.marginBottom || null,
            renderHTML: (attrs: Record<string, unknown>) =>
              typeof attrs.spaceAfter === "string" && attrs.spaceAfter
                ? { style: `--space-after: ${attrs.spaceAfter}` }
                : {},
          },
        },
      },
      {
        types: ["orderedList"],
        attributes: {
          listStyle: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-list-style") || null,
            renderHTML: (attrs: Record<string, unknown>) =>
              typeof attrs.listStyle === "string" && attrs.listStyle
                ? { "data-list-style": attrs.listStyle }
                : {},
          },
        },
      },
    ];
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (this.editor.isActive("table") && this.editor.commands.goToNextCell()) return true;
        if (this.editor.can().sinkListItem("listItem")) {
          return this.editor.commands.sinkListItem("listItem");
        }
        const { $from, empty } = this.editor.state.selection;
        if (empty && $from.parentOffset === 0 && $from.parent.textContent.trim().length > 0) {
          const node = this.editor.isActive("heading") ? "heading" : "paragraph";
          const attrs = this.editor.getAttributes(node);
          if (!attrs.firstLineIndent) {
            this.editor.commands.updateAttributes(node, { firstLineIndent: "1.25cm" });
            return true;
          }
        }
        this.editor.chain().focus().command(({ tr, dispatch }) => {
          if (dispatch) tr.insertText("\t");
          return true;
        }).run();
        return true;
      },
      "Shift-Tab": () => {
        if (this.editor.isActive("table") && this.editor.commands.goToPreviousCell()) return true;
        if (this.editor.can().liftListItem("listItem")) {
          return this.editor.commands.liftListItem("listItem");
        }
        const { from, empty } = this.editor.state.selection;
        if (empty && from > 1) {
          const prevChar = this.editor.state.doc.textBetween(from - 1, from, "");
          if (prevChar === "\t") {
            this.editor.chain().focus().deleteRange({ from: from - 1, to: from }).run();
            return true;
          }
        }
        const node = this.editor.isActive("heading") ? "heading" : "paragraph";
        const attrs = this.editor.getAttributes(node);
        const curLeft = parseFloat(String(attrs.indentLeft || "0")) || 0;
        if (curLeft > 0) {
          const next = Math.max(0, Math.round((curLeft - 1.25) * 100) / 100);
          this.editor.commands.updateAttributes(node, { indentLeft: next > 0 ? `${next}cm` : null });
        } else {
          this.editor.commands.updateAttributes(node, { firstLineIndent: null });
        }
        return true;
      },
    };
  },
});
