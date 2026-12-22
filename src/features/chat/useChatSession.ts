import { useEffect, useRef, useState } from "react";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import type { ClientFileRecord, ClientRecord, ToolTraceItem } from "@/types/legal";
import type { ChatSourcesState } from "./ChatComposer";
import type { ChatUiMessage } from "./ChatMessageList";

function formatAttachError(err: unknown): string {
  const rec = err && typeof err === "object" ? (err as { kind?: string; message?: string }) : null;
  if (rec?.kind === "PdfNoTextLayer") return rec.message || "PDF не содержит текстового слоя.";
  return rec?.message?.trim() || "Не удалось прикрепить файл.";
}

export function useChatSession() {
  const activeThreadId = useAppStore((s) => s.activeThreadId);
  const openThread = useAppStore((s) => s.openThread);
  const refreshRecents = useAppStore((s) => s.refreshRecents);

  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatUiMessage[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<ClientFileRecord[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sources, setSources] = useState<ChatSourcesState>({ codes: true, practice: true, files: true });
  const [deepResearch, setDeepResearch] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [streamingTools, setStreamingTools] = useState<ToolTraceItem[]>([]);

  const skipNextLoadRef = useRef<string | null>(null);
  const requestGenRef = useRef(0);
  const sendingRef = useRef(false);
  const activeThreadRef = useRef<string | null>(activeThreadId);
  activeThreadRef.current = activeThreadId;

  function resetStreaming() {
    sendingRef.current = false; setIsSending(false); setStreamingText(""); setStreamingTools([]);
  }

  useEffect(() => {
    if (typeof ipc.listClients === "function") void ipc.listClients(null).then(setClients).catch(() => {});
  }, []);

  useEffect(() => {
    if (typeof ipc.onChatStream !== "function") return;
    let active = true;
    let unlisten: (() => void) | null = null;
    void ipc
      .onChatStream((p) => {
        if (!active || !sendingRef.current) return;
        if (p.kind !== "delta" && p.kind !== "tool_call") return;
        if (activeThreadRef.current && p.thread_id !== activeThreadRef.current) return;
        if (p.kind === "delta") setStreamingText((prev) => prev + p.delta);
        else setStreamingTools((prev) => [...prev, p.tool]);
      })
      .then((fn) => (active ? (unlisten = fn) : fn()))
      .catch(() => {});
    return () => { active = false; unlisten?.(); };
  }, []);

  useEffect(() => {
    if (skipNextLoadRef.current && skipNextLoadRef.current === activeThreadId) {
      skipNextLoadRef.current = null;
      return;
    }
    requestGenRef.current += 1;
    resetStreaming();
    if (!activeThreadId) return setMessages([]);
    if (typeof ipc.getChatMessages !== "function") return;
    let active = true;
    void ipc.getChatMessages(activeThreadId).then((r) => active && setMessages(r)).catch(() => {});
    return () => { active = false; };
  }, [activeThreadId]);

  async function handleAttachFile() {
    setErrorText(null);
    try {
    const selected = await openFileDialog({
      multiple: false, filters: [{ name: "Документы", extensions: ["docx", "pdf", "txt", "md"] }],
    });
      if (typeof selected !== "string" || !selected) return;
      const record = await ipc.attachClientFile(selectedClientId, selected);
      setAttachedFiles((prev) => [...prev, record]);
    } catch (err) {
      setErrorText(formatAttachError(err));
    }
  }

  async function handleSend() {
    const trimmed = prompt.trim();
    if (!trimmed || isSending) return;
    const gen = ++requestGenRef.current;
    sendingRef.current = true;
    const threadDocId = [...messages].reverse().find((m) => m.linked_doc_id)?.linked_doc_id ?? null;
    setPrompt(""); setErrorText(null); setIsSending(true); setStreamingText(""); setStreamingTools([]);

    const tempId = `local-${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempId, role: "user", content: trimmed, tool_calls: [], linked_doc_id: null }]);

    try {
      const turn = await ipc.sendChatMessage({
        thread_id: activeThreadId,
        prompt: trimmed,
        context: {
          client_id: selectedClientId,
          attached_file_ids: sources.files ? attachedFiles.map((f) => f.id) : [],
          active_doc_id: threadDocId,
          deep_research: deepResearch,
        },
      });
      if (requestGenRef.current !== gen) return;
      if (turn.thread_id !== activeThreadId) {
        skipNextLoadRef.current = turn.thread_id;
        openThread(turn.thread_id);
      }
      setMessages((prev) => [
        ...prev.map((m) => (m.id === tempId ? { ...m, id: turn.user_message_id } : m)),
        {
          id: turn.assistant_message_id, role: "assistant", content: turn.content,
          tool_calls: turn.tool_calls, linked_doc_id: turn.linked_doc_id, rollback_version_id: turn.rollback_version_id,
        },
      ]);
      void refreshRecents();
    } catch (err) {
      if (requestGenRef.current === gen) {
        setErrorText(err instanceof Error ? err.message : "Не удалось получить ответ ассистента.");
      }
    } finally {
      if (requestGenRef.current === gen) resetStreaming();
    }
  }

  function handleNewChat() {
    requestGenRef.current += 1; resetStreaming(); openThread(null); setMessages([]); setAttachedFiles([]); setErrorText(null);
  }

  return {
    prompt, setPrompt, messages, clients, selectedClientId, setSelectedClientId,
    attachedFiles, removeFile: (id: string) => setAttachedFiles((p) => p.filter((f) => f.id !== id)),
    errorText, sources, toggleSource: (k: keyof ChatSourcesState) => setSources((p) => ({ ...p, [k]: !p[k] })),
    deepResearch, setDeepResearch, toggleDeepResearch: () => setDeepResearch((v) => !v),
    isSending, streamingText, streamingTools, handleAttachFile, handleSend, handleNewChat,
  };
}
