import { useEffect, useRef, useState } from "react";
import { ArrowDown, Check, Copy, Refresh } from "iconoir-react";
import { toast } from "@/store/useToastStore";
import type { ClientRecord, LawPeekRef, ToolTraceItem, VaultPeekRef } from "@/types/legal";
import { CitationText } from "./CitationText";
import { GeneratedDocCard } from "./GeneratedDocCard";
import { ReasoningTrace } from "./ReasoningTrace";
import { SelectionAskPopover } from "./SelectionAskPopover";

function splitUserQuote(content: string): { quote: string | null; body: string } {
  const lines = content.split("\n");
  const quoteLines: string[] = [];
  let idx = 0;
  while (idx < lines.length && lines[idx].startsWith("> ")) {
    quoteLines.push(lines[idx].slice(2));
    idx += 1;
  }
  if (quoteLines.length === 0) return { quote: null, body: content };
  while (idx < lines.length && lines[idx].trim() === "") idx += 1;
  return { quote: quoteLines.join("\n").trim(), body: lines.slice(idx).join("\n") };
}

export interface ChatUiMessage {
  id: string;
  role: "user" | "assistant" | string;
  content: string;
  tool_calls: ToolTraceItem[];
  linked_doc_id: string | null;
  rollback_version_id?: string | null;
  reasoning?: string;
  durationSec?: number;
}

interface ChatMessageListProps {
  messages: ChatUiMessage[];
  clients: ClientRecord[];
  streamingText: string;
  streamingReasoning?: string;
  streamingTools: ToolTraceItem[];
  isSending: boolean;
  onOpenCitation: (ref: LawPeekRef) => void;
  onOpenVaultSource?: (ref: VaultPeekRef) => void;
  onOpenDocument: (docId: string) => void;
  onAskSelection?: (selectedText: string) => void;
  onRegenerate?: () => void;
}

export function ChatMessageList({
  messages,
  clients,
  streamingText,
  streamingReasoning = "",
  streamingTools,
  isSending,
  onOpenCitation,
  onOpenVaultSource,
  onOpenDocument,
  onAskSelection,
  onRegenerate,
}: ChatMessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (nearBottom) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, streamingText, isSending]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 160);
  }

  function scrollToBottom() {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }

  function handleCopy(id: string, text: string) {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    toast("Ответ скопирован");
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
  }

  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant")?.id ?? null;

  return (
    <div ref={scrollRef} onScroll={handleScroll} className="relative min-h-0 flex-1 overflow-y-auto">
      {onAskSelection && (
        <SelectionAskPopover containerRef={scrollRef} onAskSelection={onAskSelection} />
      )}
      <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6 px-6 pt-6 pb-8">
        {messages.map((msg) => {
          if (msg.role === "user") {
            const { quote, body } = splitUserQuote(msg.content);
            return (
              <div key={msg.id} className="anim-page-enter flex justify-end">
                <article className="max-w-[82%] rounded-[18px] rounded-br-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2.5 text-[15px] leading-[1.55] font-normal whitespace-pre-wrap text-[var(--text-primary)]">
                  {quote && (
                    <blockquote className="mb-2 border-l-2 border-[var(--text-muted)] pl-2.5 text-[13px] leading-[1.45] text-[var(--text-secondary)]">
                      {quote}
                    </blockquote>
                  )}
                  <span>{body}</span>
                </article>
              </div>
            );
          }

          const isLast = msg.id === lastAssistantId && !isSending;
          return (
            <article key={msg.id} className="anim-page-enter group flex flex-col items-start">
              <ReasoningTrace tools={msg.tool_calls} reasoningText={msg.reasoning} durationSec={msg.durationSec} />
              <div data-assistant-answer="true" className="w-full">
                <CitationText text={msg.content} onOpenCitation={onOpenCitation} onOpenVaultSource={onOpenVaultSource} />
              </div>
              {msg.linked_doc_id && (
                <div className="w-full">
                  <GeneratedDocCard
                    docId={msg.linked_doc_id}
                    rollbackVersionId={msg.rollback_version_id}
                    clients={clients}
                    onOpenDocument={onOpenDocument}
                  />
                </div>
              )}
              <footer className="mt-2.5 flex items-center gap-1 opacity-75 transition-opacity group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() => handleCopy(msg.id, msg.content)}
                  aria-label="Копировать ответ"
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[6px] px-2 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  {copiedId === msg.id ? <Check width={13} height={13} strokeWidth={1.5} /> : <Copy width={13} height={13} strokeWidth={1.5} />}
                  <span>{copiedId === msg.id ? "Скопировано" : "Копировать"}</span>
                </button>
                {isLast && onRegenerate && (
                  <button
                    type="button"
                    onClick={onRegenerate}
                    aria-label="Повторить ответ"
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[6px] px-2 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Refresh width={13} height={13} strokeWidth={1.5} />
                    <span>Повторить</span>
                  </button>
                )}
              </footer>
            </article>
          );
        })}

        {isSending && (
          <article className="anim-page-enter flex flex-col items-start">
            <ReasoningTrace tools={streamingTools} reasoningText={streamingReasoning} isStreaming />
            {streamingText && (
              <div className="w-full">
                <CitationText text={streamingText} onOpenCitation={onOpenCitation} onOpenVaultSource={onOpenVaultSource} />
              </div>
            )}
          </article>
        )}
      </div>

      {showScrollBtn && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Прокрутить вниз"
          className="anim-pop sticky bottom-3 left-1/2 z-10 inline-flex h-8 w-8 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] shadow-[var(--shadow-popover)] hover:text-[var(--text-primary)]"
        >
          <ArrowDown width={15} height={15} strokeWidth={1.5} />
        </button>
      )}
    </div>
  );
}
