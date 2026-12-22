import { useEffect } from "react";
import { Plus } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { useAppStore } from "@/store/useAppStore";
import { ChatComposer } from "./ChatComposer";
import { ChatEmptyState } from "./ChatEmptyState";
import { ChatMessageList } from "./ChatMessageList";
import { useChatSession } from "./useChatSession";

export function ChatView() {
  const openDocument = useAppStore((s) => s.openDocument);
  const openLawPeek = useAppStore((s) => s.openLawPeek);
  const pendingChatPrompt = useAppStore((s) => s.pendingChatPrompt);
  const consumePendingChatPrompt = useAppStore((s) => s.consumePendingChatPrompt);
  const session = useChatSession();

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
      disabled={session.isSending}
      clients={session.clients}
      selectedClientId={session.selectedClientId}
      onSelectClient={session.setSelectedClientId}
      attachedFiles={session.attachedFiles}
      onAttachFile={() => void session.handleAttachFile()}
      onRemoveFile={session.removeFile}
      attachError={session.errorText}
      sources={session.sources}
      onToggleSource={session.toggleSource}
      deepResearch={session.deepResearch}
      onToggleDeepResearch={session.toggleDeepResearch}
    />
  );

  if (session.messages.length === 0 && !session.isSending) {
    return (
      <ChatEmptyState
        composer={composer}
        onSelectPrompt={(text, deep) => {
          if (deep) session.setDeepResearch(true);
          session.setPrompt(deep ? "Глубокое исследование: " : text);
        }}
      />
    );
  }

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
      <header className="flex h-12 shrink-0 items-center justify-end border-b border-[var(--border-hairline)] px-6">
        <Button variant="ghost" size="sm" onClick={session.handleNewChat}>
          <Plus width={14} height={14} strokeWidth={1.5} />
          <span>Новый чат</span>
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <ChatMessageList
          messages={session.messages}
          clients={session.clients}
          streamingText={session.streamingText}
          streamingTools={session.streamingTools}
          isSending={session.isSending}
          onOpenCitation={openLawPeek}
          onOpenDocument={openDocument}
        />
      </div>

      <div className="shrink-0 bg-[var(--bg-canvas)] px-6 pt-2 pb-5">
        <div className="mx-auto w-full max-w-[720px]">{composer}</div>
      </div>
    </div>
  );
}
