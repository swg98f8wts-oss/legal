import { resolveCodeId } from "@/lib/citations";

const CODE_SHORT_NAMES: Record<string, string> = {
  GK_RF: "ГК РФ", APK_RF: "АПК РФ", GPK_RF: "ГПК РФ", KAS_RF: "КАС РФ",
  TK_RF: "ТК РФ", NK_RF: "НК РФ", UK_RF: "УК РФ", KOAP_RF: "КоАП РФ",
  SK_RF: "СК РФ", ZHK_RF: "ЖК РФ", ZOZPP: "ЗоЗПП", CONSTITUTION: "Конституция РФ",
};

export const COURT_LEVEL_LABELS: Record<string, string> = {
  supreme: "ВС РФ", plenum: "Пленум", cassation: "Кассация",
  appeal: "Апелляция", first: "Первая инстанция",
};

export const CATEGORY_LABELS: Record<string, string> = {
  civil: "Гражданские", arbitration: "Арбитражные",
  consumer: "Потребители", labor: "Трудовые",
};

export const LEVEL_OPTIONS = [
  { value: "", label: "Все инстанции" },
  { value: "supreme", label: "ВС РФ" },
  { value: "plenum", label: "Пленум" },
  { value: "cassation", label: "Кассация" },
  { value: "appeal", label: "Апелляция" },
  { value: "first", label: "Первая инстанция" },
];

export const CATEGORY_OPTIONS = [
  { value: "", label: "Все категории" },
  { value: "civil", label: "Гражданские" },
  { value: "arbitration", label: "Арбитражные" },
  { value: "consumer", label: "Потребители" },
  { value: "labor", label: "Трудовые" },
];

export function parseArticleTag(raw: string): { codeId: string; articleNum: string; label: string } | null {
  const [codeId, articleNum] = raw.split(":");
  if (!codeId || !articleNum) return null;
  return { codeId, articleNum, label: `ст. ${articleNum} ${CODE_SHORT_NAMES[codeId] ?? codeId}` };
}

export function normalizeArticleFilter(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (trimmed.includes(":")) return trimmed;
  const match = trimmed.match(/^(?:ст\.?\s*)?([0-9]+(?:\.[0-9]+)?)\s+(.+)$/i);
  if (match) {
    const rawCode = match[2].trim();
    const asciiUpper = rawCode.toUpperCase();
    if (asciiUpper in CODE_SHORT_NAMES) return `${asciiUpper}:${match[1]}`;
    const codeId = resolveCodeId(rawCode);
    if (codeId) return `${codeId}:${match[1]}`;
  }
  return trimmed;
}
