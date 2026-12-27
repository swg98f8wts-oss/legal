import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, Check, Copy, EditPencil, Globe, Plus, Search, Sparks, Square, Undo, Xmark } from "iconoir-react";
import { CitationText } from "@/features/chat/CitationText";
import { ReasoningTrace } from "@/features/chat/ReasoningTrace";
import { ipc } from "@/lib/ipc";
import { toast } from "@/store/useToastStore";
import type { DocEditAction, LawPeekRef, TipTapDocJson, ToolTraceItem } from "@/types/legal";

interface DocAiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning?: string;
  toolCalls?: ToolTraceItem[];
  editSummary?: string;
  undoSnapshot?: TipTapDocJson | null;
  rollbackVersionId?: string | null;
  undone?: boolean;
}

interface DocAiPanelProps {
  docId: string | null;
  docTitle: string;
  clientId: string | null;
  getDocumentText: () => string;
  selectedText: string;
  onApplyAgentEdit: (edit: DocEditAction) => TipTapDocJson | null;
  onRestoreSnapshot: (snapshot: TipTapDocJson) => void;
  onReloadDoc: () => void;
  onInsertText: (text: string) => void;
  onReplaceSelection: (text: string) => void;
  onOpenCitation: (ref: LawPeekRef) => void;
  onClose: () => void;
}

const QUICK_ACTIONS = [
  { label: "Добавить досудебный порядок", prompt: "Добавь раздел о досудебном порядке и подсудности", Icon: Plus },
  { label: "Добавить форс-мажор", prompt: "Добавь раздел форс-мажор по ст. 401 ГК РФ", Icon: Plus },
  { label: "Усилить фрагмент", prompt: "Усиль юридическую формулировку с опорой на нормы РФ", Icon: EditPencil },
  { label: "Найти риски", prompt: "Проверь этот документ на юридические риски и ошибки", Icon: Search },
] as const;

