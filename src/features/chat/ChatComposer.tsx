import type { KeyboardEvent } from "react";
import { ArrowUp, Atom, Attachment, Microphone, MicrophoneMute, Square, Upload } from "iconoir-react";
import type { ClientRecord } from "@/types/legal";
import { ChatAttachments, type ChatAttachmentItem } from "./ChatAttachments";
import { ChatSourcesPopover } from "./ChatSourcesPopover";
import { useVoiceInput } from "./useVoiceInput";

export interface ChatSourcesState {
  codes: boolean;
  practice: boolean;
  files: boolean;
  web: boolean;
}

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  disabled?: boolean;
  isDragging?: boolean;
  clients: ClientRecord[];
  selectedClientId: string | null;
  onSelectClient: (clientId: string | null) => void;
  attachments: ChatAttachmentItem[];
  onAttachFile: () => void;
  onRemoveFile: (fileId: string) => void;
  onRetryFile?: (fileId: string) => void;
  attachError?: string | null;
  sources: ChatSourcesState;
  onToggleSource: (key: keyof ChatSourcesState) => void;
  deepResearch: boolean;
  onToggleDeepResearch: () => void;
}

export function ChatComposer(props: ChatComposerProps) {
  const {
    value, onChange, onSubmit, onStop, disabled = false, isDragging = false,
    clients, selectedClientId, onSelectClient, attachments, onAttachFile,
    onRemoveFile, onRetryFile, attachError, sources, onToggleSource,
    deepResearch, onToggleDeepResearch,
  } = props;

  const voice = useVoiceInput((chunk) => {
    const sep = value.trim() ? " " : "";
    onChange(`${value}${sep}${chunk}`);
  });

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && value.trim()) onSubmit();
    }
  }

  return (
    <div
      className={[
        "relative rounded-[16px] border bg-[var(--bg-elevated)] transition-[border-color,box-shadow] duration-[var(--duration-fast)]",
        isDragging
          ? "border-dashed border-[var(--text-primary)] ring-2 ring-[var(--text-primary)]/15"
          : "border-[var(--border-hairline)] focus-within:border-[var(--text-muted)]",
      ].join(" ")}
    >
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-1.5 rounded-[16px] bg-[var(--bg-elevated)]/92 text-[13px] font-medium text-[var(--text-primary)]">
          <Upload width={20} height={20} strokeWidth={1.5} />
          <span>Отпустите файлы (.docx, .pdf, .txt, .md)</span>
        </div>
      )}

      <ChatAttachments items={attachments} onRemove={onRemoveFile} onRetry={onRetryFile} />

      {attachError && (
        <div role="alert" className="px-4 pt-2.5 text-[12px] font-normal text-[var(--status-danger)]">
          {attachError}
        </div>
      )}

      <textarea
        rows={2}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Задайте правовой вопрос или перетащите документы..."
        className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] leading-[1.5] font-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
      />

      <div className="flex flex-nowrap items-center justify-between gap-2 px-3 pt-1 pb-2.5">
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            onClick={onAttachFile}
            disabled={disabled}
            aria-label="Прикрепить файл"
            title="Прикрепить файл (.docx, .pdf, .txt, .md)"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border-0 bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-45"
          >
            <Attachment width={16} height={16} strokeWidth={1.5} />
          </button>

          <ChatSourcesPopover
            clients={clients}
            selectedClientId={selectedClientId}
            onSelectClient={onSelectClient}
            sources={sources}
            onToggleSource={onToggleSource}
            disabled={disabled}
          />

          <button
            type="button"
            aria-pressed={deepResearch}
            onClick={onToggleDeepResearch}
            className={[
              "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 text-[12px] whitespace-nowrap transition-colors",
              deepResearch
                ? "bg-[var(--btn-primary-bg)] font-medium text-[var(--btn-primary-fg)]"
                : "bg-transparent font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            <Atom
              width={14}
              height={14}
              strokeWidth={1.5}
              className={deepResearch ? "" : "text-rose-600 dark:text-rose-400"}
            />
            <span>Глубокое исследование</span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={voice.recording ? "Остановить диктовку" : "Диктовка голосом"}
            title={voice.recording ? "Остановить диктовку" : "Диктовка голосом (RU)"}
            disabled={disabled}
            onClick={voice.toggle}
            className={[
              "inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 transition-colors disabled:opacity-40",
              voice.recording
                ? "animate-pulse bg-red-500/15 text-red-600 dark:text-red-400"
                : "bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            {voice.recording ? (
              <MicrophoneMute width={16} height={16} strokeWidth={1.6} />
            ) : (
              <Microphone width={16} height={16} strokeWidth={1.6} />
            )}
          </button>

          {disabled && onStop ? (
            <button
              type="button"
              aria-label="Остановить генерацию"
              title="Остановить генерацию"
              onClick={onStop}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] transition-opacity hover:opacity-85"
            >
              <Square width={12} height={12} strokeWidth={2} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Отправить"
              disabled={disabled || !value.trim()}
              onClick={() => { voice.stop(); onSubmit(); }}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-35"
            >
              <ArrowUp width={16} height={16} strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
