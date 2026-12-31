import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { de } from "./de";
import { en, type Dict } from "./en";
import { ru } from "./ru";

export type Locale = "en" | "ru" | "de";

export const LOCALES: { code: Locale; label: string; short: string }[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "ru", label: "Русский", short: "RU" },
  { code: "de", label: "Deutsch", short: "DE" },
];

const DICTS: Record<Locale, Dict> = { en, ru, de };
const STORAGE_KEY = "legal-site-lang";

function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "ru" || value === "de";
}

function localeFromPath(pathname: string): Locale {
  const first = pathname.split("/").filter(Boolean)[0];
  return isLocale(first) ? first : "en";
}

function pathForLocale(locale: Locale): string {
  return locale === "en" ? "/" : `/${locale}`;
}

function readStored(): Locale | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

function browserLocale(): Locale {
  const list = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of list) {
    const base = tag.toLowerCase().split("-")[0];
    if (isLocale(base)) return base;
  }
  return "en";
}

/** Resolve the first locale synchronously so the page never flashes the wrong language. */
function initialLocale(): Locale {
  if (typeof window === "undefined") return "en";
  const fromPath = localeFromPath(window.location.pathname);
  if (fromPath !== "en" || window.location.pathname !== "/") return fromPath;
  const preferred = readStored() ?? browserLocale();
  if (preferred !== "en") {
    window.history.replaceState(null, "", pathForLocale(preferred) + window.location.hash);
  }
  return preferred;
}

function applyDocumentLocale(locale: Locale, dict: Dict) {
  document.documentElement.lang = locale;
  document.title = dict.meta.title;
  const canonical = document.querySelector('link[rel="canonical"]');
  canonical?.setAttribute("href", `${window.location.origin}${pathForLocale(locale)}`);
  document.querySelector('meta[name="description"]')?.setAttribute("content", dict.meta.description);
  document.querySelector('meta[property="og:title"]')?.setAttribute("content", dict.meta.title);
  document
    .querySelector('meta[property="og:description"]')
    ?.setAttribute("content", dict.meta.description);
}

type I18nValue = { locale: Locale; t: Dict; setLocale: (next: Locale) => void };

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const t = DICTS[locale];

  useEffect(() => {
    applyDocumentLocale(locale, t);
  }, [locale, t]);

  useEffect(() => {
    const onPop = () => setLocaleState(localeFromPath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage can be unavailable in private mode */
    }
    window.history.pushState(null, "", pathForLocale(next) + window.location.hash);
    setLocaleState(next);
  }, []);

  return <I18nContext.Provider value={{ locale, t, setLocale }}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}
