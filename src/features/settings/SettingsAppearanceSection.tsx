import { Check } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { SettingsGroup, SettingsRow, SettingsSwitch } from "@/features/settings/SettingsRow";
import type { ThemeMode } from "@/lib/theme";
import {
  UI_SCALE_PRESETS,
  useThemeStore,
  type UiAccent,
  type UiDensity,
  type UiFontPreset,
  type UiPalette,
} from "@/store/useThemeStore";
import { toast } from "@/store/useToastStore";

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: "light", label: "Светлая" },
  { value: "dark", label: "Тёмная" },
  { value: "system", label: "Как в системе" },
];

const PALETTE_OPTIONS: Array<{ value: UiPalette; label: string; light: string; dark: string }> = [
  { value: "harvey", label: "Тёплая бумага", light: "#FAFAF9", dark: "#0F0E0D" },
  { value: "claude", label: "Графит Claude", light: "#F5F4EF", dark: "#1B1A18" },
  { value: "slate", label: "Сланец", light: "#F8FAFC", dark: "#0E1319" },
  { value: "forest", label: "Кабинет", light: "#F6F8F6", dark: "#101613" },
  { value: "obsidian", label: "Обсидиан", light: "#FFFFFF", dark: "#09090B" },
];

const ACCENT_OPTIONS: Array<{ value: UiAccent; label: string; swatch: string }> = [
  { value: "monochrome", label: "Монохром", swatch: "#191816" },
  { value: "terracotta", label: "Терракота", swatch: "#C45D3E" },
  { value: "cobalt", label: "Синий", swatch: "#2563EB" },
  { value: "emerald", label: "Изумруд", swatch: "#0F766E" },
  { value: "burgundy", label: "Бордовый", swatch: "#9F1239" },
  { value: "amber", label: "Янтарный", swatch: "#B45309" },
];

const FONT_OPTIONS: Array<{ value: UiFontPreset; label: string }> = [
  { value: "sans", label: "Golos Text" },
  { value: "system", label: "Системный" },
  { value: "serif", label: "Serif" },
];

const DENSITY_OPTIONS: Array<{ value: UiDensity; label: string }> = [
  { value: "compact", label: "Компактно" },
  { value: "default", label: "Обычно" },
  { value: "comfortable", label: "Просторно" },
];

interface SettingsAppearanceSectionProps {
  theme: ThemeMode;
  uiScale: number;
  editorPaperDark: boolean;
  reducedMotion: boolean;
  onThemeChange: (mode: ThemeMode) => void;
  onUiScaleChange: (scale: number) => void;
  onPaperDarkChange: (dark: boolean) => void;
  onReducedMotionChange: (enabled: boolean) => void;
}

