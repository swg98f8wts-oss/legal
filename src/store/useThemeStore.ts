import { create } from "zustand";
import { applyTheme, getStoredTheme, type ThemeMode } from "@/lib/theme";

const REDUCED_MOTION_KEY = "legal:reduced-motion";

function isThemeMode(value: string): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

function getStoredReducedMotion(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(REDUCED_MOTION_KEY) === "true";
  } catch {
    return false;
  }
}

export function applyReducedMotion(enabled: boolean): void {
  if (typeof document !== "undefined") {
    if (enabled) {
      document.documentElement.setAttribute("data-reduced-motion", "true");
    } else {
      document.documentElement.removeAttribute("data-reduced-motion");
    }
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(REDUCED_MOTION_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  }
}

export interface ThemeState {
  theme: ThemeMode;
  reducedMotion: boolean;
  setTheme: (theme: ThemeMode) => void;
  setReducedMotion: (enabled: boolean) => void;
  hydrateFromSettings: (theme: string, reducedMotion: boolean) => void;
}

const initialReducedMotion = getStoredReducedMotion();
applyReducedMotion(initialReducedMotion);

export const useThemeStore = create<ThemeState>((set) => ({
  theme: getStoredTheme(),
  reducedMotion: initialReducedMotion,

  setTheme: (theme) => {
    applyTheme(theme);
    set({ theme });
  },

  setReducedMotion: (enabled) => {
    applyReducedMotion(enabled);
    set({ reducedMotion: enabled });
  },

  hydrateFromSettings: (rawTheme, reducedMotion) => {
    const theme: ThemeMode = isThemeMode(rawTheme) ? rawTheme : "light";
    applyTheme(theme);
    applyReducedMotion(reducedMotion);
    set({ theme, reducedMotion });
  },
}));

export function subscribeSystemTheme(): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    const current = useThemeStore.getState().theme;
    if (current === "system") {
      applyTheme("system");
    }
  };
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
