import nspell from "nspell";

type NSpellInstance = {
  correct: (word: string) => boolean;
  suggest: (word: string) => string[];
  add: (word: string) => void;
};

const PERSONAL_DICT_KEY = "legal:personal-dict-ru";

const LEGAL_WHITELIST = new Set([
  "рф", "гк", "апк", "гпк", "кас", "тк", "нк", "ук", "коап", "ск", "жк", "зозпп",
  "ооо", "пао", "ао", "зао", "оао", "ип", "инн", "огрн", "огрнип", "кпп", "бик",
  "вс", "кс", "сою", "фз", "фкз", "цб", "мвд", "фнс", "фссп", "росреестр",
  "ст", "пп", "ч", "п", "г", "ул", "д", "кв", "оф", "стр", "корп", "тел", "эл",
  "руб", "коп", "тыс", "млн", "млрд", "др", "пр", "гост", "егрюл", "егрип", "егрн",
  "госпошлина", "госпошлины", "госпошлину", "госпошлиной", "досудебный", "досудебного",
  "досудебном", "досудебная", "досудебную", "доверитель", "доверителя", "доверителю",
  "контрагент", "контрагента", "подсудность", "подсудности", "неустойка", "неустойки",
  "неустойку", "неустойкой", "пени", "проценты", "процентов", "расписка", "автошапка",
]);

let instance: NSpellInstance | null = null;
let loadPromise: Promise<NSpellInstance | null> | null = null;
const customWords = new Set<string>(loadPersonalWords());

function loadPersonalWords(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PERSONAL_DICT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((w): w is string => typeof w === "string") : [];
  } catch {
    return [];
  }
}

export function getLoadedSpellchecker(): NSpellInstance | null {
  return instance;
}

export async function ensureRussianSpellchecker(): Promise<NSpellInstance | null> {
  if (instance) return instance;
  if (typeof fetch !== "function" || typeof window === "undefined") return null;
  if (!loadPromise) {
    loadPromise = Promise.all([
      fetch("/dictionaries/ru.aff").then((r) => (r.ok ? r.text() : "")),
      fetch("/dictionaries/ru.dic").then((r) => (r.ok ? r.text() : "")),
    ])
      .then(([aff, dic]) => {
        if (!aff || !dic) return null;
        const sp = nspell(aff, dic) as unknown as NSpellInstance;
        for (const w of customWords) sp.add(w);
        instance = sp;
        return sp;
      })
      .catch(() => null);
  }
  return loadPromise;
}

export function isRussianWordCorrect(word: string): boolean {
  if (!instance) return true;
  if (word.length < 3) return true;
  if (word === word.toUpperCase()) return true;
  const low = word.toLowerCase();
  if (LEGAL_WHITELIST.has(low) || customWords.has(low)) return true;
  return instance.correct(word) || instance.correct(low);
}

export function getRussianSuggestions(word: string): string[] {
  if (!instance) return [];
  return instance.suggest(word).slice(0, 5);
}

export function addWordToPersonalDict(word: string): void {
  const low = word.toLowerCase().trim();
  if (!low) return;
  customWords.add(low);
  instance?.add(low);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PERSONAL_DICT_KEY, JSON.stringify(Array.from(customWords)));
    } catch {
      // ignore storage errors
    }
  }
}
