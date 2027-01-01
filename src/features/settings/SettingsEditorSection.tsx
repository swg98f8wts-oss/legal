import { Button } from "@/components/ui/Button";
import { SettingsGroup, SettingsRow, SettingsSwitch } from "@/features/settings/SettingsRow";
import {
  DOC_FONT_PRESETS,
  useEditorPrefsStore,
  type AutosaveDelayMs,
  type MarginPresetId,
} from "@/store/useEditorPrefsStore";
import { toast } from "@/store/useToastStore";

interface SettingsEditorSectionProps {
  editorPaperDark: boolean;
  onPaperDarkChange: (dark: boolean) => void;
}

const MARGIN_OPTIONS: Array<{ value: MarginPresetId; label: string }> = [
  { value: "gost", label: "ГОСТ РФ (20 / 15 / 20 / 30 мм)" },
  { value: "word", label: "Обычные Word (25,4 мм)" },
  { value: "narrow", label: "Узкие (12,7 мм)" },
];

const AUTOSAVE_OPTIONS: Array<{ value: AutosaveDelayMs; label: string }> = [
  { value: 1500, label: "1,5 сек" },
  { value: 3000, label: "3 сек" },
  { value: 5000, label: "5 сек" },
];

export function SettingsEditorSection({
  editorPaperDark,
  onPaperDarkChange,
}: SettingsEditorSectionProps) {
  const {
    defaultDocFont,
    defaultMarginPreset,
    defaultSpellcheck,
    autosaveDelayMs,
    setDefaultDocFont,
    setDefaultMarginPreset,
    setDefaultSpellcheck,
    setAutosaveDelayMs,
    resetPrefs,
  } = useEditorPrefsStore();

  return (
    <div className="flex flex-col gap-7">
      <SettingsGroup
        title="Редактор документов A4"
        description="Параметры по умолчанию для новых и открываемых документов"
        action={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              resetPrefs();
              onPaperDarkChange(false);
              toast("Настройки редактора сброшены");
            }}
          >
            Сбросить
          </Button>
        }
      >
        <SettingsRow
          label="Лист документа A4 в тёмной теме"
          description="Выберите классический белый лист или тёмную бумагу для работы вечером"
        >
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

        <SettingsRow
          label="Шрифт документа по умолчанию"
          description="Применяется к листу A4 при открытии редактора"
        >
          <select
            aria-label="Шрифт документа по умолчанию"
            value={defaultDocFont}
            onChange={(e) => {
              setDefaultDocFont(e.target.value);
              toast(`Шрифт по умолчанию: ${e.target.value}`);
            }}
            className="h-8 min-w-[190px] cursor-pointer rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
          >
            {DOC_FONT_PRESETS.map((font) => (
              <option key={font} value={font}>{font}</option>
            ))}
          </select>
        </SettingsRow>

        <SettingsRow
          label="Поля страницы по умолчанию"
          description="Стандарт ГОСТ РФ рекомендован для процессуальных документов"
        >
          <select
            aria-label="Поля страницы по умолчанию"
            value={defaultMarginPreset}
            onChange={(e) => setDefaultMarginPreset(e.target.value as MarginPresetId)}
            className="h-8 min-w-[210px] cursor-pointer rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
          >
            {MARGIN_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </SettingsRow>

        <SettingsRow
          label="Проверка русской орфографии"
          description="Подчёркивать опечатки при открытии документа"
        >
          <SettingsSwitch
            checked={defaultSpellcheck}
            onChange={setDefaultSpellcheck}
            ariaLabel="Проверка русской орфографии по умолчанию"
          />
        </SettingsRow>

        <SettingsRow
          label="Интервал автосохранения"
          description="Задержка после последнего ввода текста до сохранения в базу"
        >
          <div className="inline-flex w-fit rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
            {AUTOSAVE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={autosaveDelayMs === opt.value}
                onClick={() => setAutosaveDelayMs(opt.value)}
                className={[
                  "tabular-nums h-7 cursor-pointer rounded-[4px] px-2.5 text-[12px]",
                  autosaveDelayMs === opt.value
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
    </div>
  );
}