export function SettingsAppearanceSection({
  theme,
  uiScale,
  editorPaperDark,
  reducedMotion,
  onThemeChange,
  onUiScaleChange,
  onPaperDarkChange,
  onReducedMotionChange,
}: SettingsAppearanceSectionProps) {
  const { palette, accent, uiFont, density, setPalette, setAccent, setUiFont, setDensity, resetAppearance } = useThemeStore();

  return (
    <div className="flex flex-col gap-7">
      <SettingsGroup
        title="Внешний вид и цвета"
        description="Настройте тему, цветовую палитру поверхностей и акцент интерфейса"
        action={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => { resetAppearance(); toast("Оформление сброшено к стандарту"); }}
          >
            Сбросить цвета
          </Button>
        }
      >
        <SettingsRow label="Режим темы" description="Светлое, тёмное или системное оформление">
          <div className="inline-flex w-fit rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={theme === opt.value}
                onClick={() => onThemeChange(opt.value)}
                className={[
                  "h-7 cursor-pointer rounded-[4px] px-3 text-[12px]",
                  theme === opt.value
                    ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]"
                    : "font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </SettingsRow>

        <SettingsRow
          label="Цветовая палитра интерфейса"
          description="Оттенок фона, боковой панели и карточек в светлой и тёмной теме"
          stacked
        >
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {PALETTE_OPTIONS.map((opt) => {
              const active = palette === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPalette(opt.value)}
                  className={[
                    "flex cursor-pointer flex-col items-start gap-2 rounded-[8px] border p-2.5 text-left transition-colors",
                    active
                      ? "border-[var(--text-primary)] bg-[var(--bg-hover)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]",
                  ].join(" ")}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="h-4 w-4 rounded-full border border-[var(--border-hairline)]" style={{ backgroundColor: opt.light }} />
                    <span className="h-4 w-4 rounded-full border border-[var(--border-hairline)]" style={{ backgroundColor: opt.dark }} />
                  </div>
                  <span className="text-[12px] font-medium text-[var(--text-primary)]">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </SettingsRow>

        <SettingsRow
          label="Акцентный цвет"
          description="Цвет главных кнопок и активных переключателей"
          stacked
        >
          <div className="flex flex-wrap gap-2">
            {ACCENT_OPTIONS.map((opt) => {
              const active = accent === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAccent(opt.value)}
                  className={[
                    "inline-flex h-8 cursor-pointer items-center gap-2 rounded-[6px] border px-2.5 text-[12px] transition-colors",
                    active
                      ? "border-[var(--text-primary)] bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  <span
                    className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white/25"
                    style={{ backgroundColor: opt.swatch }}
                  >
                    {active && <Check width={9} height={9} strokeWidth={2.5} className="text-white" />}
                  </span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </SettingsRow>

        <SettingsRow label="Лист документа A4 в тёмной теме" description="Цвет бумаги в редакторе при тёмной теме">
          <div className="inline-flex w-fit rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
            {[
              { dark: false, label: "Белый лист" },
              { dark: true, label: "Тёмный лист" },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                aria-pressed={editorPaperDark === opt.dark}
                onClick={() => onPaperDarkChange(opt.dark)}
                className={[
                  "h-7 cursor-pointer rounded-[4px] px-3 text-[12px]",
                  editorPaperDark === opt.dark
                    ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]"
                    : "font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="Типографика и масштаб" description="Размер, шрифт и плотность интерфейса">
        <SettingsRow label="Шрифт интерфейса" description="Основная гарнитура меню, чата и карточек">
          <div className="inline-flex w-fit rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
            {FONT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={uiFont === opt.value}
                onClick={() => setUiFont(opt.value)}
                className={[
                  "h-7 cursor-pointer rounded-[4px] px-2.5 text-[12px]",
                  uiFont === opt.value
                    ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]"
                    : "font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </SettingsRow>

        <SettingsRow label="Плотность текста" description="Базовый кегль интерфейса">
          <div className="inline-flex w-fit rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
            {DENSITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={density === opt.value}
                onClick={() => setDensity(opt.value)}
                className={[
                  "h-7 cursor-pointer rounded-[4px] px-2.5 text-[12px]",
                  density === opt.value
                    ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]"
                    : "font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </SettingsRow>

        <SettingsRow label="Масштаб интерфейса" description="Ctrl + / Ctrl − / Ctrl 0">
          <div className="inline-flex w-fit flex-wrap gap-0.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
            {UI_SCALE_PRESETS.map((preset) => {
              const active = Math.abs(uiScale - preset) < 0.01;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUiScaleChange(preset)}
                  className={[
                    "tabular-nums h-7 cursor-pointer rounded-[4px] px-2 text-[12px]",
                    active
                      ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]"
                      : "font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  {Math.round(preset * 100)}%
                </button>
              );
            })}
          </div>
        </SettingsRow>

        <SettingsRow label="Уменьшить анимации" description="Отключает плавные переходы и появление панелей">
          <SettingsSwitch
            checked={reducedMotion}
            onChange={onReducedMotionChange}
            ariaLabel="Уменьшить анимации"
          />
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
}
