import { CitationText } from "./CitationText";
import { GeneratedDocCard } from "./GeneratedDocCard";
import { ToolCallTrace } from "./ToolCallTrace";
import type { ClientRecord, LawPeekRef, ToolTraceItem } from "@/types/legal";

export interface ChatUiMessage {
  id: string;
  role: "user" | "assistant" | string;
  content: string;
  tool_calls: ToolTraceItem[];
  linked_doc_id: string | null;
  rollback_version_id?: string | null;
}

interface ChatMessageListProps {
  messages: ChatUiMessage[];
  clients: ClientRecord[];
  streamingText: string;
  streamingTools: ToolTraceItem[];
  isSending: boolean;
  onOpenCitation: (ref: LawPeekRef) => void;
  onOpenDocument: (docId: string) => void;
}

export function ChatMessageList({
  messages,
  clients,
  streamingText,
  streamingTools,
  isSending,
  onOpenCitation,
  onOpenDocument,
}: ChatMessageListProps) {
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-7 px-6 pt-6 pb-8">
      {messages.map((msg) => {
        if (msg.role === "user") {
          return (
            <article
              key={msg.id}
              className="rounded-[4px] bg-[var(--bg-surface)] px-4 py-3 text-[15px] leading-[1.55] font-medium text-[var(--text-primary)] whitespace-pre-wrap"
            >
              {msg.content}
            </article>
          );
        }

        return (
          <article key={msg.id} className="bg-[var(--bg-canvas)]">
            <ToolCallTrace tools={msg.tool_calls} />
            <CitationText text={msg.content} onOpenCitation={onOpenCitation} />
            {msg.linked_doc_id && (
              <GeneratedDocCard
                docId={msg.linked_doc_id}
                rollbackVersionId={msg.rollback_version_id}
                clients={clients}
                onOpenDocument={onOpenDocument}
              />
            )}
          </article>
        );
      })}

      {isSending && (
        <article className="bg-[var(--bg-canvas)]">
          <ToolCallTrace tools={streamingTools} />
          {streamingText ? (
            <CitationText
              text={streamingText}
              onOpenCitation={onOpenCitation}
            />
          ) : (
            <div className="text-[14px] font-normal text-[var(--text-muted)]">
              Подготовка ответа...
            </div>
          )}
        </article>
      )}
    </div>
  );
}
