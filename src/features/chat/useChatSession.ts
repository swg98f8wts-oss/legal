import { useCallback, useEffect, useRef, useState } from "react";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { confirmDelete } from "@/store/useConfirmStore";
import { toast } from "@/store/useToastStore";
import type { ClientRecord, ToolTraceItem } from "@/types/legal";
import { detectAttachmentKind, formatFileSize, type ChatAttachmentItem } from "./ChatAttachments";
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
  const deleteThread = useAppStore((s) => s.deleteThread);
  const refreshRecents = useAppStore((s) => s.refreshRecents);

  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatUiMessage[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<ChatAttachmentItem[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sources, setSources] = useState<ChatSourcesState>({ codes: true, practice: true, files: true, web: true });
  const [deepResearch, setDeepResearch] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [streamingReasoning, setStreamingReasoning] = useState("");
  const [streamingTools, setStreamingTools] = useState<ToolTraceItem[]>([]);

  const skipNextLoadRef = useRef<string | null>(null);
  const requestGenRef = useRef(0);
  const sendingRef = useRef(false);
  const reasoningBufRef = useRef("");
  const sendStartedAtRef = useRef(0);
  const activeThreadRef = useRef<string | null>(activeThreadId);
  const selectedClientRef = useRef<string | null>(selectedClientId);
  activeThreadRef.current = activeThreadId;
  selectedClientRef.current = selectedClientId;

  function resetStreaming() {
    sendingRef.current = false; setIsSending(false); setStreamingText(""); setStreamingReasoning(""); reasoningBufRef.current = ""; setStreamingTools([]);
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
        if (p.kind !== "delta" && p.kind !== "reasoning" && p.kind !== "tool_call") return;
        if (activeThreadRef.current && p.thread_id !== activeThreadRef.current) return;
        if (p.kind === "delta") setStreamingText((prev) => prev + p.delta);
        else if (p.kind === "reasoning") {
          reasoningBufRef.current += p.delta;
          setStreamingReasoning((prev) => prev + p.delta);
        } else setStreamingTools((prev) => [...prev, p.tool]);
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

  const attachSinglePath = useCallback(async (filePath: string, replaceId?: string) => {
    const name = filePath.split(/[\\/]/).pop() || filePath;
    const tempId = replaceId ?? `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const pending: ChatAttachmentItem = {
      id: tempId, name, kind: detectAttachmentKind(name), status: "uploading", progress: 45, path: filePath,
    };
    setAttachments((prev) => (replaceId ? prev.map((a) => (a.id === replaceId ? pending : a)) : [...prev, pending]));
    try {
      const record = await ipc.attachClientFile(selectedClientRef.current, filePath);
      setAttachments((prev) =>
        prev.map((a) =>
          a.id === tempId
            ? { id: record.id, name: record.filename, kind: detectAttachmentKind(record.filename), size: formatFileSize(record.size_bytes), status: "ready", path: filePath }
            : a,
        ),
      );
    } catch (err) {
      const msg = formatAttachError(err);
      setErrorText(msg);
      setAttachments((prev) =>
        prev.map((a) => (a.id === tempId ? { ...a, status: "error", errorMessage: msg } : a)),
      );
    }
  }, []);

  const attachPaths = useCallback(async (paths: string[]) => {
    setErrorText(null);
    for (const p of paths) {
      if (p) await attachSinglePath(p);
    }
  }, [attachSinglePath]);

  async function handleAttachFile() {
    setErrorText(null);
    try {
      const selected = await openFileDialog({
        multiple: true, filters: [{ name: "Документы", extensions: ["docx", "pdf", "txt", "md"] }],
      });
      const paths = Array.isArray(selected) ? selected : typeof selected === "string" && selected ? [selected] : [];
      if (paths.length > 0) await attachPaths(paths);
    } catch (err) {
      setErrorText(formatAttachError(err));
    }
  }

  async function sendPromptText(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;
    const gen = ++requestGenRef.current;
    sendingRef.current = true;
    const threadDocId = [...messages].reverse().find((m) => m.linked_doc_id)?.linked_doc_id ?? null;
    const readyFileIds = attachments.filter((a) => a.status === "ready").map((a) => a.id);
    sendStartedAtRef.current = Date.now();
    reasoningBufRef.current = "";
    setPrompt(""); setErrorText(null); setIsSending(true); setStreamingText(""); setStreamingReasoning(""); setStreamingTools([]);

    const tempId = `local-${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempId, role: "user", content: trimmed, tool_calls: [], linked_doc_id: null }]);
    try {
      const turn = await ipc.sendChatMessage({
        thread_id: activeThreadId,
        prompt: trimmed,
        context: {
          client_id: selectedClientId,
          attached_file_ids: sources.files ? readyFileIds : [],
          active_doc_id: threadDocId,
          deep_research: deepResearch,
          allow_web_search: sources.web,
        },
      });
      if (requestGenRef.current !== gen) return;
      if (turn.thread_id !== activeThreadId) { skipNextLoadRef.current = turn.thread_id; openThread(turn.thread_id); }
      const durationSec = Math.max(1, Math.round((Date.now() - sendStartedAtRef.current) / 1000));
      const finalReasoning = reasoningBufRef.current;
      setMessages((prev) => [
        ...prev.map((m) => (m.id === tempId ? { ...m, id: turn.user_message_id } : m)),
        {
          id: turn.assistant_message_id, role: "assistant", content: turn.content,
          tool_calls: turn.tool_calls, linked_doc_id: turn.linked_doc_id, rollback_version_id: turn.rollback_version_id,
          reasoning: finalReasoning || undefined, durationSec,
        },
      ]);
      void refreshRecents();
    } catch (err) {
      if (requestGenRef.current === gen) setErrorText(err instanceof Error ? err.message : "Не удалось получить ответ ассистента.");
    } finally {
      if (requestGenRef.current === gen) resetStreaming();
    }
  }

  function handleNewChat() {
    requestGenRef.current += 1; resetStreaming(); openThread(null); setMessages([]); setAttachments([]); setErrorText(null);
  }

  async function handleDeleteCurrentThread() {
    if (!activeThreadId) return handleNewChat();
    const ok = await confirmDelete("Удалить чат?", "Вы уверены, что хотите удалить этот чат?");
    if (!ok) return;
    try {
      await deleteThread(activeThreadId);
      handleNewChat();
      toast("Чат удалён");
    } catch {
      toast("Не удалось удалить чат", "danger");
    }
  }

  function handleRegenerate() {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (lastUser) void sendPromptText(lastUser.content);
  }

  return {
    activeThreadId, prompt, setPrompt, messages, clients, selectedClientId, setSelectedClientId,
    attachments, removeFile: (id: string) => setAttachments((p) => p.filter((f) => f.id !== id)),
    retryFile: (id: string) => { const item = attachments.find((a) => a.id === id); if (item?.path) void attachSinglePath(item.path, id); },
    attachPaths, errorText, sources, toggleSource: (k: keyof ChatSourcesState) => setSources((p) => ({ ...p, [k]: !p[k] })),
    deepResearch, setDeepResearch, toggleDeepResearch: () => setDeepResearch((v) => !v),
    isSending, streamingText, streamingReasoning, streamingTools, handleAttachFile, handleSend: () => sendPromptText(prompt),
    handleRegenerate, handleNewChat, handleDeleteCurrentThread,
  };
}
