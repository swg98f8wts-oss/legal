import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { ipc } from "@/lib/ipc";
import { useEditorPrefsStore } from "@/store/useEditorPrefsStore";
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
  const [title, setTitle] = useState("Новый документ");
  const [clientId, setClientId] = useState("");
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [lawyer, setLawyer] = useState<LawyerProfile | null>(null);
  const [citations, setCitations] = useState<CheckedCitation[]>([]);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");

  const docMetaRef = useRef<DocumentRecord | null>(null);
  const docIdRef = useRef<string | null>(activeDocId);
  const loadGenRef = useRef(0);
  const titleRef = useRef(title);
  const clientIdRef = useRef(clientId);
  const docTypeRef = useRef("other");
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const citeTimerRef = useRef<number | null>(null);
  const onRecentsRef = useRef(onRecentsChange);

  titleRef.current = title;
  clientIdRef.current = clientId;
  onRecentsRef.current = onRecentsChange;

  const patchDocMeta = useCallback((patch: Partial<DocumentRecord>) => {
    if (docMetaRef.current) {
      docMetaRef.current = { ...docMetaRef.current, ...patch };
    }
  }, []);

  const runCitationCheck = useCallback((text: string) => {
    const gen = loadGenRef.current;
    void ipc.checkDocumentCitations(text).then((items) => {
      if (loadGenRef.current === gen) setCitations(items);
    }).catch(() => {});
  }, []);

  const flushSave = useCallback(async () => {
    if (!editor || !dirtyRef.current) return;
    dirtyRef.current = false;
    const genAtStart = loadGenRef.current;
    const meta = docMetaRef.current;
    const payload = {
      id: docIdRef.current,
      title: titleRef.current.trim() || "Без названия",
      doc_type: docTypeRef.current,
      client_id: clientIdRef.current || null,
      content_json: JSON.stringify(editor.getJSON()),
      claim_amount_kopecks: meta?.claim_amount_kopecks ?? null,
      state_duty_kopecks: meta?.state_duty_kopecks ?? null,
      court_type: meta?.court_type ?? null,
    };
    setSaveStatus("saving");
    try {
      const saved = await ipc.saveDocument(payload);
      void onRecentsRef.current();
      if (loadGenRef.current !== genAtStart) return;
      docIdRef.current = saved.id;
      docMetaRef.current = saved;
      if (!dirtyRef.current) setSaveStatus("saved");
    } catch {
      if (loadGenRef.current !== genAtStart) return;
      dirtyRef.current = true;
      setSaveStatus("error");
    }
  }, [editor]);

  const flushSaveRef = useRef(flushSave);
  flushSaveRef.current = flushSave;
  const runCitationCheckRef = useRef(runCitationCheck);
  runCitationCheckRef.current = runCitationCheck;

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    setSaveStatus("dirty");
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const delay = useEditorPrefsStore.getState().autosaveDelayMs || 1500;
    saveTimerRef.current = window.setTimeout(() => { void flushSaveRef.current(); }, delay);
  }, []);

  const scheduleCitationCheck = useCallback((text: string) => {
    if (citeTimerRef.current) window.clearTimeout(citeTimerRef.current);
    citeTimerRef.current = window.setTimeout(() => runCitationCheckRef.current(text), 400);
  }, []);

  useEffect(() => {
    void ipc.listClients(null).then(setClients).catch(() => {});
    void ipc.getSettings().then((s) => setLawyer(s.lawyer)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!editor) return;
    let cancelled = false;
    loadGenRef.current += 1;
    docIdRef.current = activeDocId;
    dirtyRef.current = false;

    if (!activeDocId) {
      docMetaRef.current = null;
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
      docMetaRef.current = doc;
      setTitle(doc.title);
      setClientId(doc.client_id ?? "");
      docTypeRef.current = doc.doc_type;
      editor.commands.setContent(parseContentJson(doc.content_json), false);
      setSaveStatus("saved");
      runCitationCheckRef.current(editor.getText());
    }).catch(() => {});

    return () => {
      cancelled = true;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (citeTimerRef.current) window.clearTimeout(citeTimerRef.current);
      void flushSaveRef.current();
    };
  }, [activeDocId, editor]);

  return {
    docIdRef, patchDocMeta, title, setTitle, clientId, setClientId,
    clients, lawyer, citations, saveStatus, flushSave, scheduleSave, scheduleCitationCheck, runCitationCheck,
  };
}
