import { useState } from "react";
import { NavArrowDown, NavArrowRight } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ipc } from "@/lib/ipc";
import type { AiConfig } from "@/types/legal";
import {
  AI_PRESETS,
  DEFAULT_GIGACHAT_OAUTH_URL,
  DEFAULT_GIGACHAT_SCOPE,
  DEFAULT_WEB_SEARCH,
  detectActivePresetId,
  getPresetById,
  switchAiPreset,
} from "./aiPresets";
import { SettingsWebSearchSection } from "./SettingsWebSearchSection";

interface SettingsAiSectionProps {
  ai: AiConfig;
  saving: boolean;
  onChange: (next: AiConfig) => void;
  onSave: (silent?: boolean) => void;
}

const GIGACHAT_SCOPES = [
  { value: "GIGACHAT_API_PERS", label: "GIGACHAT_API_PERS (физические лица)" },
  { value: "GIGACHAT_API_B2B", label: "GIGACHAT_API_B2B (бизнес)" },
  { value: "GIGACHAT_API_CORP", label: "GIGACHAT_API_CORP (корпоративный)" },
] as const;

export function SettingsAiSection({ ai, saving, onChange, onSave }: SettingsAiSectionProps) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customSelected, setCustomSelected] = useState(false);

  const detectedPresetId = detectActivePresetId(ai);
  const presetId = customSelected && detectedPresetId === "openai" && !ai.base_url.trim()
    ? "custom"
    : detectedPresetId;
  const preset = getPresetById(presetId);
  const isApi = preset.provider !== "local_demo";
  const isGigaChat = preset.provider === "gigachat";
  const webSearch = ai.web_search ?? DEFAULT_WEB_SEARCH;

  async function handleTest() {
    onSave(true);
    setTesting(true);
    setTestResult(null);
    try {
      const msg = await ipc.testAiConnection(ai);
      setTestResult({ ok: true, text: msg });
    } catch (err) {
      const text =
        typeof err === "string"
          ? err
          : err && typeof err === "object" && "message" in err && typeof err.message === "string"
            ? err.message
            : "Не удалось проверить соединение.";
      setTestResult({ ok: false, text });
    } finally {
      setTesting(false);
    }
  }

  return (
    <section className="flex flex-col gap-4 pb-4">
      <div>
        <h2 className="text-[16px] font-medium text-[var(--text-primary)]">ИИ-провайдер</h2>
        <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">Ключи и модели сохраняются отдельно для каждого провайдера</p>
      </div>

      <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
        <span>Провайдер ИИ</span>
        <select
          aria-label="Провайдер ИИ"
          value={presetId}
          onChange={(e) => {
            const nextId = e.target.value;
            setCustomSelected(nextId === "custom");
            setTestResult(null);
            onChange(switchAiPreset(ai, nextId, presetId));
            onSave(true);
          }}
          className="h-8 w-full cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-normal text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
        >
          {AI_PRESETS.map((opt) => (
            <option key={opt.id} value={opt.id}>{opt.label}</option>
          ))}
        </select>
      </label>

      {isApi && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>{preset.keyLabel}</span>
              <Input
                aria-label="API-ключ ИИ"
                type="password"
                value={ai.api_key}
                onChange={(e) => onChange({ ...ai, api_key: e.target.value })}
                onBlur={() => onSave(true)}
                placeholder={preset.keyPlaceholder}
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>Модель</span>
              <Input
                aria-label="Модель"
                list={`models-${preset.id}`}
                value={ai.model}
                onChange={(e) => onChange({ ...ai, model: e.target.value })}
                onBlur={() => onSave(true)}
                placeholder={preset.defaultModel || "Название модели"}
              />
              {preset.suggestedModels.length > 0 && (
                <datalist id={`models-${preset.id}`}>
                  {preset.suggestedModels.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              )}
            </label>
          </div>

          {preset.showBaseUrl && (
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>Base URL</span>
              <Input
                aria-label="Base URL ИИ"
                value={ai.base_url}
                onChange={(e) => onChange({ ...ai, base_url: e.target.value })}
                onBlur={() => onSave(true)}
                placeholder={preset.defaultBaseUrl || "https://.../v1"}
              />
            </label>
          )}

          {isGigaChat && (
            <div className="flex flex-col gap-2.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]/40 p-3">
              <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
                <span>Тариф / Scope GigaChat</span>
                <select
                  aria-label="Тариф / Scope GigaChat"
                  value={ai.gigachat_scope || DEFAULT_GIGACHAT_SCOPE}
                  onChange={(e) => {
                    onChange({ ...ai, gigachat_scope: e.target.value });
                    onSave(true);
                  }}
                  className="h-8 w-full cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-normal text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
                >
                  {GIGACHAT_SCOPES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-[12px] font-normal text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={Boolean(ai.allow_insecure_tls)}
                  onChange={(e) => {
                    onChange({ ...ai, allow_insecure_tls: e.target.checked });
                    onSave(true);
                  }}
                  className="h-3.5 w-3.5 accent-[var(--text-primary)]"
                />
                <span>Отключить проверку TLS (если в Windows не установлен сертификат Минцифры РФ)</span>
              </label>

              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex w-fit cursor-pointer items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {showAdvanced ? <NavArrowDown width={12} height={12} strokeWidth={1.5} /> : <NavArrowRight width={12} height={12} strokeWidth={1.5} />}
                <span>OAuth URL (расширенное)</span>
              </button>

              {showAdvanced && (
                <Input
                  aria-label="GigaChat OAuth URL"
                  value={ai.gigachat_oauth_url ?? DEFAULT_GIGACHAT_OAUTH_URL}
                  onChange={(e) => onChange({ ...ai, gigachat_oauth_url: e.target.value })}
                  onBlur={() => onSave(true)}
                  placeholder={DEFAULT_GIGACHAT_OAUTH_URL}
                />
              )}
            </div>
          )}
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

      <SettingsWebSearchSection
        webSearch={webSearch}
        onChange={(nextWeb) => onChange({ ...ai, web_search: nextWeb })}
        onSaveSilent={() => onSave(true)}
      />
    </section>
  );
}
