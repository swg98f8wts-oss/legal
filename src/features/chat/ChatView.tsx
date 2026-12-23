import { useEffect, useRef } from "react";
import { Plus, Refresh, Trash, WarningTriangle } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { useAppStore } from "@/store/useAppStore";
import { ChatComposer } from "./ChatComposer";
import { ChatEmptyState } from "./ChatEmptyState";
import { ChatMessageList } from "./ChatMessageList";
import { useChatDrop } from "./useChatDrop";
import { useChatSession } from "./useChatSession";

export function ChatView() {
  const openDocument = useAppStore((s) => s.openDocument);
  const openLawPeek = useAppStore((s) => s.openLawPeek);
  const openVaultPeek = useAppStore((s) => s.openVaultPeek);
  const pendingChatPrompt = useAppStore((s) => s.pendingChatPrompt);
  const consumePendingChatPrompt = useAppStore((s) => s.consumePendingChatPrompt);
  const session = useChatSession();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { isDragging, setIsDragging } = useChatDrop((paths) => void session.attachPaths(paths));

  function handleAskSelection(selectedText: string) {
    session.setQuotedText(selectedText);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }

  useEffect(() => {
    if (!pendingChatPrompt) return;
    const text = consumePendingChatPrompt();
    if (text) session.setPrompt(text);
  }, [pendingChatPrompt, consumePendingChatPrompt, session.setPrompt]);

  const composer = (
    <ChatComposer
      value={session.prompt}
      onChange={session.setPrompt}
      onSubmit={() => void session.handleSend()}
      onStop={session.handleStop}
      disabled={session.isSending}
      isDragging={isDragging}
      clients={session.clients}
      selectedClientId={session.selectedClientId}
      onSelectClient={session.setSelectedClientId}
      attachments={session.attachments}
      onAttachFile={() => void session.handleAttachFile()}
      onRemoveFile={session.removeFile}
      onRetryFile={session.retryFile}
      attachError={session.attachError}
      quotedText={session.quotedText}
      onClearQuote={session.clearQuote}
      textareaRef={textareaRef}
      sources={session.sources}
      onToggleSource={session.toggleSource}
      deepResearch={session.deepResearch}
      onToggleDeepResearch={session.toggleDeepResearch}
    />
  );

  const dropHandlers = {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); },
    onDragLeave: (e: React.DragEvent) => {
      if (e.currentTarget === e.target) setIsDragging(false);
    },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); },
  };

  if (session.messages.length === 0 && !session.isSending) {
    return (
      <div className="h-full" {...dropHandlers}>
        <ChatEmptyState
          composer={composer}
          onSelectPrompt={(text, deep) => {
            if (deep) session.setDeepResearch(true);
            session.setPrompt(deep ? "Глубокое исследование: " : text);
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)]" {...dropHandlers}>
      <header className="flex h-11 shrink-0 items-center justify-end gap-1.5 border-b border-[var(--border-hairline)] px-6">
        {session.activeThreadId && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void session.handleDeleteCurrentThread()}
            aria-label="Удалить текущий чат"
          >
            <Trash width={14} height={14} strokeWidth={1.5} />
            <span>Удалить</span>
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={session.handleNewChat}>
          <Plus width={14} height={14} strokeWidth={1.5} />
          <span>Новый чат</span>
        </Button>
      </header>

      <ChatMessageList
        messages={session.messages}
        clients={session.clients}
        streamingText={session.streamingText}
        streamingReasoning={session.streamingReasoning}
        streamingTools={session.streamingTools}
        isSending={session.isSending}
        onOpenCitation={openLawPeek}
        onOpenVaultSource={openVaultPeek}
        onOpenDocument={openDocument}
        onAskSelection={handleAskSelection}
        onRegenerate={session.handleRegenerate}
      />

      <div className="shrink-0 bg-[var(--bg-canvas)] px-6 pt-2 pb-5">
        <div className="mx-auto w-full max-w-[760px]">
          {session.chatError && (
            <div
              role="alert"
              className="mb-2.5 flex items-center justify-between gap-3 rounded-[8px] border border-[var(--status-danger)]/35 bg-[var(--bg-surface)] px-3.5 py-2 text-[13px] text-[var(--status-danger)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <WarningTriangle width={15} height={15} strokeWidth={1.5} className="shrink-0" />
                <span className="min-w-0 break-words">{session.chatError}</span>
              </span>
              <button
                type="button"
                onClick={session.handleRetryFailed}
                aria-label="Повторить запрос"
                className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <Refresh width={12} height={12} strokeWidth={1.5} />
                <span>Повторить</span>
              </button>
            </div>
          )}
          {composer}
        </div>
      </div>
    </div>
  );
}
