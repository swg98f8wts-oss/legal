import { useEffect, useRef, useState } from "react";
import { SettingsAiSection } from "@/features/settings/SettingsAiSection";
import { SettingsLawyerSection } from "@/features/settings/SettingsLawyerSection";
import { SettingsLegalDbSection } from "@/features/settings/SettingsLegalDbSection";
import { ipc } from "@/lib/ipc";
import type { ThemeMode } from "@/lib/theme";
import { useThemeStore } from "@/store/useThemeStore";
import type { AppSettings } from "@/types/legal";

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: "light", label: "Светлая" },
  { value: "dark", label: "Тёмная" },
  { value: "system", label: "Как в системе" },
];

const INITIAL_SETTINGS: AppSettings = {
  theme: "light",
  reduced_motion: false,
  ai: { mode: "local_demo", base_url: "https://api.openai.com/v1", api_key: "", model: "gpt-4o-mini" },
  lawyer: { full_name: "", status: "", firm_name: "", phone: "", email: "", address: "" },
  practice_provider: { mode: "local_sqlite", base_url: "", bearer_token: "" },
};

export function SettingsView() {
  const { theme, reducedMotion, setTheme, setReducedMotion, hydrateFromSettings } = useThemeStore();
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const settingsRef = useRef<AppSettings>(INITIAL_SETTINGS);
  const [codeCount, setCodeCount] = useState(12);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  function updateSettings(next: AppSettings) {
    settingsRef.current = next;
    setSettings(next);
  }

  useEffect(() => {
    void ipc.getSettings().then((loaded) => {
      updateSettings(loaded);
      hydrateFromSettings(loaded.theme, loaded.reduced_motion);
    }).catch(() => {});
    if (typeof ipc.listCodes === "function") {
      void ipc.listCodes().then((list) => { if (list.length > 0) setCodeCount(list.length); }).catch(() => {});
    }
  }, [hydrateFromSettings]);

  async function persist(next: AppSettings, showNotice = true) {
    setSaving(true);
    setSaveError(null);
    try {
      await ipc.saveSettings(next);
      if (showNotice) {
        setSavedNotice("Настройки сохранены");
        window.setTimeout(() => setSavedNotice(null), 1800);
      }
    } catch (err) {
      const msg = err && typeof err === "object" && "message" in err && typeof err.message === "string"
        ? err.message
        : "Не удалось сохранить настройки.";
      setSaveError(msg);
    } finally {
      setSaving(false);
    }
  }

  function handleThemeChange(mode: ThemeMode) {
    setTheme(mode);
    const next = { ...settingsRef.current, theme: mode };
    updateSettings(next);
    void persist(next, false);
  }

  function handleReducedMotionToggle(enabled: boolean) {
    setReducedMotion(enabled);
    const next = { ...settingsRef.current, reduced_motion: enabled };
    updateSettings(next);
    void persist(next, false);
  }

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-7 px-8 py-7">
      <header className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-4">
        <h1 className="text-[28px] leading-[1.15] font-normal text-[var(--text-primary)]">Настройки</h1>
        {saveError ? (
          <span className="text-[12px] text-[var(--status-danger)]">{saveError}</span>
        ) : savedNotice ? (
          <span className="text-[12px] text-[var(--text-muted)]">{savedNotice}</span>
        ) : null}
      </header>

      <section className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-7">
        <h2 className="text-[18px] font-normal text-[var(--text-primary)]">Оформление</h2>
        <div className="inline-flex w-fit rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
          {THEME_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleThemeChange(opt.value)}
              className={[
                "h-7 cursor-pointer rounded-[4px] px-3 text-[13px] transition-colors duration-[var(--duration-fast)]",
                theme === opt.value
                  ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]"
                  : "font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <label className="flex w-fit cursor-pointer items-center gap-2.5 text-[14px] text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={reducedMotion}
            onChange={(e) => handleReducedMotionToggle(e.target.checked)}
            className="h-4 w-4 cursor-pointer accent-[var(--text-primary)]"
          />
          <span>Уменьшить анимации</span>
        </label>
      </section>

      <SettingsAiSection
        ai={settings.ai}
        saving={saving}
        onChange={(ai) => updateSettings({ ...settingsRef.current, ai })}
        onSave={() => void persist(settingsRef.current)}
      />

      <SettingsLegalDbSection
        codeCount={codeCount}
        provider={settings.practice_provider}
        saving={saving}
        onChange={(practice_provider) => updateSettings({ ...settingsRef.current, practice_provider })}
        onSave={() => void persist(settingsRef.current)}
      />

      <SettingsLawyerSection
        lawyer={settings.lawyer}
        saving={saving}
        onChange={(lawyer) => updateSettings({ ...settingsRef.current, lawyer })}
        onSave={() => void persist(settingsRef.current)}
      />
    </div>
  );
}
