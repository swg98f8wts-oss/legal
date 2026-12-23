import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ipc } from "@/lib/ipc";
import type { AiConfig } from "@/types/legal";

interface SettingsAiSectionProps {
  ai: AiConfig;
  saving: boolean;
  onChange: (next: AiConfig) => void;
  onSave: (silent?: boolean) => void;
}

const AI_MODES = [
  { value: "local_demo", label: "Локальный режим" },
  { value: "openai", label: "OpenAI-совместимый API" },
] as const;

export function SettingsAiSection({ ai, saving, onChange, onSave }: SettingsAiSectionProps) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleTest() {
    onSave(true);
    setTesting(true);
    setTestResult(null);
    try {
      const msg = await ipc.testAiConnection(ai);
      setTestResult({ ok: true, text: msg });
    } catch (err) {
      const text = err && typeof err === "object" && "message" in err && typeof err.message === "string"
        ? err.message
        : "Не удалось проверить соединение.";
      setTestResult({ ok: false, text });
    } finally {
      setTesting(false);
    }
  }

  return (
    <section className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-7">
      <h2 className="text-[18px] font-normal text-[var(--text-primary)]">ИИ-провайдер</h2>

      <div className="inline-flex w-fit rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
        {AI_MODES.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => {
              onChange({ ...ai, mode: opt.value });
              onSave(true);
            }}
            className={[
              "h-7 cursor-pointer rounded-[4px] px-3 text-[13px] transition-colors duration-[var(--duration-fast)]",
              ai.mode === opt.value
                ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]"
                : "font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {ai.mode === "openai" && (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
            <span>Base URL</span>
            <Input
              aria-label="Base URL ИИ"
              value={ai.base_url}
              onChange={(e) => onChange({ ...ai, base_url: e.target.value })}
              onBlur={() => onSave(true)}
              placeholder="https://api.openai.com/v1"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>API-ключ</span>
              <Input
                aria-label="API-ключ ИИ"
                type="password"
                value={ai.api_key}
                onChange={(e) => onChange({ ...ai, api_key: e.target.value })}
                onBlur={() => onSave(true)}
                placeholder="sk-..."
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>Модель</span>
              <Input
                aria-label="Модель"
                value={ai.model}
                onChange={(e) => onChange({ ...ai, model: e.target.value })}
                onBlur={() => onSave(true)}
                placeholder="gpt-4o-mini"
              />
            </label>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button size="sm" variant="primary" disabled={saving} onClick={() => onSave(false)}>
          Сохранить
        </Button>
        <Button size="sm" variant="secondary" disabled={testing} onClick={() => void handleTest()}>
          {testing ? "Проверка..." : "Проверить соединение"}
        </Button>
        {testResult && (
          <span
            className={[
              "text-[12px]",
              testResult.ok ? "text-[var(--text-secondary)]" : "text-[var(--status-danger)]",
            ].join(" ")}
          >
            {testResult.text}
          </span>
        )}
      </div>
    </section>
  );
}
