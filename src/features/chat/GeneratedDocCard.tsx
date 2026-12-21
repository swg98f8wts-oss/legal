import { useEffect, useState } from "react";
import { Check, Page, Undo } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { ipc } from "@/lib/ipc";
import type { ClientRecord } from "@/types/legal";

interface GeneratedDocCardProps {
  docId: string;
  rollbackVersionId?: string | null;
  clients?: ClientRecord[];
  onOpenDocument: (docId: string) => void;
}

export function GeneratedDocCard({
  docId,
  rollbackVersionId,
  clients = [],
  onOpenDocument,
}: GeneratedDocCardProps) {
  const [title, setTitle] = useState("Подготовленный документ");
  const [clientId, setClientId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restored, setRestored] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (typeof ipc.getDocument !== "function") return;
    void ipc
      .getDocument(docId)
      .then((doc) => {
        if (!active) return;
        setTitle(doc.title || "Подготовленный документ");
        setClientId(doc.client_id);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [docId]);

  const clientLabel = clientId
    ? clients.find((c) => c.id === clientId)?.short_name ||
      clients.find((c) => c.id === clientId)?.name ||
      null
    : null;

  async function handleRestore() {
    if (!rollbackVersionId || restoring || restored) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      await ipc.restoreDocumentVersion(docId, rollbackVersionId);
      setRestored(true);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Не удалось отменить правку ИИ";
      setRestoreError(msg);
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="mt-4 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] bg-[var(--bg-surface)] text-[var(--text-primary)]">
          <Page width={16} height={16} strokeWidth={1.5} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] leading-[1.35] font-medium text-[var(--text-primary)]">
            {title}
          </div>
          {clientLabel && (
            <div className="mt-0.5 truncate text-[12px] font-normal text-[var(--text-muted)]">
              {clientLabel}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => onOpenDocument(docId)}
            >
              Открыть в редакторе
            </Button>

            {rollbackVersionId && !restored && (
              <Button
                variant="secondary"
                size="sm"
                disabled={restoring}
                onClick={() => void handleRestore()}
              >
                <Undo width={14} height={14} strokeWidth={1.5} />
                <span>{restoring ? "Отмена..." : "Отменить правку ИИ"}</span>
              </Button>
            )}

            {restored && (
              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--text-muted)]">
                <Check width={14} height={14} strokeWidth={1.5} />
                <span>Правка ИИ отменена</span>
              </span>
            )}
          </div>
          {restoreError && (
            <div className="mt-2 text-[12px] font-normal text-[var(--status-danger)]">
              {restoreError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
