import type { Editor } from "@tiptap/react";
import type { DocEditAction, TipTapDocJson } from "@/types/legal";

function textToParagraphNodes(text: string): Array<Record<string, unknown>> {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ type: "paragraph", content: [{ type: "text", text: line }] }));
}

export function applyAgentEditToEditor(editor: Editor, edit: DocEditAction): TipTapDocJson {
  const snapshot = editor.getJSON() as TipTapDocJson;

  if (edit.mode === "replace_text" && edit.target) {
    const needle = edit.target;
    const tr = editor.state.tr;
    const hits: Array<{ from: number; to: number }> = [];
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return;
      let idx = 0;
      while ((idx = node.text.indexOf(needle, idx)) !== -1) {
        hits.push({ from: pos + idx, to: pos + idx + needle.length });
        idx += needle.length;
      }
    });
    if (hits.length > 0) {
      for (let i = hits.length - 1; i >= 0; i -= 1) {
        tr.insertText(edit.content, hits[i].from, hits[i].to);
      }
      editor.view.dispatch(tr);
      return snapshot;
    }
  }

  if (edit.mode === "replace_selection" && !editor.state.selection.empty) {
    editor.chain().focus().insertContent(edit.content).run();
    return snapshot;
  }

  const endPos = editor.state.doc.content.size;
  const nodes = textToParagraphNodes(edit.content);
  if (nodes.length > 0) {
    editor.chain().focus().insertContentAt(endPos, nodes).run();
  }
  return snapshot;
}
