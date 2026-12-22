import { Folder, MediaImage, Page, Refresh, Xmark } from "iconoir-react";

export type AttachmentKind = "document" | "file" | "image" | "pdf";

export interface ChatAttachmentItem {
  id: string;
  name: string;
  kind?: AttachmentKind;
  size?: string;
  progress?: number;
  status?: "ready" | "uploading" | "error";
  errorMessage?: string;
  path?: string;
  url?: string;
}

export function detectAttachmentKind(name: string): AttachmentKind {
  const low = name.toLowerCase();
  if (/\.pdf$/.test(low)) return "pdf";
  if (/\.(docx?|txt|md|rtf)$/.test(low)) return "document";
  if (/\.(png|jpe?g|webp|gif)$/.test(low)) return "image";
  return "file";
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

const BADGE_COLORS: Record<AttachmentKind, string> = {
  image: "bg-violet-500/12 text-violet-600 dark:text-violet-400",
  document: "bg-blue-500/12 text-blue-600 dark:text-blue-400",
  pdf: "bg-red-500/12 text-red-600 dark:text-red-400",
  file: "bg-amber-500/12 text-amber-700 dark:text-amber-400",
};

function AttachmentPreview({ item }: { item: ChatAttachmentItem }) {
  if (item.kind === "image" && item.url) {
    return (
      <img
        alt=""
        src={item.url}
        width={40}
        height={40}
        className="h-10 w-10 shrink-0 rounded-[8px] object-cover"
      />
    );
  }
  const kind = item.kind ?? detectAttachmentKind(item.name);
  const Icon = kind === "image" ? MediaImage : kind === "document" || kind === "pdf" ? Page : Folder;
  return (
    <span
      aria-hidden="true"
      className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[8px] ${BADGE_COLORS[kind]}`}
    >
      <Icon width={16} height={16} strokeWidth={1.5} />
      {kind === "pdf" && (
        <span className="text-[8px] leading-none font-medium tracking-wide">PDF</span>
      )}
    </span>
  );
}

interface ChatAttachmentsProps {
  items: ChatAttachmentItem[];
  onRemove?: (id: string) => void;
  onRetry?: (id: string) => void;
}

export function ChatAttachments({ items, onRemove, onRetry }: ChatAttachmentsProps) {
  if (items.length === 0) return null;

  return (
    <ul
      aria-label="Прикреплённые файлы"
      className="grid grid-cols-1 gap-2 px-3 pt-3 sm:grid-cols-2"
    >
      {items.map((item) => {
        const status = item.status ?? "ready";
        const subtitle =
          status === "uploading"
            ? `Загрузка ${item.progress ?? 40}%`
            : status === "error"
              ? item.errorMessage || "Ошибка загрузки"
              : item.size || "Готов к анализу";

        return (
          <li
            key={item.id}
            className="anim-pop relative flex min-w-0 items-center gap-2.5 overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5"
          >
            <AttachmentPreview item={item} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] leading-[1.3] font-medium text-[var(--text-primary)]">
                {item.name}
              </div>
              <div
                className={[
                  "mt-0.5 truncate text-[11px] leading-[1.3] font-normal",
                  status === "error" ? "text-[var(--status-danger)]" : "text-[var(--text-muted)]",
                ].join(" ")}
              >
                {subtitle}
              </div>
            </div>

            {status === "error" && onRetry && (
              <button
                type="button"
                aria-label={`Повторить загрузку ${item.name}`}
                onClick={() => onRetry(item.id)}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Refresh width={13} height={13} strokeWidth={1.5} />
              </button>
            )}
            {onRemove && (
              <button
                type="button"
                aria-label={`Удалить файл ${item.name}`}
                onClick={() => onRemove(item.id)}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Xmark width={13} height={13} strokeWidth={1.5} />
              </button>
            )}

            {status === "uploading" && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--bg-hover)]">
                <span
                  className="block h-full origin-left bg-[var(--text-primary)] transition-transform duration-300 ease-linear"
                  style={{ transform: `scaleX(${Math.max(0.1, (item.progress ?? 40) / 100)})` }}
                />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
