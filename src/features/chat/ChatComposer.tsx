import type { ComponentType, KeyboardEvent, SVGProps } from "react";
import { ArrowUp, Atom, Attachment, Book, Folder, Journal, User, Xmark } from "iconoir-react";
import type { ClientFileRecord, ClientRecord } from "@/types/legal";

export interface ChatSourcesState {
  codes: boolean;
  practice: boolean;
  files: boolean;
}

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled?: boolean;
  clients: ClientRecord[];
  selectedClientId: string | null;
  onSelectClient: (clientId: string | null) => void;
  attachedFiles: ClientFileRecord[];
  onAttachFile: () => void;
  onRemoveFile: (fileId: string) => void;
  attachError?: string | null;
  sources: ChatSourcesState;
  onToggleSource: (key: keyof ChatSourcesState) => void;
  deepResearch: boolean;
  onToggleDeepResearch: () => void;
}

const SOURCE_OPTIONS: Array<{
  key: keyof ChatSourcesState;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}> = [
  { key: "codes", label: "Кодексы", Icon: Book },
  { key: "practice", label: "Практика", Icon: Journal },
  { key: "files", label: "Файлы", Icon: Folder },
];

export function ChatComposer(props: ChatComposerProps) {
  const {
    value, onChange, onSubmit, disabled = false, clients, selectedClientId,
    onSelectClient, attachedFiles, onAttachFile, onRemoveFile, attachError,
    sources, onToggleSource, deepResearch, onToggleDeepResearch,
  } = props;

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && value.trim()) onSubmit();
    }
  }

  return (
    <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus-within:border-[var(--text-secondary)]">
      {attachedFiles.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-3 pt-3">
          {attachedFiles.map((file) => (
            <span
              key={file.id}
              className="anim-pop inline-flex max-w-[240px] items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[12px] font-normal text-[var(--text-secondary)]"
            >
              <span className="truncate">{file.filename}</span>
              <button
                type="button"
                aria-label={`Удалить файл ${file.filename}`}
                onClick={() => onRemoveFile(file.id)}
                className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <Xmark width={12} height={12} strokeWidth={1.5} />
              </button>
            </span>
          ))}
        </div>
      )}

      {attachError && (
        <div role="alert" className="px-3.5 pt-2.5 text-[12px] font-normal text-[var(--status-danger)]">
          {attachError}
        </div>
      )}

      <textarea
        rows={3}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Задайте правовой вопрос или опишите документ..."
        className="w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-[15px] leading-[1.5] font-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onAttachFile}
            disabled={disabled}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-transparent px-2 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-45"
          >
            <Attachment width={14} height={14} strokeWidth={1.5} />
            <span>+ Файл</span>
          </button>

          <div className="inline-flex h-7 items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-transparent px-2 text-[12px] text-[var(--text-secondary)]">
            <User width={14} height={14} strokeWidth={1.5} />
            <select
              aria-label="Доверитель"
              value={selectedClientId ?? ""}
              disabled={disabled}
              onChange={(e) => onSelectClient(e.target.value || null)}
              className="max-w-[140px] cursor-pointer bg-transparent text-[12px] font-normal text-[var(--text-primary)] focus:outline-none"
            >
              <option value="">Без доверителя</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.short_name || c.name}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {SOURCE_OPTIONS.map(({ key, label, Icon }) => {
              const active = sources[key];
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onToggleSource(key)}
                  className={[
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[4px] border px-2 text-[12px]",
                    active
                      ? "border-[var(--text-primary)] bg-[var(--bg-surface)] font-medium text-[var(--text-primary)]"
                      : "border-transparent bg-transparent font-normal text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]",
                  ].join(" ")}
                >
                  <Icon width={13} height={13} strokeWidth={1.5} />
                  <span>{label}</span>
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={deepResearch}
              onClick={onToggleDeepResearch}
              className={[
                "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[4px] border px-2 text-[12px]",
                deepResearch
                  ? "border-[var(--text-primary)] bg-[var(--btn-primary-bg)] font-medium text-[var(--btn-primary-fg)]"
                  : "border-[var(--border-hairline)] bg-transparent font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              <Atom width={13} height={13} strokeWidth={1.5} />
              <span>Глубокое исследование</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          aria-label="Отправить"
          disabled={disabled || !value.trim()}
          onClick={onSubmit}
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] hover:opacity-90 disabled:pointer-events-none disabled:opacity-40"
        >
          <ArrowUp width={15} height={15} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
