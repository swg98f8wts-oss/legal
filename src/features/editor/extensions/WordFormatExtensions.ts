import { Extension, type Editor } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

export function applyFontSize(editor: Editor, size: string): void {
  editor.chain().focus().setMark("textStyle", { fontSize: size }).run();
}

export function applyLineHeight(editor: Editor, lineHeight: string): void {
  const ok = editor.chain().focus().updateAttributes("paragraph", { lineHeight }).run();
  if (!ok) {
    editor.chain().focus().updateAttributes("heading", { lineHeight }).run();
  }
}

export const FontSizeExtension = Extension.create({
  name: "fontSize",
  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.fontSize || null,
            renderHTML: (attrs: Record<string, unknown>) =>
              typeof attrs.fontSize === "string" && attrs.fontSize
                ? { style: `font-size: ${attrs.fontSize}` }
                : {},
          },
        },
      },
    ];
  },
});

export const LineHeightExtension = Extension.create({
  name: "lineHeight",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.lineHeight || null,
            renderHTML: (attrs: Record<string, unknown>) =>
              typeof attrs.lineHeight === "string" && attrs.lineHeight
                ? { style: `line-height: ${attrs.lineHeight}` }
                : {},
          },
        },
      },
    ];
  },
});

const TEMPLATE_VAR_RE = /\{\{[a-zA-Z0-9_.]+\}\}/g;
const templateVarKey = new PluginKey("templateVars");

function buildVarDecorations(doc: ProseMirrorNode): DecorationSet {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    TEMPLATE_VAR_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TEMPLATE_VAR_RE.exec(node.text)) !== null) {
      decos.push(
        Decoration.inline(pos + m.index, pos + m.index + m[0].length, {
          class: "template-var-chip",
          title: `Поле шаблона ${m[0]} — нажмите «Заполнить поля» вверху`,
        }),
      );
    }
  });
  return DecorationSet.create(doc, decos);
}

export const TemplateVarExtension = Extension.create({
  name: "templateVars",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: templateVarKey,
        state: {
          init: (_, { doc }) => buildVarDecorations(doc),
          apply: (tr, prev) => (tr.docChanged ? buildVarDecorations(tr.doc) : prev),
        },
        props: {
          decorations(state) {
            return templateVarKey.getState(state) ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});
