import { useEffect, useRef, useState } from "react";
import { Bookmark, BookmarkSolid, Copy, Page, Xmark } from "iconoir-react";
import { getCategoryMeta } from "@/features/vault/vaultConstants";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "@/store/useToastStore";
import type { VaultFileDetail } from "@/types/legal";

function highlightQuoteInText(text: string, quote?: string) {
  const q = quote?.trim();
  if (!q || q.length < 6) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-[2px] bg-[var(--highlight-clause)] px-0.5 text-[var(--text-primary)]">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export function VaultSourcePeekPanel() {
  const vaultPeek = useAppStore((s) => s.vaultPeek);
  const closeVaultPeek = useAppStore((s) => s.closeVaultPeek);
  const [detail, setDetail] = useState<VaultFileDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState("");
  const activeChunkRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!vaultPeek) return;
    let cancelled = false;
    setLoading(true);
    void ipc
      .getVaultFileDetail(vaultPeek.fileId)
      .then((res) => {
        if (cancelled) return;
        setDetail(res);
        setNote(res.file.review_note || "");
      })
      .catch((e) => {
        if (!cancelled) toast(e instanceof Error ? e.message : "Не удалось открыть документ", "danger");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [vaultPeek?.fileId]);

  useEffect(() => {
    if (!detail || !vaultPeek?.chunkId) return;
    const t = window.setTimeout(() => {
      activeChunkRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
    return () => window.clearTimeout(t);
  }, [detail, vaultPeek?.chunkId]);

  useEffect(() => {
    if (!vaultPeek) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeVaultPeek(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [vaultPeek, closeVaultPeek]);

  if (!vaultPeek) return null;

  async function toggleReview() {
    if (!detail) return;
    try {
      const updated = await ipc.updateVaultFileMeta({
        file_id: detail.file.id,
        needs_review: !detail.file.needs_review,
        review_note: note,
      });
      setDetail({ ...detail, file: updated });
      toast(updated.needs_review ? "Документ отмечен на проверку" : "Отметка «На проверке» снята");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Ошибка сохранения", "danger");
    }
  }

  async function saveNote() {
    if (!detail) return;
    try {
      const updated = await ipc.updateVaultFileMeta({ file_id: detail.file.id, review_note: note });
      setDetail({ ...detail, file: updated });
      toast("Заметка сохранена");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Ошибка сохранения заметки", "danger");
    }
  }

  function copyCitedChunk() {
    if (!detail) return;
    const target = detail.chunks.find((c) => c.id === vaultPeek?.chunkId) ?? detail.chunks[0];
    if (!target) return;
    const text = `«${target.content}» (${detail.file.filename}, ${target.location_label})`;
    void navigator.clipboard.writeText(text).then(() => toast("Цитата скопирована"));
  }

  const cat = detail ? getCategoryMeta(detail.file.doc_category) : null;

  return (
    <aside
      aria-label="Оригинал документа"
      className="no-print anim-slide-right flex h-full w-[400px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
    >
      <div className="flex items-start justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <Page width={12} height={12} strokeWidth={1.5} />
            <span>Оригинал документа</span>
            {cat && <span className="truncate">({cat.label})</span>}
          </div>
          <h2 className="mt-0.5 truncate text-[14px] font-medium text-[var(--text-primary)]">
            {detail?.file.filename || vaultPeek.label || "Загрузка..."}
          </h2>
        </div>
        <button
          type="button"
          onClick={closeVaultPeek}
          aria-label="Закрыть панель документа"
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <Xmark width={15} height={15} strokeWidth={1.5} />
        </button>
      </div>

      {detail && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/50 px-4 py-2">
          <button
            type="button"
            onClick={() => void toggleReview()}
            className={[
              "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[4px] border px-2.5 text-[12px] font-medium",
              detail.file.needs_review
                ? "border-amber-600/40 bg-amber-500/15 text-amber-700 dark:text-amber-400"
                : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            {detail.file.needs_review ? <BookmarkSolid width={13} height={13} /> : <Bookmark width={13} height={13} strokeWidth={1.5} />}
            <span>{detail.file.needs_review ? "На проверке" : "Пометить на проверку"}</span>
          </button>
          <button
            type="button"
            onClick={copyCitedChunk}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Copy width={13} height={13} strokeWidth={1.5} />
            <span>Копировать цитату</span>
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {loading ? (
          <div className="text-[13px] text-[var(--text-muted)]">Загрузка текста документа...</div>
        ) : !detail || detail.chunks.length === 0 ? (
          <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-[13px] text-[var(--text-muted)]">
            {detail?.file.ocr_status === "needs_ocr"
              ? "Этот файл является сканом без текстового слоя. Нажмите «OCR» в таблице архива, чтобы распознать текст."
              : "Текстовые фрагменты в файле не найдены."}
          </div>
        ) : (
          detail.chunks.map((ch) => {
            const isTarget = vaultPeek.chunkId === ch.id;
            return (
              <div
                key={ch.id}
                ref={isTarget ? activeChunkRef : undefined}
                data-highlighted={isTarget ? "true" : undefined}
                className={[
                  "rounded-[6px] border p-3 transition-colors",
                  isTarget
                    ? "border-[var(--text-secondary)] bg-[var(--highlight-clause)]/65"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)]",
                ].join(" ")}
              >
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
                  <span>{ch.location_label}</span>
                  {isTarget && <span className="text-[var(--text-primary)]">Источник цитаты</span>}
                </div>
                <p className="whitespace-pre-wrap text-[13px] leading-[1.6] text-[var(--text-primary)]">
                  {isTarget ? highlightQuoteInText(ch.content, vaultPeek.quote) : ch.content}
                </p>
              </div>
            );
          })
        )}
      </div>

      {detail && (
        <div className="border-t border-[var(--border-hairline)] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => void saveNote()}
              placeholder="Заметка юриста по документу..."
              className="h-8 flex-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>
        </div>
      )}
    </aside>
  );
}
