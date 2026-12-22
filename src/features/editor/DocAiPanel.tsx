import { useState, type KeyboardEvent } from "react";
import { ArrowUp, Book, ChatBubbleEmpty, Copy, EditPencil, Search, Xmark } from "iconoir-react";
import { CitationText } from "@/features/chat/CitationText";
import { ipc } from "@/lib/ipc";
import { toast } from "@/store/useToastStore";
import type { LawPeekRef } from "@/types/legal";

interface DocAiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

interface DocAiPanelProps {
  docId: string | null;
  docTitle: string;
  clientId: string | null;
  getDocumentText: () => string;
  selectedText: string;
  onInsertText: (text: string) => void;
  onReplaceSelection: (text: string) => void;
  onOpenCitation: (ref: LawPeekRef) => void;
  onClose: () => void;
}

const QUICK_ACTIONS = [
  { label: "Найти риски", prompt: "Проверь этот документ на юридические риски и ошибки", Icon: Search },
  { label: "Усилить позицию", prompt: "Усиль юридическую аргументацию с опорой на нормы РФ", Icon: EditPencil },
  { label: "Переформулировать", prompt: "Переформулируй этот фрагмент строгим юридическим языком", Icon: ChatBubbleEmpty },
  { label: "Подобрать статьи", prompt: "Подбери применимые статьи кодексов РФ и судебную практику для этого документа", Icon: Book },
] as const;

export function DocAiPanel({
  docId, docTitle, clientId, getDocumentText, selectedText,
  onInsertText, onReplaceSelection, onOpenCitation, onClose,
}: DocAiPanelProps) {
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DocAiMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  async function ask(rawPrompt: string) {
    const q = rawPrompt.trim();
    if (!q || loading) return;
    setInput("");
    setLoading(true);
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", content: q }]);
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
        },
      });
      setThreadId(turn.thread_id);
      setMessages((prev) => [...prev, { id: turn.assistant_message_id, role: "assistant", content: turn.content }]);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Ошибка обращения к ИИ", "danger");
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void ask(input);
    }
  }

  return (
    <aside
      aria-label="ИИ по документу"
      className="anim-panel-right no-print flex h-full w-[380px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)]"
    >
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <ChatBubbleEmpty width={15} height={15} strokeWidth={1.5} className="shrink-0 text-[var(--text-primary)]" />
          <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">ИИ по документу</span>
        </div>
        <button type="button" onClick={onClose} aria-label="Закрыть панель ИИ" className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
          <Xmark width={15} height={15} strokeWidth={1.5} />
        </button>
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
        {messages.length === 0 && (
          <div className="flex flex-wrap gap-1.5">
            {QUICK_ACTIONS.map(({ label, prompt, Icon }) => (
              <button
                key={label}
                type="button"
                disabled={loading}
                onClick={() => void ask(prompt)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Icon width={13} height={13} strokeWidth={1.5} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className="anim-page-enter space-y-1.5">
            <div className={m.role === "user" ? "rounded-[4px] bg-[var(--bg-hover)] px-2.5 py-1.5 text-[13px] font-medium text-[var(--text-primary)]" : "text-[13px] leading-[1.5] whitespace-pre-wrap text-[var(--text-primary)]"}>
              {m.role === "assistant" ? <CitationText text={m.content} onOpenCitation={onOpenCitation} /> : m.content}
            </div>
            {m.role === "assistant" && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button type="button" onClick={() => { onInsertText(m.content); toast("Вставлено в документ"); }} className="h-6 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                  Вставить в текст
                </button>
                {selectedText && (
                  <button type="button" onClick={() => { onReplaceSelection(m.content); toast("Фрагмент заменён"); }} className="h-6 cursor-pointer rounded-[4px] bg-[var(--btn-primary-bg)] px-2 text-[11px] font-medium text-[var(--btn-primary-fg)] hover:opacity-90">
                    Заменить выделенное
                  </button>
                )}
                <button type="button" onClick={() => { void navigator.clipboard.writeText(m.content); toast("Скопировано"); }} aria-label="Копировать ответ" className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                  <Copy width={12} height={12} strokeWidth={1.5} />
                </button>
              </div>
            )}
          </div>
        ))}
        {loading && <div className="text-[12px] text-[var(--text-muted)]">Анализирую документ...</div>}
      </div>

      <div className="shrink-0 border-t border-[var(--border-hairline)] p-3">
        <div className="flex items-end gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2">
          <textarea
            rows={2}
            value={input}
            disabled={loading}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Спросите по этому документу..."
            className="min-w-0 flex-1 resize-none bg-transparent text-[13px] leading-[1.4] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            disabled={loading || !input.trim()}
            onClick={() => void ask(input)}
            aria-label="Спросить ИИ"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[4px] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] hover:opacity-90 disabled:opacity-40"
          >
            <ArrowUp width={14} height={14} strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </aside>
  );
}
