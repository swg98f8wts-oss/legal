import { create } from "zustand";
import { ipc } from "@/lib/ipc";
import { applyTheme, getStoredTheme, type ThemeMode } from "@/lib/theme";

function hasTauriInternals(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const REDUCED_MOTION_KEY = "legal:reduced-motion";
const UI_SCALE_KEY = "legal:ui-scale";
const PAPER_DARK_KEY = "legal:editor-paper-dark";
const PALETTE_KEY = "legal:ui-palette";
const ACCENT_KEY = "legal:ui-accent";
const UI_FONT_KEY = "legal:ui-font";
const DENSITY_KEY = "legal:ui-density";
export const DEFAULT_UI_SCALE = 1.1;
export const UI_SCALE_PRESETS = [0.85, 0.95, 1.0, 1.1, 1.2, 1.3, 1.4] as const;

export type UiPalette = "harvey" | "claude" | "slate" | "forest" | "obsidian";
export type UiAccent = "monochrome" | "terracotta" | "cobalt" | "emerald" | "burgundy" | "amber";
export type UiFontPreset = "sans" | "system" | "serif";
export type UiDensity = "compact" | "default" | "comfortable";

function readEnum<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key) as T | null;
    return raw && allowed.includes(raw) ? raw : fallback;
  } catch {
    return fallback;
  }
}

function applyRootAttr(attr: string, value: string, defaultValue: string): void {
  if (typeof document === "undefined") return;
  if (value === defaultValue) document.documentElement.removeAttribute(attr);
  else document.documentElement.setAttribute(attr, value);
}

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
  palette: UiPalette;
  accent: UiAccent;
  uiFont: UiFontPreset;
  density: UiDensity;
  reducedMotion: boolean;
  uiScale: number;
  editorPaperDark: boolean;
  setTheme: (theme: ThemeMode) => void;
  setPalette: (palette: UiPalette) => void;
  setAccent: (accent: UiAccent) => void;
  setUiFont: (font: UiFontPreset) => void;
  setDensity: (density: UiDensity) => void;
  setReducedMotion: (enabled: boolean) => void;
  setUiScale: (scale: number, persistDb?: boolean) => void;
  stepUiScale: (delta: number) => number;
  setEditorPaperDark: (dark: boolean) => void;
  resetAppearance: () => void;
  hydrateFromSettings: (theme: string, reducedMotion: boolean, uiScale?: number, editorPaperDark?: boolean) => void;
}

const initReduced = readBool(REDUCED_MOTION_KEY, false);
const initScale = readScale();
const initPaperDark = readBool(PAPER_DARK_KEY, false);
const initPalette = readEnum<UiPalette>(PALETTE_KEY, ["harvey", "claude", "slate", "forest", "obsidian"], "harvey");
const initAccent = readEnum<UiAccent>(ACCENT_KEY, ["monochrome", "terracotta", "cobalt", "emerald", "burgundy", "amber"], "monochrome");
const initUiFont = readEnum<UiFontPreset>(UI_FONT_KEY, ["sans", "system", "serif"], "sans");
const initDensity = readEnum<UiDensity>(DENSITY_KEY, ["compact", "default", "comfortable"], "default");
applyReducedMotion(initReduced);
applyRootAttr("data-palette", initPalette, "harvey");
applyRootAttr("data-accent", initAccent, "monochrome");
applyRootAttr("data-ui-font", initUiFont, "sans");
applyRootAttr("data-density", initDensity, "default");

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: getStoredTheme(),
  palette: initPalette,
  accent: initAccent,
  uiFont: initUiFont,
  density: initDensity,
  reducedMotion: initReduced,
  uiScale: initScale,
  editorPaperDark: initPaperDark,

  setTheme: (theme) => {
    applyTheme(theme);
    syncNativeWindowTheme(theme);
    set({ theme });
  },

  setPalette: (palette) => {
    applyRootAttr("data-palette", palette, "harvey");
    writeStorage(PALETTE_KEY, palette);
    set({ palette });
  },

  setAccent: (accent) => {
    applyRootAttr("data-accent", accent, "monochrome");
    writeStorage(ACCENT_KEY, accent);
    set({ accent });
  },

  setUiFont: (uiFont) => {
    applyRootAttr("data-ui-font", uiFont, "sans");
    writeStorage(UI_FONT_KEY, uiFont);
    set({ uiFont });
  },

  setDensity: (density) => {
    applyRootAttr("data-density", density, "default");
    writeStorage(DENSITY_KEY, density);
    set({ density });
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

  resetAppearance: () => {
    applyRootAttr("data-palette", "harvey", "harvey");
    applyRootAttr("data-accent", "monochrome", "monochrome");
    applyRootAttr("data-ui-font", "sans", "sans");
    applyRootAttr("data-density", "default", "default");
    writeStorage(PALETTE_KEY, "harvey");
    writeStorage(ACCENT_KEY, "monochrome");
    writeStorage(UI_FONT_KEY, "sans");
    writeStorage(DENSITY_KEY, "default");
    set({ palette: "harvey", accent: "monochrome", uiFont: "sans", density: "default" });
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
