import { useCallback, useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { findTemplateVars } from "@/features/editor/TemplateVarsBar";

export function useEditorMetrics(editor: Editor | null) {
  const [wordCount, setWordCount] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [selectedText, setSelectedText] = useState("");
  const [templateVars, setTemplateVars] = useState<string[]>([]);
  const [slashOpen, setSlashOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [ctrlHeld, setCtrlHeld] = useState(false);

  const syncDocMetrics = useCallback(() => {
    if (!editor) return;
    const text = editor.getText();
    const trimmed = text.trim();
    setCharCount(text.length);
    setWordCount(trimmed ? trimmed.split(/\s+/).length : 0);
    setTemplateVars(findTemplateVars(editor.getJSON()));
  }, [editor]);

  const syncSelection = useCallback(() => {
    if (!editor) return;
    const { from, to, $from } = editor.state.selection;
    setSelectedText(from < to ? editor.state.doc.textBetween(from, to, "\n").trim() : "");
    setSlashOpen($from.parent.type.name === "paragraph" && $from.parent.textContent.trim() === "/");
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    syncDocMetrics();
    syncSelection();
    const onTx = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (transaction.docChanged) syncDocMetrics();
      syncSelection();
    };
    editor.on("transaction", onTx);
    return () => {
      editor.off("transaction", onTx);
    };
  }, [editor, syncDocMetrics, syncSelection]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      setCtrlHeld(e.ctrlKey || e.metaKey);
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "f" || e.key.toLowerCase() === "h" || e.code === "KeyF" || e.code === "KeyH")) {
        e.preventDefault();
        setFindOpen(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => setCtrlHeld(e.ctrlKey || e.metaKey);
    const onBlur = () => setCtrlHeld(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  return {
    wordCount,
    charCount,
    selectedText,
    templateVars,
    slashOpen,
    setSlashOpen,
    findOpen,
    setFindOpen,
    ctrlHeld,
  };
}
