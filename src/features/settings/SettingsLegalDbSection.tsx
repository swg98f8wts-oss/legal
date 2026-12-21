import { useState } from "react";
import { Refresh } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ipc } from "@/lib/ipc";
import type { PracticeProviderConfig } from "@/types/legal";

interface SettingsLegalDbSectionProps {
  codeCount: number;
  provider: PracticeProviderConfig;
  saving: boolean;
  onChange: (next: PracticeProviderConfig) => void;
  onSave: () => void;
}

const PROVIDER_MODES = [
  { value: "local_sqlite", label: "Локальная база" },
  { value: "remote_rest", label: "Внешний REST API" },
] as const;

export function SettingsLegalDbSection({
  codeCount,
  provider,
  saving,
  onChange,
  onSave,
}: SettingsLegalDbSectionProps) {
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleQuickSync() {
    setSyncing(true);
    setSyncNote(null);
    try {
      const report = await ipc.syncPravo(null);
      setSyncNote({
        ok: true,
        text: `Получено ${report.fetched}, обновлено ${report.inserted_or_updated}`,
      });
    } catch (err) {
      const text = err && typeof err === "object" && "message" in err && typeof err.message === "string"
        ? err.message
        : "Не удалось выполнить синхронизацию с pravo.gov.ru";
      setSyncNote({ ok: false, text });
    } finally {
      setSyncing(false);
    }
  }

  return (
    <section className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-7">
      <h2 className="text-[18px] font-normal text-[var(--text-primary)]">Правовые базы</h2>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
        <div>
          <div className="text-[13px] font-medium text-[var(--text-primary)] tabular-nums">
            Офлайн-база: {codeCount || 12} кодексов РФ
          </div>
          {syncNote && (
            <div className={["mt-0.5 text-[12px]", syncNote.ok ? "text-[var(--text-muted)]" : "text-[var(--status-danger)]"].join(" ")}>
              {syncNote.text}
            </div>
          )}
        </div>
        <Button size="sm" variant="secondary" disabled={syncing} onClick={() => void handleQuickSync()}>
          <Refresh width={14} height={14} strokeWidth={1.5} />
          <span>{syncing ? "Синхронизация..." : "Синхронизировать pravo.gov.ru"}</span>
        </Button>
      </div>

      <div className="flex flex-col gap-3">
        <div className="text-[13px] font-medium text-[var(--text-secondary)]">Источник судебной практики</div>
        <div className="inline-flex w-fit rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
          {PROVIDER_MODES.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange({ ...provider, mode: opt.value })}
              className={[
                "h-7 cursor-pointer rounded-[4px] px-3 text-[13px] transition-colors duration-[var(--duration-fast)]",
                provider.mode === opt.value
                  ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]"
                  : "font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {provider.mode === "remote_rest" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>Base URL</span>
              <Input
                aria-label="URL API практики"
                value={provider.base_url}
                onChange={(e) => onChange({ ...provider, base_url: e.target.value })}
                placeholder="https://api.example.ru"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>API-ключ (Bearer)</span>
              <Input
                aria-label="Ключ доступа API практики"
                type="password"
                value={provider.bearer_token}
                onChange={(e) => onChange({ ...provider, bearer_token: e.target.value })}
                placeholder="Токен доступа"
              />
            </label>
          </div>
        )}

        <div>
          <Button size="sm" variant="secondary" disabled={saving} onClick={onSave}>
            Сохранить источник практики
          </Button>
        </div>
      </div>
    </section>
  );
}
