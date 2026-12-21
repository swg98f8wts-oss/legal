import { open as dialogOpen, save as dialogSave } from "@tauri-apps/plugin-dialog";
import type { Editor } from "@tiptap/react";
import { ipc } from "@/lib/ipc";

export async function importDocxIntoEditor(editor: Editor): Promise<string | null> {
  const selected = await dialogOpen({
    multiple: false,
    filters: [{ name: "Word", extensions: ["docx"] }],
  });
  if (!selected || typeof selected !== "string") return null;
  const imported = await ipc.importDocx(selected);
  editor.commands.setContent(imported, true);
  return "Файл .docx импортирован";
}

export async function exportEditorToDocx(
  docId: string | null,
  title: string,
): Promise<string | null> {
  if (!docId) return null;
  const target = await dialogSave({
    defaultPath: `${title || "document"}.docx`,
    filters: [{ name: "Word", extensions: ["docx"] }],
  });
  if (!target) return null;
  await ipc.exportDocx(docId, target);
  return "Документ сохранён в .docx";
}
