import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { ipc } from "@/lib/ipc";
import type { CheckedCitation, ClientRecord, DocumentRecord, LawyerProfile } from "@/types/legal";
import type { SaveStatus } from "@/features/editor/EditorTopBar";

const EMPTY_DOC = { type: "doc", content: [{ type: "paragraph" }] };

export function parseContentJson(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && parsed.type === "doc") return parsed;
  } catch {
    // Fallback to empty document
  }
  return EMPTY_DOC;
}

export function useDocumentPersistence(
  activeDocId: string | null,
  editor: Editor | null,
  onRecentsChange: () => Promise<void>,
) {
  const [docMeta, setDocMeta] = useState<DocumentRecord | null>(null);
  const [title, setTitle] = useState("Новый документ");
  const [clientId, setClientId] = useState("");
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [lawyer, setLawyer] = useState<LawyerProfile | null>(null);
  const [citations, setCitations] = useState<CheckedCitation[]>([]);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");

  const docIdRef = useRef<string | null>(activeDocId);
  const titleRef = useRef(title);
  const clientIdRef = useRef(clientId);
  const docTypeRef = useRef("other");
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const citeTimerRef = useRef<number | null>(null);

  titleRef.current = title;
  clientIdRef.current = clientId;

  const runCitationCheck = useCallback((text: string) => {
    void ipc.checkDocumentCitations(text).then(setCitations).catch(() => {});
  }, []);

  const flushSave = useCallback(async () => {
    if (!editor || !dirtyRef.current) return;
    dirtyRef.current = false;
    setSaveStatus("saving");
    try {
      const saved = await ipc.saveDocument({
        id: docIdRef.current,
        title: titleRef.current.trim() || "Без названия",
        doc_type: docTypeRef.current,
        client_id: clientIdRef.current || null,
        content_json: JSON.stringify(editor.getJSON()),
        claim_amount_kopecks: docMeta?.claim_amount_kopecks ?? null,
        state_duty_kopecks: docMeta?.state_duty_kopecks ?? null,
        court_type: docMeta?.court_type ?? null,
      });
      docIdRef.current = saved.id;
      setDocMeta(saved);
      setSaveStatus("saved");
      void onRecentsChange();
    } catch {
      dirtyRef.current = true;
      setSaveStatus("error");
    }
  }, [editor, docMeta, onRecentsChange]);

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    setSaveStatus("dirty");
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => { void flushSave(); }, 1500);
  }, [flushSave]);

  const scheduleCitationCheck = useCallback((text: string) => {
    if (citeTimerRef.current) window.clearTimeout(citeTimerRef.current);
    citeTimerRef.current = window.setTimeout(() => runCitationCheck(text), 400);
  }, [runCitationCheck]);

  useEffect(() => {
    void ipc.listClients(null).then(setClients).catch(() => {});
    void ipc.getSettings().then((s) => setLawyer(s.lawyer)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!editor) return;
    let cancelled = false;
    docIdRef.current = activeDocId;
    dirtyRef.current = false;

    if (!activeDocId) {
      setDocMeta(null);
      setTitle("Новый документ");
      setClientId("");
      docTypeRef.current = "other";
      editor.commands.setContent(EMPTY_DOC, false);
      setCitations([]);
      setSaveStatus("saved");
      return;
    }

    void ipc.getDocument(activeDocId).then((doc) => {
      if (cancelled) return;
      setDocMeta(doc);
      setTitle(doc.title);
      setClientId(doc.client_id ?? "");
      docTypeRef.current = doc.doc_type;
      editor.commands.setContent(parseContentJson(doc.content_json), false);
      setSaveStatus("saved");
      runCitationCheck(editor.getText());
    }).catch(() => {});

    return () => {
      cancelled = true;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (citeTimerRef.current) window.clearTimeout(citeTimerRef.current);
      void flushSave();
    };
  }, [activeDocId, editor, flushSave, runCitationCheck]);

  return {
    docIdRef, docMeta, setDocMeta, title, setTitle, clientId, setClientId,
    clients, lawyer, citations, saveStatus, flushSave, scheduleSave, scheduleCitationCheck, runCitationCheck,
  };
}
