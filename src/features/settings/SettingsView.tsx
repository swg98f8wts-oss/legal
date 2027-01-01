import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Xmark } from "iconoir-react";
import { SettingsAiSection } from "@/features/settings/SettingsAiSection";
import { SettingsAppearanceSection } from "@/features/settings/SettingsAppearanceSection";
import { SettingsEditorSection } from "@/features/settings/SettingsEditorSection";
import { SettingsLawyerSection } from "@/features/settings/SettingsLawyerSection";
import { SettingsLegalDbSection } from "@/features/settings/SettingsLegalDbSection";
import { SETTINGS_TABS, type SettingsTabId } from "@/features/settings/settingsTabs";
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
  const [activeTab, setActiveTab] = useState<SettingsTabId>("appearance");
  const [searchQuery, setSearchQuery] = useState("");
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

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredTabs = useMemo(() => {
    if (!normalizedQuery) return SETTINGS_TABS;
    return SETTINGS_TABS.filter(
      (t) => t.label.toLowerCase().includes(normalizedQuery) || t.keywords.includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const displayedTab: SettingsTabId = filteredTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (filteredTabs[0]?.id ?? activeTab);

  return (
    <div className="mx-auto flex h-full w-full max-w-[1060px] flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-6 py-3.5">
        <h1 className="text-[20px] leading-[1.2] font-normal text-[var(--text-primary)]">Настройки</h1>
        {saveError ? (
          <span className="text-[12px] text-[var(--status-danger)]">{saveError}</span>
        ) : savedNotice ? (
          <span className="text-[12px] text-[var(--text-muted)]">{savedNotice}</span>
        ) : null}
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <nav
          aria-label="Разделы настроек"
          className="flex shrink-0 flex-col gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 md:w-[228px] md:border-r md:border-b-0"
        >
          <div className="relative flex items-center">
            <Search width={14} height={14} strokeWidth={1.5} className="pointer-events-none absolute left-2.5 text-[var(--text-muted)]" />
            <input
              type="text"
              aria-label="Поиск по настройкам"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск"
              className="h-8 w-full rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] pr-7 pl-8 text-[13px] font-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-muted)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Очистить поиск"
                onClick={() => setSearchQuery("")}
                className="absolute right-1.5 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <Xmark width={12} height={12} strokeWidth={1.5} />
              </button>
            )}
          </div>

          <div className="flex flex-row gap-1 overflow-x-auto md:flex-col md:overflow-visible">
            {filteredTabs.map((tab, idx) => {
              const prevGroup = idx > 0 ? filteredTabs[idx - 1].group : tab.group;
              const showDivider = !normalizedQuery && idx > 0 && prevGroup !== tab.group;
              const isActive = displayedTab === tab.id;
              const Icon = tab.Icon;
              return (
                <div key={tab.id} className="shrink-0">
                  {showDivider && <div className="my-1.5 hidden border-t border-[var(--border-hairline)]/65 md:block" />}
                  <button
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setActiveTab(tab.id)}
                    className={[
                      "flex w-full cursor-pointer items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-left text-[13px] whitespace-nowrap transition-colors duration-[var(--duration-fast)]",
                      isActive
                        ? "bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]"
                        : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    <Icon width={15} height={15} strokeWidth={1.5} className="shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6 md:px-10">
          <div className="mx-auto max-w-[660px]">
            {filteredTabs.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-[var(--text-muted)]">
                По запросу «{searchQuery}» настройки не найдены.
              </div>
            ) : displayedTab === "appearance" ? (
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
            ) : displayedTab === "lawyer" ? (
              <SettingsLawyerSection
                lawyer={settings.lawyer}
                saving={saving}
                onChange={(lawyer) => updateSettings({ ...settingsRef.current, lawyer })}
                onSave={() => void persist(settingsRef.current)}
              />
            ) : displayedTab === "ai" ? (
              <SettingsAiSection
                ai={settings.ai}
                saving={saving}
                onChange={(ai) => updateSettings({ ...settingsRef.current, ai })}
                onSave={(silent = false) => void persist(settingsRef.current, !silent)}
              />
            ) : displayedTab === "editor" ? (
              <SettingsEditorSection
                editorPaperDark={editorPaperDark}
                onPaperDarkChange={handlePaperDarkChange}
              />
            ) : (
              <SettingsLegalDbSection
                codeCount={codeCount}
                provider={settings.practice_provider}
                saving={saving}
                onChange={(practice_provider) => updateSettings({ ...settingsRef.current, practice_provider })}
                onSave={() => void persist(settingsRef.current)}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
