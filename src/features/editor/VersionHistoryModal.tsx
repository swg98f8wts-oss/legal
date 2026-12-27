import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Clock, Undo, Xmark } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { ipc } from "@/lib/ipc";
import { toast } from "@/store/useToastStore";
import type { DocumentRecord, DocumentVersionRecord } from "@/types/legal";

interface VersionHistoryModalProps {
  docId: string | null;
  onRestored: (doc: DocumentRecord) => void;
  onClose: () => void;
}

function formatSourceLabel(source: string): string {
  const s = source.trim().toLowerCase();
  if (s === "agent" || s === "ai") return "Снимок до правки Агента";
  if (s === "restore") return "Снимок перед восстановлением";
  if (s === "user" || s === "autosave" || s === "manual") return "Автосохранение";
  return source || "Снимок документа";
}

function formatDateRu(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function VersionHistoryModal({ docId, onRestored, onClose }: VersionHistoryModalProps) {
  const [versions, setVersions] = useState<DocumentVersionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!docId) {
      setVersions([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    void ipc.listDocumentVersions(docId)
      .then((list) => { if (active) setVersions(list); })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Не удалось загрузить историю версий");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [docId]);

  async function handleRestore(versionId: string) {
    if (!docId || restoringId) return;
    setRestoringId(versionId);
    setError(null);
    try {
      const restored = await ipc.restoreDocumentVersion(docId, versionId);
      onRestored(restored);
      toast("Версия документа восстановлена");
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Не удалось восстановить версию";
      setError(msg);
      toast(msg, "danger");
    } finally {
      setRestoringId(null);
    }
  }

  const dialog = (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label="История версий документа"
        onMouseDown={(e) => e.stopPropagation()}
        className="anim-pop flex max-h-[75vh] w-full max-w-[480px] flex-col rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
          <div className="flex items-center gap-2 text-[15px] font-medium text-[var(--text-primary)]">
            <Clock width={16} height={16} strokeWidth={1.5} className="text-[var(--text-secondary)]" />
            <span>История версий</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть историю версий"
            className="cursor-pointer rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Xmark width={15} height={15} strokeWidth={1.5} />
          </button>
        </div>

        {error && <p className="mt-3 text-[12px] text-[var(--status-danger)]">{error}</p>}

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="py-8 text-center text-[13px] text-[var(--text-muted)]">Загрузка версий...</div>
          ) : versions.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-[var(--text-muted)]">
              Сохранённых версий пока нет. Снимки создаются при правках Агента и сохранении документа.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {versions.map((v, idx) => (
                <div key={v.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      {formatSourceLabel(v.source)}
                    </div>
                    <div className="text-[11px] tabular-nums text-[var(--text-muted)]">
                      {formatDateRu(v.created_at)} · версия #{versions.length - idx}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={restoringId !== null}
                    onClick={() => void handleRestore(v.id)}
                  >
                    <Undo width={13} height={13} strokeWidth={1.5} />
                    <span>{restoringId === v.id ? "Откат..." : "Восстановить"}</span>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(dialog, document.body) : dialog;
}
