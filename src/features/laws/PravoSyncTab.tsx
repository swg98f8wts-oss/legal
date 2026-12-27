import { useCallback, useEffect, useState } from "react";
import { open as dialogOpen } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { OpenNewWindow, Refresh, Upload } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ipc } from "@/lib/ipc";
import { toast } from "@/store/useToastStore";
import type { PravoPublicationRecord } from "@/types/legal";

interface PravoSyncTabProps {
  onImported: () => void;
}

function formatError(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string" && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export function PravoSyncTab({ onImported }: PravoSyncTabProps) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<PravoPublicationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPublications = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await ipc.listPravoPublications(query.trim() || null, 100));
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => { void loadPublications(); }, [loadPublications]);

  async function handleSync() {
    setSyncing(true); setStatusMsg(null); setErrorMsg(null);
    try {
      const report = await ipc.syncPravo(query.trim() || null);
      const msg = `Получено публикаций: ${report.fetched}, сохранено или обновлено: ${report.inserted_or_updated}.`;
      setStatusMsg(msg);
      toast(`pravo.gov.ru: синхронизировано ${report.inserted_or_updated}`);
      await loadPublications();
    } catch (err) {
      setErrorMsg(formatError(err, "Не удалось связаться с pravo.gov.ru. Проверьте подключение к сети."));
    } finally {
      setSyncing(false);
    }
  }

  async function handleImportAct() {
    setStatusMsg(null); setErrorMsg(null);
    setImporting(true);
    try {
      const selected = await dialogOpen({
        multiple: false,
        filters: [{ name: "Правовые акты", extensions: ["json", "txt", "md"] }],
      });
      if (typeof selected !== "string" || !selected) return;
      const report = await ipc.importLocalLaw(selected);
      setStatusMsg(`Импортирован акт (${report.code_id}): добавлено статей — ${report.articles_imported}.`);
      toast(`Акт импортирован: ${report.articles_imported} ст.`);
      onImported();
    } catch (err) {
      const msg = formatError(err, "Не удалось импортировать файл правового акта.");
      setErrorMsg(msg);
      toast(msg, "danger");
    } finally {
      setImporting(false);
    }
  }

  async function handleOpenSource(url: string) {
    if (!url) return;
    try { await openUrl(url); } catch { window.open(url, "_blank", "noopener,noreferrer"); }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-8 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-full max-w-[360px]">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по названию, органу или номеру..." aria-label="Поиск публикаций pravo.gov.ru" />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" disabled={importing} onClick={() => void handleImportAct()}>
            <Upload width={15} height={15} strokeWidth={1.5} />
            <span>{importing ? "Импорт..." : "Импорт акта"}</span>
          </Button>
          <Button variant="primary" disabled={syncing} onClick={() => void handleSync()}>
            <Refresh width={15} height={15} strokeWidth={1.5} />
            <span>{syncing ? "Синхронизация..." : "Синхронизировать"}</span>
          </Button>
        </div>
      </div>

      {statusMsg && <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] text-[var(--text-primary)]">{statusMsg}</div>}
      {errorMsg && <div className="rounded-[4px] border border-[var(--status-danger)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] text-[var(--status-danger)]">{errorMsg}</div>}

      <div className="min-h-0 flex-1 overflow-y-auto rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
        {loading ? (
          <div className="px-4 py-8 text-center text-[13px] text-[var(--text-muted)]">Загрузка публикаций...</div>
        ) : items.length === 0 ? (
          <div className="px-4 py-8 text-center text-[13px] text-[var(--text-muted)]">
            Опубликованные акты не загружены. Нажмите «Синхронизировать» для получения свежих актов с pravo.gov.ru.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {items.map((pub) => (
              <div key={pub.id} className="flex items-start justify-between gap-4 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--text-muted)] tabular-nums">
                    <span className="font-medium text-[var(--text-secondary)]">№ {pub.eo_number}</span>
                    {pub.publish_date && <span>{pub.publish_date}</span>}
                    {pub.authority && <span>{pub.authority}</span>}
                  </div>
                  <div className="mt-1 text-[14px] font-medium text-[var(--text-primary)]">{pub.title}</div>
                  {pub.summary && <p className="mt-1 line-clamp-2 text-[13px] text-[var(--text-secondary)]">{pub.summary}</p>}
                </div>
                {pub.source_url && (
                  <Button size="sm" variant="ghost" onClick={() => void handleOpenSource(pub.source_url)}>
                    <OpenNewWindow width={14} height={14} strokeWidth={1.5} />
                    <span>pravo.gov.ru</span>
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
