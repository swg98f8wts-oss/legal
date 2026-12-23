import { useState } from "react";
import { Globe } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ipc } from "@/lib/ipc";
import type { WebSearchConfig, WebSearchProvider } from "@/types/legal";

interface SettingsWebSearchSectionProps {
  webSearch: WebSearchConfig;
  onChange: (next: WebSearchConfig) => void;
  onSaveSilent: () => void;
}

const WEB_PROVIDERS: Array<{ value: WebSearchProvider; label: string }> = [
  { value: "builtin", label: "Встроенный (без ключа: pravo.gov.ru + веб)" },
  { value: "tavily", label: "Tavily Search API (рекомендуется для ИИ)" },
  { value: "serper", label: "Serper API (выдача Google)" },
  { value: "brave", label: "Brave Search API" },
  { value: "yandex", label: "Yandex Search API (Яндекс Облако)" },
];

export function SettingsWebSearchSection({
  webSearch,
  onChange,
  onSaveSilent,
}: SettingsWebSearchSectionProps) {
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleTestSearch() {
    onSaveSilent();
    setTesting(true);
    setStatus(null);
    try {
      const res = await ipc.testWebSearch(webSearch, "ключевая ставка ЦБ РФ");
      const count = res.items?.length ?? 0;
      const prov = res.provider_used || webSearch.mode;
      setStatus({ ok: true, text: `Поиск работает (${prov}, найдено: ${count})` });
    } catch (err) {
      const text =
        err && typeof err === "object" && "message" in err && typeof err.message === "string"
          ? err.message
          : "Не удалось выполнить проверку веб-поиска.";
      setStatus({ ok: false, text });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-3 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]/50 p-3.5">
      <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
        <Globe width={15} height={15} strokeWidth={1.5} className="text-[var(--text-secondary)]" />
        <span>Веб-поиск (гибридный)</span>
      </div>

      <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
        <span>Поисковый сервис</span>
        <select
          aria-label="Поисковый сервис"
          value={webSearch.mode}
          onChange={(e) => {
            onChange({ ...webSearch, mode: e.target.value as WebSearchProvider });
            onSaveSilent();
          }}
          className="h-8 w-full cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-normal text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
        >
          {WEB_PROVIDERS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
      </label>

      {webSearch.mode !== "builtin" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
            <span>API-ключ поиска</span>
            <Input
              aria-label="API-ключ поиска"
              type="password"
              value={webSearch.api_key}
              onChange={(e) => onChange({ ...webSearch, api_key: e.target.value })}
              onBlur={onSaveSilent}
              placeholder={webSearch.mode === "tavily" ? "tvly-..." : "API-ключ"}
            />
          </label>

          {webSearch.mode === "yandex" && (
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>Folder ID (Яндекс Облако)</span>
              <Input
                aria-label="Folder ID (Яндекс Облако)"
                value={webSearch.yandex_folder_id}
                onChange={(e) => onChange({ ...webSearch, yandex_folder_id: e.target.value })}
                onBlur={onSaveSilent}
                placeholder="b1g..."
              />
            </label>
          )}
        </div>
      )}

      {webSearch.mode !== "builtin" && (
        <label className="flex cursor-pointer items-center gap-2 text-[12px] font-normal text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={webSearch.fallback_to_builtin}
            onChange={(e) => {
              onChange({ ...webSearch, fallback_to_builtin: e.target.checked });
              onSaveSilent();
            }}
            className="h-3.5 w-3.5 accent-[var(--text-primary)]"
          />
          <span>Резервный переход на встроенный поиск при ошибке API</span>
        </label>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={testing} onClick={() => void handleTestSearch()}>
          {testing ? "Проверка..." : "Проверить поиск"}
        </Button>
        {status && (
          <span
            className={[
              "text-[12px]",
              status.ok ? "text-[var(--text-secondary)]" : "text-[var(--status-danger)]",
            ].join(" ")}
          >
            {status.text}
          </span>
        )}
      </div>
    </div>
  );
}
