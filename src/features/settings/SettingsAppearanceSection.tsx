import type { ThemeMode } from "@/lib/theme";
import { UI_SCALE_PRESETS } from "@/store/useThemeStore";

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: "light", label: "Светлая" },
  { value: "dark", label: "Тёмная" },
  { value: "system", label: "Как в системе" },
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
  return (
    <section className="flex flex-col gap-5 border-b border-[var(--border-hairline)] pb-7">
      <h2 className="text-[18px] font-normal text-[var(--text-primary)]">Оформление</h2>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] text-[var(--text-secondary)]">Тема интерфейса</span>
        <div className="inline-flex w-fit rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
          {THEME_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={theme === opt.value}
              onClick={() => onThemeChange(opt.value)}
              className={[
                "h-7 cursor-pointer rounded-[4px] px-3 text-[13px]",
                theme === opt.value
                  ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]"
                  : "font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[13px] text-[var(--text-secondary)]">Масштаб интерфейса</span>
          <span className="text-[12px] text-[var(--text-muted)]">Ctrl + / Ctrl − / Ctrl 0</span>
        </div>
        <div className="inline-flex w-fit flex-wrap gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
          {UI_SCALE_PRESETS.map((preset) => {
            const active = Math.abs(uiScale - preset) < 0.01;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={active}
                onClick={() => onUiScaleChange(preset)}
                className={[
                  "tabular-nums h-7 cursor-pointer rounded-[4px] px-2.5 text-[12px]",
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
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] text-[var(--text-secondary)]">
          Лист документа A4 в тёмной теме
        </span>
        <div className="inline-flex w-fit rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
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
                "h-7 cursor-pointer rounded-[4px] px-3 text-[13px]",
                editorPaperDark === opt.dark
                  ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]"
                  : "font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <label className="flex w-fit cursor-pointer items-center gap-2.5 text-[14px] text-[var(--text-primary)]">
        <input
          type="checkbox"
          checked={reducedMotion}
          onChange={(e) => onReducedMotionChange(e.target.checked)}
          className="h-4 w-4 cursor-pointer accent-[var(--text-primary)]"
        />
        <span>Уменьшить анимации</span>
      </label>
    </section>
  );
}
