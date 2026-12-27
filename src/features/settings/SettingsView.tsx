import { useEffect, useRef, useState } from "react";
import { SettingsAiSection } from "@/features/settings/SettingsAiSection";
import { SettingsAppearanceSection } from "@/features/settings/SettingsAppearanceSection";
import { SettingsLawyerSection } from "@/features/settings/SettingsLawyerSection";
import { SettingsLegalDbSection } from "@/features/settings/SettingsLegalDbSection";
import { ipc } from "@/lib/ipc";
import type { ThemeMode } from "@/lib/theme";
import { DEFAULT_UI_SCALE, useThemeStore } from "@/store/useThemeStore";
import { toast } from "@/store/useToastStore";
import type { AppSettings } from "@/types/legal";

const INITIAL_SETTINGS: AppSettings = {
  theme: "light",
  reduced_motion: false,
  ui_scale: DEFAULT_UI_SCALE,
  editor_paper_dark: false,
  ai: {
    mode: "local_demo",
    provider: "local_demo",
    base_url: "https://api.openai.com/v1",
    api_key: "",
    model: "gpt-4o-mini",
    gigachat_scope: "GIGACHAT_API_PERS",
    gigachat_oauth_url: "https://ngw.devices.sberbank.ru:9443/api/v2/oauth",
    allow_insecure_tls: false,
    web_search: { mode: "builtin", api_key: "", yandex_folder_id: "", fallback_to_builtin: true },
    saved_profiles: {},
  },
  lawyer: { full_name: "", status: "", firm_name: "", phone: "", email: "", address: "" },
  practice_provider: { mode: "local_sqlite", base_url: "", bearer_token: "" },
};

export function SettingsView() {
  const {
    theme, reducedMotion, uiScale, editorPaperDark,
    setTheme, setReducedMotion, setUiScale, setEditorPaperDark, hydrateFromSettings,
  } = useThemeStore();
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
      hydrateFromSettings(loaded.theme, loaded.reduced_motion, loaded.ui_scale, loaded.editor_paper_dark);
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
        toast("Настройки сохранены");
        window.setTimeout(() => setSavedNotice(null), 1800);
      }
    } catch (err) {
      const msg = err && typeof err === "object" && "message" in err && typeof err.message === "string"
        ? err.message
        : "Не удалось сохранить настройки.";
      setSaveError(msg);
      toast(msg, "danger");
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

  function handleUiScaleChange(scale: number) {
    setUiScale(scale, false);
    const next = { ...settingsRef.current, ui_scale: scale };
    updateSettings(next);
    toast(`Масштаб интерфейса: ${Math.round(scale * 100)}%`);
    void persist(next, false);
  }

  function handlePaperDarkChange(dark: boolean) {
    setEditorPaperDark(dark);
    const next = { ...settingsRef.current, editor_paper_dark: dark };
    updateSettings(next);
    toast(dark ? "Тёмный лист A4 включён" : "Белый лист A4 включён");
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

      <SettingsAppearanceSection
        theme={theme}
        uiScale={uiScale}
        editorPaperDark={editorPaperDark}
        reducedMotion={reducedMotion}
        onThemeChange={handleThemeChange}
        onUiScaleChange={handleUiScaleChange}
        onPaperDarkChange={handlePaperDarkChange}
        onReducedMotionChange={handleReducedMotionToggle}
      />

      <SettingsAiSection
        ai={settings.ai}
        saving={saving}
        onChange={(ai) => updateSettings({ ...settingsRef.current, ai })}
        onSave={(silent = false) => void persist(settingsRef.current, !silent)}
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
