import { useState } from "react";
import { Refresh } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SettingsGroup, SettingsRow } from "@/features/settings/SettingsRow";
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
    <div className="flex flex-col gap-7">
      <SettingsGroup
        title="Правовые базы"
        description="Офлайн-кодексы РФ и официальное опубликование pravo.gov.ru"
      >
        <SettingsRow
          label={`Офлайн-база: ${codeCount || 12} кодексов РФ`}
          description={syncNote ? syncNote.text : "Синхронизация свежих федеральных законов и актов"}
        >
          <Button size="sm" variant="secondary" disabled={syncing} onClick={() => void handleQuickSync()}>
            <Refresh width={14} height={14} strokeWidth={1.5} className={syncing ? "animate-spin" : ""} />
            <span>{syncing ? "Синхронизация..." : "Синхронизировать pravo.gov.ru"}</span>
          </Button>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        title="Источник судебной практики"
        description="Локальная база ВС/КС РФ или подключение корпоративного REST API"
        action={
          <Button size="sm" variant="secondary" disabled={saving} onClick={onSave}>
            Сохранить источник практики
          </Button>
        }
      >
        <SettingsRow label="Режим подключения">
          <div className="inline-flex w-fit rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
            {PROVIDER_MODES.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={provider.mode === opt.value}
                onClick={() => onChange({ ...provider, mode: opt.value })}
                className={[
                  "h-7 cursor-pointer rounded-[4px] px-3 text-[12px] transition-colors duration-[var(--duration-fast)]",
                  provider.mode === opt.value
                    ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]"
                    : "font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </SettingsRow>

        {provider.mode === "remote_rest" && (
          <>
            <SettingsRow label="Base URL API">
              <div className="w-full sm:w-[280px]">
                <Input
                  aria-label="URL API практики"
                  value={provider.base_url}
                  onChange={(e) => onChange({ ...provider, base_url: e.target.value })}
                  placeholder="https://api.example.ru"
                />
              </div>
            </SettingsRow>
            <SettingsRow label="API-ключ (Bearer)">
              <div className="w-full sm:w-[280px]">
                <Input
                  aria-label="Ключ доступа API практики"
                  type="password"
                  value={provider.bearer_token}
                  onChange={(e) => onChange({ ...provider, bearer_token: e.target.value })}
                  placeholder="Токен доступа"
                />
              </div>
            </SettingsRow>
          </>
        )}
      </SettingsGroup>
    </div>
  );
}
