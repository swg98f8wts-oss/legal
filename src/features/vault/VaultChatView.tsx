import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUp, NavArrowRight, Reply, Square, Suitcase, Xmark } from "iconoir-react";
import { CitationText } from "@/features/chat/CitationText";
import { ReasoningTrace } from "@/features/chat/ReasoningTrace";
import { SelectionAskPopover } from "@/features/chat/SelectionAskPopover";
import { formatFileCountRu } from "@/features/vault/vaultConstants";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "@/store/useToastStore";
import type { ChatMessageRecord, ToolTraceItem, VaultRecord } from "@/types/legal";

interface VaultChatViewProps {
  vault: VaultRecord;
  threadId: string | null;
  scopeFileIds: string[];
  onThreadCreated: (threadId: string) => void;
  onBack: () => void;
}

const STARTER_PROMPTS = [
  "Найди все судебные акты и ключевые выводы судов в материалах архива",
  "Какие процессуальные риски и противоречия есть между документами?",
  "Выдели все ключевые даты, суммы и ссылки на доказательства",
];

export function VaultChatView({
  vault,
  threadId,
  scopeFileIds,
  onThreadCreated,
  onBack,
}: VaultChatViewProps) {
  const openLawPeek = useAppStore((s) => s.openLawPeek);
  const openVaultPeek = useAppStore((s) => s.openVaultPeek);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [prompt, setPrompt] = useState("");
  const [quotedText, setQuotedText] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [streamReasoning, setStreamReasoning] = useState("");
  const [streamTools, setStreamTools] = useState<ToolTraceItem[]>([]);
  const activeReqIdRef = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!threadId) { setMessages([]); return; }
    let cancelled = false;
    void ipc.getChatMessages(threadId).then((rows) => { if (!cancelled) setMessages(rows); }).catch(() => {});
    return () => { cancelled = true; };
  }, [threadId]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    void ipc.onVaultChatStream((ev) => {
      if (ev.kind === "done") return;
      if (!activeReqIdRef.current) return;
      if (ev.request_id && ev.request_id !== activeReqIdRef.current) return;
      if (ev.kind === "reset_delta") setStreamText("");
      else if (ev.kind === "delta") setStreamText((s) => s + ev.delta);
      else if (ev.kind === "reasoning") setStreamReasoning((s) => s + ev.delta);
      else if (ev.kind === "tool_call") setStreamTools((arr) => [...arr, ev.tool]);
    }).then((fn) => { unlisten = fn; }).catch(() => {});
    return () => { unlisten?.(); };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, streamText, streamReasoning]);

  async function handleSend(rawText?: string) {
    const baseText = (rawText ?? prompt).trim();
    if (!baseText || streaming) return;
    const activeQuote = rawText ? null : quotedText?.trim() || null;
    const text = activeQuote
      ? `${activeQuote.split(/\r?\n/).map((line) => `> ${line}`).join("\n")}\n\n${baseText}`
      : baseText;
    const reqId = `vault-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    activeReqIdRef.current = reqId;
    setPrompt("");
    setQuotedText(null);
    setStreaming(true);
    setStreamText("");
    setStreamReasoning("");
    setStreamTools([]);

    const tmpId = `tmp-${Date.now()}`;
    const optimisticUser: ChatMessageRecord = {
      id: tmpId,
      thread_id: threadId ?? "pending",
      role: "user",
      content: text,
      tool_calls: [],
      linked_doc_id: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const turn = await ipc.sendVaultChatMessage({
        vault_id: vault.id,
        thread_id: threadId,
        file_ids: scopeFileIds,
        prompt: text,
        request_id: reqId,
      });
      if (!threadId) onThreadCreated(turn.thread_id);
      const updated = await ipc.getChatMessages(turn.thread_id);
      setMessages(updated);
    } catch (e) {
      const rec = e && typeof e === "object" ? (e as { kind?: string; message?: string }) : null;
      if (rec?.kind === "Cancelled") {
        toast("Генерация остановлена");
        setMessages((prev) => prev.filter((m) => m.id !== tmpId));
        setPrompt(baseText);
        if (activeQuote) setQuotedText(activeQuote);
      } else {
        toast(e instanceof Error ? e.message : rec?.message || "Ошибка ответа ИИ по архиву", "danger");
      }
    } finally {
      activeReqIdRef.current = null;
      setStreaming(false);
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

  const scopeCount = scopeFileIds.length > 0 ? scopeFileIds.length : vault.file_count;

  return (
    <div className="mx-auto flex h-full w-full max-w-[920px] flex-col px-8 py-6">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
        <div className="flex items-center gap-1.5 text-[13px] text-[var(--text-muted)]">
          <button type="button" onClick={onBack} className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] px-1.5 py-1 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
            <ArrowLeft width={14} height={14} strokeWidth={1.5} />
            <span>{vault.name}</span>
          </button>
          <NavArrowRight width={13} height={13} strokeWidth={1.5} />
          <span className="font-medium text-[var(--text-primary)]">Чат по архиву</span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px] text-[var(--text-secondary)]">
          <Suitcase width={12} height={12} strokeWidth={1.5} />
          <span>Только файлы архива ({formatFileCountRu(scopeCount)})</span>
        </span>
      </div>

      <div ref={listRef} className="relative min-h-0 flex-1 space-y-6 overflow-y-auto py-6">
        <SelectionAskPopover
          containerRef={listRef}
          onAskSelection={(selected) => {
            setQuotedText(selected);
            inputRef.current?.focus();
          }}
        />
        {messages.length === 0 && !streaming && (
          <div className="mx-auto max-w-[600px] pt-10 text-center">
            <h2 className="font-serif text-[26px] font-normal text-[var(--text-primary)]">
              Задайте вопрос по материалам дела
            </h2>
            <p className="mt-1.5 text-[13px] text-[var(--text-muted)]">
              ИИ анализирует только выбранные документы и ставит кликабельные ссылки на исходные фрагменты
            </p>
            <div className="mt-6 flex flex-col gap-2 text-left">
              {STARTER_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void handleSend(q)}
                  className="cursor-pointer rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2.5 text-[13px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "flex justify-end" : "space-y-2"}>
            {m.role === "user" ? (
              <div className="max-w-[78%] rounded-[12px] bg-[var(--bg-surface)] px-4 py-2.5 text-[14px] text-[var(--text-primary)]">
                {m.content}
              </div>
            ) : (
              <div className="space-y-2" data-assistant-answer="true">
                {(m.tool_calls.length > 0 || Boolean(m.reasoning?.trim())) && (
                  <ReasoningTrace isStreaming={false} tools={m.tool_calls} reasoningText={m.reasoning} />
                )}
                <CitationText text={m.content} onOpenCitation={openLawPeek} onOpenVaultSource={openVaultPeek} />
              </div>
            )}
          </div>
        ))}

        {streaming && (
          <div className="space-y-2">
            <ReasoningTrace isStreaming reasoningText={streamReasoning} tools={streamTools} />
            {streamText && (
              <CitationText text={streamText} onOpenCitation={openLawPeek} onOpenVaultSource={openVaultPeek} />
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); void handleSend(); }}
        className="mt-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5"
      >
        {quotedText && (
          <div className="mb-2 flex items-start justify-between gap-2 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5">
            <div className="flex min-w-0 items-start gap-1.5">
              <Reply width={12} height={12} strokeWidth={1.6} className="mt-0.5 shrink-0 text-[var(--text-muted)]" />
              <div className="line-clamp-2 min-w-0 text-[12px] leading-[1.45] font-normal text-[var(--text-secondary)]">
                «{quotedText}»
              </div>
            </div>
            <button
              type="button"
              onClick={() => setQuotedText(null)}
              aria-label="Убрать цитату"
              className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Xmark width={12} height={12} strokeWidth={1.6} />
            </button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void handleSend(); } }}
            placeholder={quotedText ? "Задайте вопрос по выделенному фрагменту..." : "Спросите по документам архива (Enter — отправить)..."}
            className="max-h-[140px] flex-1 resize-none bg-transparent px-1.5 py-1 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {streaming ? (
            <button
              type="button"
              onClick={handleStop}
              aria-label="Остановить генерацию"
              title="Остановить генерацию"
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[6px] bg-[var(--btn-primary-bg)] px-3 text-[12px] font-medium text-[var(--btn-primary-fg)] hover:opacity-85"
            >
              <Square width={10} height={10} strokeWidth={2} fill="currentColor" />
              <span>Стоп</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!prompt.trim()}
              aria-label="Отправить вопрос по архиву"
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[6px] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] disabled:opacity-40"
            >
              <ArrowUp width={16} height={16} strokeWidth={1.75} />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
