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

const SOURCES_STORAGE_KEY = "legal.chat.sources.v1";
const DEFAULT_SOURCES: ChatSourcesState = { codes: true, practice: true, files: true, web: true };

function loadSavedSources(): ChatSourcesState {
  try {
    const raw = window.localStorage.getItem(SOURCES_STORAGE_KEY);
    if (!raw) return DEFAULT_SOURCES;
    const parsed = JSON.parse(raw) as Partial<ChatSourcesState>;
    return {
      codes: typeof parsed.codes === "boolean" ? parsed.codes : true,
      practice: typeof parsed.practice === "boolean" ? parsed.practice : true,
      files: typeof parsed.files === "boolean" ? parsed.files : true,
      web: typeof parsed.web === "boolean" ? parsed.web : true,
    };
  } catch {
    return DEFAULT_SOURCES;
  }
}

function saveSources(next: ChatSourcesState) {
  try {
    window.localStorage.setItem(SOURCES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

function formatError(err: unknown, fallback: string): { text: string; cancelled: boolean } {
  const rec = err && typeof err === "object" ? (err as { kind?: string; message?: string }) : null;
  if (rec?.kind === "Cancelled") return { text: rec.message || "Генерация остановлена", cancelled: true };
  if (rec?.kind === "PdfNoTextLayer") return { text: rec.message || "PDF не содержит текстового слоя.", cancelled: false };
  if (err instanceof Error && err.message.trim()) return { text: err.message, cancelled: false };
  return { text: rec?.message?.trim() || fallback, cancelled: false };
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
  const [attachError, setAttachError] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [quotedText, setQuotedText] = useState<string | null>(null);
  const [sources, setSources] = useState<ChatSourcesState>(loadSavedSources);
  const [deepResearch, setDeepResearch] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [streamingReasoning, setStreamingReasoning] = useState("");
  const [streamingTools, setStreamingTools] = useState<ToolTraceItem[]>([]);

  const skipNextLoadRef = useRef<string | null>(null);
  const requestGenRef = useRef(0);
  const sendingRef = useRef(false);
  const activeRequestIdRef = useRef<string | null>(null);
  const reasoningBufRef = useRef("");
  const sendStartedAtRef = useRef(0);
  const activeThreadRef = useRef<string | null>(activeThreadId);
  const selectedClientRef = useRef<string | null>(selectedClientId);
  activeThreadRef.current = activeThreadId;
  selectedClientRef.current = selectedClientId;

  function resetStreaming() {
    sendingRef.current = false;
    activeRequestIdRef.current = null;
    setIsSending(false);
    setStreamingText("");
    setStreamingReasoning("");
    reasoningBufRef.current = "";
    setStreamingTools([]);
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
        if (p.kind === "done") return;
        if (p.request_id && activeRequestIdRef.current && p.request_id !== activeRequestIdRef.current) return;
        if (!p.request_id && activeThreadRef.current && p.thread_id !== activeThreadRef.current) return;

        if (p.kind === "reset_delta") setStreamingText("");
        else if (p.kind === "delta") setStreamingText((prev) => prev + p.delta);
        else if (p.kind === "reasoning") {
          reasoningBufRef.current += p.delta;
          setStreamingReasoning((prev) => prev + p.delta);
        } else if (p.kind === "tool_call") setStreamingTools((prev) => [...prev, p.tool]);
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
    setChatError(null);
    if (!activeThreadId) return setMessages([]);
    if (typeof ipc.getChatMessages !== "function") return;
    let active = true;
    void ipc.getChatMessages(activeThreadId)
      .then((rows) => active && setMessages(rows.map((r) => ({ ...r, reasoning: r.reasoning || undefined }))))
      .catch(() => {});
    return () => { active = false; };
  }, [activeThreadId]);

  const attachSinglePath = useCallback(async (filePath: string, replaceId?: string) => {
    const name = filePath.split(/[\\/]/).pop() || filePath;
    const tempId = replaceId ?? `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const pending: ChatAttachmentItem = { id: tempId, name, kind: detectAttachmentKind(name), status: "uploading", progress: 45, path: filePath };
    setAttachments((prev) => (replaceId ? prev.map((a) => (a.id === replaceId ? pending : a)) : [...prev, pending]));
    try {
      const record = await ipc.attachClientFile(selectedClientRef.current, filePath);
      setAttachments((prev) => prev.map((a) => (
        a.id === tempId
          ? { id: record.id, name: record.filename, kind: detectAttachmentKind(record.filename), size: formatFileSize(record.size_bytes), status: "ready", path: filePath }
          : a
      )));
    } catch (err) {
      const { text } = formatError(err, "Не удалось прикрепить файл.");
      setAttachError(text);
      setAttachments((prev) => prev.map((a) => (a.id === tempId ? { ...a, status: "error", errorMessage: text } : a)));
    }
  }, []);

  const attachPaths = useCallback(async (paths: string[]) => {
    setAttachError(null);
    for (const p of paths) { if (p) await attachSinglePath(p); }
  }, [attachSinglePath]);

  async function handleAttachFile() {
    setAttachError(null);
    try {
      const selected = await openFileDialog({ multiple: true, filters: [{ name: "Документы", extensions: ["docx", "pdf", "txt", "md"] }] });
      const paths = Array.isArray(selected) ? selected : typeof selected === "string" && selected ? [selected] : [];
      if (paths.length > 0) await attachPaths(paths);
    } catch (err) {
      setAttachError(formatError(err, "Не удалось прикрепить файл.").text);
    }
  }

  async function sendPromptText(rawText: string, isRetry = false, activeQuote?: string | null) {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;
    const cleanQuote = activeQuote?.trim() || null;
    const fullPrompt = cleanQuote
      ? `${cleanQuote.split("\n").map((l) => `> ${l}`).join("\n")}\n\n${trimmed}`
      : trimmed;
    const gen = ++requestGenRef.current;
    const reqId = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    sendingRef.current = true;
    activeRequestIdRef.current = reqId;
    const threadDocId = [...messages].reverse().find((m) => m.linked_doc_id)?.linked_doc_id ?? null;
    const readyFileIds = attachments.filter((a) => a.status === "ready").map((a) => a.id);
    sendStartedAtRef.current = Date.now();
    reasoningBufRef.current = "";
    setPrompt(""); setQuotedText(null); setChatError(null); setLastFailedPrompt(null); setIsSending(true); setStreamingText(""); setStreamingReasoning(""); setStreamingTools([]);

    const tempId = `local-${Date.now()}`;
    if (!isRetry) {
      setMessages((prev) => [...prev, { id: tempId, role: "user", content: fullPrompt, tool_calls: [], linked_doc_id: null }]);
    }
    try {
      const turn = await ipc.sendChatMessage({
        thread_id: activeThreadId,
        prompt: fullPrompt,
        context: {
          client_id: selectedClientId,
          attached_file_ids: sources.files ? readyFileIds : [],
          active_doc_id: threadDocId,
          deep_research: deepResearch,
          use_codes: sources.codes,
          use_practice: sources.practice,
          use_files: sources.files,
          use_web: sources.web,
          allow_web_search: sources.web,
          request_id: reqId,
        },
      });
      if (requestGenRef.current !== gen) return;
      if (turn.thread_id !== activeThreadId) { skipNextLoadRef.current = turn.thread_id; openThread(turn.thread_id); }
      const durationSec = Math.max(1, Math.round((Date.now() - sendStartedAtRef.current) / 1000));
      const finalReasoning = (turn.reasoning?.trim() || reasoningBufRef.current.trim()) || undefined;
      setMessages((prev) => [
        ...prev.map((m) => (m.id === tempId ? { ...m, id: turn.user_message_id } : m)),
        {
          id: turn.assistant_message_id, role: "assistant", content: turn.content,
          tool_calls: turn.tool_calls, linked_doc_id: turn.linked_doc_id, rollback_version_id: turn.rollback_version_id,
          reasoning: finalReasoning, durationSec,
        },
      ]);
      void refreshRecents();
    } catch (err) {
      if (requestGenRef.current !== gen) return;
      const { text, cancelled } = formatError(err, "Не удалось получить ответ ассистента.");
      if (cancelled) {
        toast("Генерация остановлена");
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setPrompt(trimmed);
        if (cleanQuote) setQuotedText(cleanQuote);
      } else {
        setChatError(text);
        setLastFailedPrompt(fullPrompt);
      }
    } finally {
      if (requestGenRef.current === gen) resetStreaming();
    }
  }

  function handleStop() {
    const reqId = activeRequestIdRef.current;
    if (reqId && typeof ipc.cancelChatStream === "function") {
      void ipc.cancelChatStream(reqId).catch(() => {});
    }
  }

  function toggleSource(k: keyof ChatSourcesState) {
    setSources((prev) => {
      const next = { ...prev, [k]: !prev[k] };
      saveSources(next);
      return next;
    });
  }

  function handleNewChat() {
    handleStop();
    requestGenRef.current += 1; resetStreaming(); openThread(null); setMessages([]); setAttachments([]); setQuotedText(null); setAttachError(null); setChatError(null); setLastFailedPrompt(null);
  }

  async function handleDeleteCurrentThread() {
    if (!activeThreadId) return handleNewChat();
    const ok = await confirmDelete("Удалить чат?", "Вы уверены, что хотите удалить этот чат?");
    if (!ok) return;
    try { await deleteThread(activeThreadId); handleNewChat(); toast("Чат удалён"); }
    catch { toast("Не удалось удалить чат", "danger"); }
  }

  return {
    activeThreadId, prompt, setPrompt, messages, clients, selectedClientId, setSelectedClientId,
    attachments, removeFile: (id: string) => setAttachments((p) => p.filter((f) => f.id !== id)),
    retryFile: (id: string) => { const item = attachments.find((a) => a.id === id); if (item?.path) void attachSinglePath(item.path, id); },
    attachPaths, attachError, chatError, quotedText, setQuotedText, clearQuote: () => setQuotedText(null),
    sources, toggleSource,
    deepResearch, setDeepResearch, toggleDeepResearch: () => setDeepResearch((v) => !v),
    isSending, streamingText, streamingReasoning, streamingTools, handleAttachFile,
    handleSend: () => sendPromptText(prompt, false, quotedText),
    handleStop,
    handleRetryFailed: () => { if (lastFailedPrompt) void sendPromptText(lastFailedPrompt, true); },
    handleRegenerate: () => { const lastUser = [...messages].reverse().find((m) => m.role === "user"); if (lastUser) void sendPromptText(lastUser.content); },
    handleNewChat, handleDeleteCurrentThread,
  };
}
