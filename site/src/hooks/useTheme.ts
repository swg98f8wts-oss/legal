import { useEffect, useState } from "react";
import {
  applyTheme,
  getStoredPreference,
  persistPreference,
  resolveTheme,
  type ResolvedTheme,
  type ThemePreference,
} from "../theme";

export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(() =>
    typeof window === "undefined" ? "system" : getStoredPreference(),
  );
  const [theme, setTheme] = useState<ResolvedTheme>(() =>
    typeof window === "undefined" ? "light" : resolveTheme(getStoredPreference()),
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const sync = () => {
      const next = resolveTheme(preference);
      setTheme(next);
      applyTheme(next);
    };

    sync();
    persistPreference(preference);

    const onChange = () => {
      if (preference === "system") sync();
    };

    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [preference]);

  const cycle = () => {
    setPreference((current) =>
      current === "system" ? "light" : current === "light" ? "dark" : "system",
    );
  };

  return { preference, theme, cycle, setPreference };
}
