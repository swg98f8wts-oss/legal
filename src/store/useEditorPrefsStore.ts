import { create } from "zustand";
import type { PageMargins } from "@/features/editor/MarginsModal";

export type MarginPresetId = "gost" | "word" | "narrow";
export type AutosaveDelayMs = 1500 | 3000 | 5000;

export const DOC_FONT_PRESETS = [
  "Times New Roman",
  "PT Serif",
  "Georgia",
  "Calibri",
  "Arial",
] as const;

export const MARGIN_PRESET_MAP: Record<MarginPresetId, PageMargins> = {
  gost: { topMm: 20, rightMm: 15, bottomMm: 20, leftMm: 30 },
  word: { topMm: 25.4, rightMm: 25.4, bottomMm: 25.4, leftMm: 25.4 },
  narrow: { topMm: 12.7, rightMm: 12.7, bottomMm: 12.7, leftMm: 12.7 },
};

const STORAGE_KEY = "legal:editor-prefs-v1";

interface PersistedPrefs {
  defaultDocFont: string;
  defaultMarginPreset: MarginPresetId;
  defaultSpellcheck: boolean;
  autosaveDelayMs: AutosaveDelayMs;
  greetByName: boolean;
}

const DEFAULTS: PersistedPrefs = {
  defaultDocFont: "Times New Roman",
  defaultMarginPreset: "gost",
  defaultSpellcheck: true,
  autosaveDelayMs: 1500,
  greetByName: true,
};

function loadPrefs(): PersistedPrefs {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const p = JSON.parse(raw) as Partial<PersistedPrefs>;
    return {
      defaultDocFont: typeof p.defaultDocFont === "string" && p.defaultDocFont.trim() ? p.defaultDocFont : DEFAULTS.defaultDocFont,
      defaultMarginPreset: p.defaultMarginPreset === "word" || p.defaultMarginPreset === "narrow" ? p.defaultMarginPreset : "gost",
      defaultSpellcheck: typeof p.defaultSpellcheck === "boolean" ? p.defaultSpellcheck : DEFAULTS.defaultSpellcheck,
      autosaveDelayMs: p.autosaveDelayMs === 3000 || p.autosaveDelayMs === 5000 ? p.autosaveDelayMs : 1500,
      greetByName: typeof p.greetByName === "boolean" ? p.greetByName : DEFAULTS.greetByName,
    };
  } catch {
    return DEFAULTS;
  }
}

function savePrefs(next: PersistedPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

interface EditorPrefsState extends PersistedPrefs {
  setDefaultDocFont: (font: string) => void;
  setDefaultMarginPreset: (preset: MarginPresetId) => void;
  setDefaultSpellcheck: (enabled: boolean) => void;
  setAutosaveDelayMs: (ms: AutosaveDelayMs) => void;
  setGreetByName: (enabled: boolean) => void;
  resetPrefs: () => void;
}

const initial = loadPrefs();

export const useEditorPrefsStore = create<EditorPrefsState>((set, get) => {
  const update = (patch: Partial<PersistedPrefs>) => {
    const cur = get();
    const next: PersistedPrefs = {
      defaultDocFont: patch.defaultDocFont ?? cur.defaultDocFont,
      defaultMarginPreset: patch.defaultMarginPreset ?? cur.defaultMarginPreset,
      defaultSpellcheck: patch.defaultSpellcheck ?? cur.defaultSpellcheck,
      autosaveDelayMs: patch.autosaveDelayMs ?? cur.autosaveDelayMs,
      greetByName: patch.greetByName ?? cur.greetByName,
    };
    savePrefs(next);
    set(next);
  };

  return {
    ...initial,
    setDefaultDocFont: (defaultDocFont) => update({ defaultDocFont }),
    setDefaultMarginPreset: (defaultMarginPreset) => update({ defaultMarginPreset }),
    setDefaultSpellcheck: (defaultSpellcheck) => update({ defaultSpellcheck }),
    setAutosaveDelayMs: (autosaveDelayMs) => update({ autosaveDelayMs }),
    setGreetByName: (greetByName) => update({ greetByName }),
    resetPrefs: () => {
      savePrefs(DEFAULTS);
      set(DEFAULTS);
    },
  };
});