export function DocAiPanel({
  docId, docTitle, clientId, getDocumentText, selectedText,
  onApplyAgentEdit, onRestoreSnapshot, onReloadDoc,
  onInsertText, onReplaceSelection, onOpenCitation, onClose,
}: DocAiPanelProps) {
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DocAiMessage[]>([]);
  const [input, setInput] = useState("");
  const [useWeb, setUseWeb] = useState(true);
  const [loading, setLoading] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [streamReasoning, setStreamReasoning] = useState("");
  const [streamTools, setStreamTools] = useState<ToolTraceItem[]>([]);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const activeReqIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof ipc.onChatStream !== "function") return;
    let active = true;
    let unlisten: (() => void) | null = null;
    void ipc.onChatStream((ev) => {
      if (!active || !activeReqIdRef.current) return;
      if (ev.kind === "done") return;
      if (ev.request_id !== activeReqIdRef.current) return;
      if (ev.kind === "reset_delta") setStreamText("");
      else if (ev.kind === "delta") setStreamText((p) => p + ev.delta);
      else if (ev.kind === "reasoning") setStreamReasoning((p) => p + ev.delta);
      else if (ev.kind === "tool_call") setStreamTools((p) => [...p, ev.tool]);
    }).then((fn) => (active ? (unlisten = fn) : fn())).catch(() => {});
    return () => { active = false; unlisten?.(); };
  }, []);

  async function ask(rawPrompt: string, isRetry = false) {
    const q = rawPrompt.trim();
    if (!q || loading) return;
    const reqId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    activeReqIdRef.current = reqId;
    setInput("");
    setPanelError(null);
    setLastFailedPrompt(null);
    setLoading(true);
    setStreamText("");
    setStreamReasoning("");
    setStreamTools([]);
    const userTmpId = `u-${Date.now()}`;
    if (!isRetry) {
      setMessages((prev) => [...prev, { id: userTmpId, role: "user", content: q }]);
    }

    try {
      const turn = await ipc.sendChatMessage({
        thread_id: threadId,
        prompt: q,
        context: {
          client_id: clientId || null,
          attached_file_ids: [],
          active_doc_id: docId,
          document_text: getDocumentText(),
          selected_text: selectedText || null,
          use_codes: true,
          use_practice: true,
          use_files: true,
          use_web: useWeb,
          request_id: reqId,
        },
      });
      setThreadId(turn.thread_id);

      let undoSnapshot: TipTapDocJson | null = null;
      let rollbackVersionId: string | null = null;
      let editSummary: string | undefined;
      if (turn.doc_edit) {
        undoSnapshot = onApplyAgentEdit(turn.doc_edit);
        editSummary = turn.doc_edit.summary;
        toast(`Агент: ${turn.doc_edit.summary}`);
      } else if (docId && turn.linked_doc_id === docId) {
        onReloadDoc();
        rollbackVersionId = turn.rollback_version_id ?? null;
        editSummary = "Документ обновлён Агентом";
        toast("Документ обновлён Агентом");
      }

      setMessages((prev) => [
        ...prev,
        {
          id: turn.assistant_message_id,
          role: "assistant",
          content: turn.content,
          reasoning: turn.reasoning || undefined,
          toolCalls: turn.tool_calls,
          editSummary,
          undoSnapshot,
          rollbackVersionId,
        },
      ]);
    } catch (err) {
      const rec = err && typeof err === "object" ? (err as { kind?: string; message?: string }) : null;
      if (rec?.kind === "Cancelled") {
        toast("Генерация остановлена");
        if (!isRetry) setMessages((prev) => prev.filter((m) => m.id !== userTmpId));
        setInput(q);
      } else {
        const msg = err instanceof Error ? err.message : rec?.message || "Ошибка обращения к Агенту";
        setPanelError(msg);
        setLastFailedPrompt(q);
        toast(msg, "danger");
      }
    } finally {
      activeReqIdRef.current = null;
      setLoading(false);
      setStreamText("");
      setStreamReasoning("");
      setStreamTools([]);
    }
  }

  function handleStop() {
    const reqId = activeReqIdRef.current;
    if (reqId && typeof ipc.cancelChatStream === "function") {
      void ipc.cancelChatStream(reqId).catch(() => {});
    }
  }

  async function handleUndo(m: DocAiMessage) {
    if (m.undoSnapshot) {
      onRestoreSnapshot(m.undoSnapshot);
      setMessages((prev) => prev.map((row) => (row.id === m.id ? { ...row, undone: true } : row)));
      toast("Правка Агента отменена");
      return;
    }
    if (docId && m.rollbackVersionId) {
      try {
        await ipc.restoreDocumentVersion(docId, m.rollbackVersionId);
        onReloadDoc();
        setMessages((prev) => prev.map((row) => (row.id === m.id ? { ...row, undone: true } : row)));
        toast("Правка Агента отменена");
      } catch {
        toast("Не удалось откатить версию документа", "danger");
      }
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void ask(input); }
  }

  return (
    <aside aria-label="Агент" className="anim-panel-right no-print flex h-full w-[370px] max-w-[42vw] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <Sparks width={15} height={15} strokeWidth={1.5} className="shrink-0 text-[var(--text-primary)]" />
          <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">Агент</span>
          <span className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
            Правки в текст
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={useWeb}
            title={useWeb ? "Веб-поиск включён" : "Веб-поиск отключён"}
            onClick={() => setUseWeb((v) => !v)}
            className={[
              "inline-flex h-7 cursor-pointer items-center gap-1 rounded-[4px] border px-2 text-[11px] transition-colors",
              useWeb
                ? "border-[var(--text-primary)] bg-[var(--btn-primary-bg)] font-medium text-[var(--btn-primary-fg)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            <Globe width={12} height={12} strokeWidth={1.5} />
            <span>Сеть</span>
          </button>
          <button type="button" onClick={onClose} aria-label="Закрыть панель Агента" className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
            <Xmark width={15} height={15} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      <div className="border-b border-[var(--border-hairline)] px-3.5 py-2 text-[12px] text-[var(--text-muted)]">
        <div className="truncate text-[var(--text-secondary)]">{docTitle || "Текущий документ"}</div>
        {selectedText && (
          <div className="mt-1 truncate rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)]">
            Выделено: «{selectedText.slice(0, 70)}»
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {messages.length === 0 && !loading && (
          <div className="flex flex-wrap gap-1.5">
            {QUICK_ACTIONS.map(({ label, prompt, Icon }) => (
              <button key={label} type="button" disabled={loading} onClick={() => void ask(prompt)} className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                <Icon width={13} height={13} strokeWidth={1.5} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className="anim-page-enter space-y-1.5">
            {m.role === "assistant" && (m.toolCalls?.length || m.reasoning) && (
              <ReasoningTrace tools={m.toolCalls ?? []} reasoningText={m.reasoning} />
            )}
            <div className={m.role === "user" ? "ml-auto max-w-[90%] rounded-[12px] rounded-br-[4px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-3 py-1.5 text-[13px] text-[var(--text-primary)]" : "text-[13px] leading-[1.5] text-[var(--text-primary)]"}>
              {m.role === "assistant" ? <CitationText text={m.content} onOpenCitation={onOpenCitation} /> : m.content}
            </div>
            {m.editSummary && (
              <div className="flex items-center justify-between gap-2 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <Check width={12} height={12} strokeWidth={1.8} />
                  <span>{m.undone ? "Правка отменена" : m.editSummary}</span>
                </span>
                {(m.undoSnapshot || m.rollbackVersionId) && !m.undone && (
                  <button type="button" onClick={() => void handleUndo(m)} className="inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
                    <Undo width={11} height={11} strokeWidth={1.5} />
                    <span>Отменить</span>
                  </button>
                )}
              </div>
            )}
            {m.role === "assistant" && !m.editSummary && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button type="button" onClick={() => { onInsertText(m.content); toast("Вставлено в документ"); }} className="h-6 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                  Вставить в текст
                </button>
                {selectedText && (
                  <button type="button" onClick={() => { onReplaceSelection(m.content); toast("Фрагмент заменён"); }} className="h-6 cursor-pointer rounded-[4px] bg-[var(--btn-primary-bg)] px-2 text-[11px] font-medium text-[var(--btn-primary-fg)] hover:opacity-90">
                    Заменить выделенное
                  </button>
                )}
                <button type="button" onClick={() => { void navigator.clipboard?.writeText(m.content); toast("Скопировано"); }} aria-label="Копировать ответ" className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                  <Copy width={12} height={12} strokeWidth={1.5} />
                </button>
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="space-y-1.5">
            <ReasoningTrace tools={streamTools} reasoningText={streamReasoning} isStreaming />
            {streamText && (
              <div className="text-[13px] leading-[1.5] text-[var(--text-primary)]">
                <CitationText text={streamText} onOpenCitation={onOpenCitation} />
              </div>
            )}
          </div>
        )}

        {panelError && !loading && (
          <div role="alert" className="rounded-[6px] border border-[var(--status-danger)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[12px] text-[var(--status-danger)]">
            <div>{panelError}</div>
            {lastFailedPrompt && (
              <button
                type="button"
                onClick={() => void ask(lastFailedPrompt, true)}
                className="mt-1.5 h-6 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Повторить запрос
              </button>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-[var(--border-hairline)] p-3">
        <div className="flex items-end gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2">
          <textarea rows={2} value={input} disabled={loading} onChange={(e) => setInput(e.target.value)} onKeyDown={handleKeyDown} placeholder="Попросите Агента внести правку или задайте вопрос..." className="min-w-0 flex-1 resize-none bg-transparent text-[13px] leading-[1.4] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none" />
          {loading ? (
            <button type="button" onClick={handleStop} aria-label="Остановить генерацию" title="Остановить генерацию" className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] hover:opacity-85">
              <Square width={10} height={10} strokeWidth={2} fill="currentColor" />
            </button>
          ) : (
            <button type="button" disabled={!input.trim()} onClick={() => void ask(input)} aria-label="Отправить Агенту" className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] hover:opacity-90 disabled:opacity-40">
              <ArrowUp width={14} height={14} strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
