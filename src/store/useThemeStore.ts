import { create } from "zustand";
import { ipc } from "@/lib/ipc";
import { applyTheme, getStoredTheme, type ThemeMode } from "@/lib/theme";

function hasTauriInternals(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const REDUCED_MOTION_KEY = "legal:reduced-motion";
const UI_SCALE_KEY = "legal:ui-scale";
const PAPER_DARK_KEY = "legal:editor-paper-dark";
export const DEFAULT_UI_SCALE = 1.1;
export const UI_SCALE_PRESETS = [0.85, 0.95, 1.0, 1.1, 1.2, 1.3, 1.4] as const;

function isThemeMode(value: string): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

function readBool(key: string, fallback: boolean): boolean {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : raw === "true";
  } catch {
    return fallback;
  }
}

function readScale(): number {
  if (typeof window === "undefined") return DEFAULT_UI_SCALE;
  try {
    const n = Number(window.localStorage.getItem(UI_SCALE_KEY));
    return Number.isFinite(n) && n >= 0.8 && n <= 1.5 ? n : DEFAULT_UI_SCALE;
  } catch {
    return DEFAULT_UI_SCALE;
  }
}

function writeStorage(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors
  }
}

export function applyReducedMotion(enabled: boolean): void {
  if (typeof document !== "undefined") {
    if (enabled) document.documentElement.setAttribute("data-reduced-motion", "true");
    else document.documentElement.removeAttribute("data-reduced-motion");
  }
  writeStorage(REDUCED_MOTION_KEY, String(enabled));
}

export function applyUiScale(scale: number): number {
  const clamped = Math.round(Math.min(1.4, Math.max(0.85, scale)) * 100) / 100;
  writeStorage(UI_SCALE_KEY, String(clamped));
  if (hasTauriInternals() && typeof ipc.setUiZoom === "function") {
    void ipc.setUiZoom(clamped).catch(() => {});
  } else if (typeof document !== "undefined") {
    document.documentElement.style.setProperty("zoom", String(clamped));
  }
  return clamped;
}

function syncNativeWindowTheme(theme: ThemeMode): void {
  if (hasTauriInternals() && typeof ipc.setWindowTheme === "function") {
    void ipc.setWindowTheme(theme).catch(() => {});
  }
}

function persistScaleToDb(scale: number): void {
  if (hasTauriInternals() && typeof ipc.getSettings === "function" && typeof ipc.saveSettings === "function") {
    void ipc.getSettings().then((s) => ipc.saveSettings({ ...s, ui_scale: scale })).catch(() => {});
  }
}

export interface ThemeState {
  theme: ThemeMode;
  reducedMotion: boolean;
  uiScale: number;
  editorPaperDark: boolean;
  setTheme: (theme: ThemeMode) => void;
  setReducedMotion: (enabled: boolean) => void;
  setUiScale: (scale: number, persistDb?: boolean) => void;
  stepUiScale: (delta: number) => number;
  setEditorPaperDark: (dark: boolean) => void;
  hydrateFromSettings: (theme: string, reducedMotion: boolean, uiScale?: number, editorPaperDark?: boolean) => void;
}

const initReduced = readBool(REDUCED_MOTION_KEY, false);
const initScale = readScale();
const initPaperDark = readBool(PAPER_DARK_KEY, false);
applyReducedMotion(initReduced);

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: getStoredTheme(),
  reducedMotion: initReduced,
  uiScale: initScale,
  editorPaperDark: initPaperDark,

  setTheme: (theme) => {
    applyTheme(theme);
    syncNativeWindowTheme(theme);
    set({ theme });
  },

  setReducedMotion: (enabled) => {
    applyReducedMotion(enabled);
    set({ reducedMotion: enabled });
  },

  setUiScale: (scale, persistDb = true) => {
    const applied = applyUiScale(scale);
    if (persistDb) persistScaleToDb(applied);
    set({ uiScale: applied });
  },

  stepUiScale: (delta) => {
    const applied = applyUiScale(get().uiScale + delta);
    persistScaleToDb(applied);
    set({ uiScale: applied });
    return applied;
  },

  setEditorPaperDark: (dark) => {
    writeStorage(PAPER_DARK_KEY, String(dark));
    set({ editorPaperDark: dark });
  },

  hydrateFromSettings: (rawTheme, reducedMotion, uiScale, editorPaperDark) => {
    const theme: ThemeMode = isThemeMode(rawTheme) ? rawTheme : "light";
    applyTheme(theme);
    syncNativeWindowTheme(theme);
    applyReducedMotion(reducedMotion);
    const appliedScale = applyUiScale(typeof uiScale === "number" ? uiScale : DEFAULT_UI_SCALE);
    const paperDark = typeof editorPaperDark === "boolean" ? editorPaperDark : false;
    writeStorage(PAPER_DARK_KEY, String(paperDark));
    set({ theme, reducedMotion, uiScale: appliedScale, editorPaperDark: paperDark });
  },
}));

export function subscribeSystemTheme(): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (useThemeStore.getState().theme === "system") applyTheme("system");
  };
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
