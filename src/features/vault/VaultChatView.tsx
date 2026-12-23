import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUp, NavArrowRight, Square, Suitcase } from "iconoir-react";
import { CitationText } from "@/features/chat/CitationText";
import { ReasoningTrace } from "@/features/chat/ReasoningTrace";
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
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [streamReasoning, setStreamReasoning] = useState("");
  const [streamTools, setStreamTools] = useState<ToolTraceItem[]>([]);
  const activeReqIdRef = useRef<string | null>(null);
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
    const text = (rawText ?? prompt).trim();
    if (!text || streaming) return;
    const reqId = `vault-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    activeReqIdRef.current = reqId;
    setPrompt("");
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
        setPrompt(text);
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

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto py-6">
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
              <div className="space-y-2">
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
        className="mt-2 flex items-end gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5"
      >
        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void handleSend(); } }}
          placeholder="Спросите по документам архива (Enter — отправить)..."
          className="max-h-[140px] flex-1 resize-none bg-transparent px-1.5 py-1 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
        {streaming ? (
          <button
            type="button"
            onClick={handleStop}
            aria-label="Остановить генерацию"
            title="Остановить генерацию"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[6px] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] hover:opacity-85"
          >
            <Square width={12} height={12} strokeWidth={2} fill="currentColor" />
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
      </form>
    </div>
  );
}
