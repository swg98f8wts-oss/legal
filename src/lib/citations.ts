import type { LawPeekRef } from "@/types/legal";

export interface CitationMatch extends LawPeekRef {
  raw: string;
  start: number;
  end: number;
}

const CODE_ALIAS_MAP: Array<[RegExp, string]> = [
  [/гражданск\S+\s+кодекс/i, "GK_RF"],
  [/арбитражн\S+\s+процессуальн\S+\s+кодекс/i, "APK_RF"],
  [/гражданск\S+\s+процессуальн\S+\s+кодекс/i, "GPK_RF"],
  [/административн\S+\s+судопроизводств/i, "KAS_RF"],
  [/трудов\S+\s+кодекс/i, "TK_RF"],
  [/налогов\S+\s+кодекс/i, "NK_RF"],
  [/уголовн\S+\s+кодекс/i, "UK_RF"],
  [/административн\S+\s+правонарушен/i, "KOAP_RF"],
  [/семейн\S+\s+кодекс/i, "SK_RF"],
  [/жилищн\S+\s+кодекс/i, "ZHK_RF"],
  [/защите\s+прав\s+потребител|зозпп/i, "ZOZPP"],
  [/конституц/i, "CONSTITUTION"],
  [/^коап(\s+рф)?$/i, "KOAP_RF"],
  [/^гпк(\s+рф)?$/i, "GPK_RF"],
  [/^апк(\s+рф)?$/i, "APK_RF"],
  [/^кас(\s+рф)?$/i, "KAS_RF"],
  [/^гк(\s+рф)?$/i, "GK_RF"],
  [/^тк(\s+рф)?$/i, "TK_RF"],
  [/^нк(\s+рф)?$/i, "NK_RF"],
  [/^ук(\s+рф)?$/i, "UK_RF"],
  [/^ск(\s+рф)?$/i, "SK_RF"],
  [/^жк(\s+рф)?$/i, "ZHK_RF"],
];

const CODE_PATTERN = [
  "Гражданского\\s+кодекса\\s+Российской\\s+Федерации",
  "Гражданского\\s+кодекса\\s+РФ",
  "Арбитражного\\s+процессуального\\s+кодекса\\s+РФ",
  "Гражданского\\s+процессуального\\s+кодекса\\s+РФ",
  "Трудового\\s+кодекса\\s+РФ",
  "Налогового\\s+кодекса\\s+РФ",
  "Уголовного\\s+кодекса\\s+РФ",
  "Семейного\\s+кодекса\\s+РФ",
  "Жилищного\\s+кодекса\\s+РФ",
  "Закона\\s+РФ\\s+[«\"]О\\s+защите\\s+прав\\s+потребителей[»\"]",
  "Закона\\s+[«\"]О\\s+защите\\s+прав\\s+потребителей[»\"]",
  "Закона\\s+РФ\\s+о\\s+защите\\s+прав\\s+потребителей",
  "Закона\\s+о\\s+защите\\s+прав\\s+потребителей",
  "Конституции\\s+Российской\\s+Федерации",
  "Конституции\\s+РФ",
  "КоАП\\s+РФ",
  "ЗоЗПП",
  "ГПК\\s+РФ",
  "АПК\\s+РФ",
  "КАС\\s+РФ",
  "ГК\\s+РФ",
  "ТК\\s+РФ",
  "НК\\s+РФ",
  "УК\\s+РФ",
  "СК\\s+РФ",
  "ЖК\\s+РФ",
].join("|");

const CITATION_SOURCE =
  `(?:(?:пп\\.|подп\\.)\\s*(?:[0-9]+(?:\\.[0-9]+)?|[а-яё])\\s+)?` +
  `(?:(?:п\\.|ч\\.|пункт(?:а|ом|е|у)?|част(?:и|ью|ь)?)\\s*([0-9]+(?:\\.[0-9]+)?)\\s+)?` +
  `(?:ст\\.|стать(?:и|ей|е|ю))\\s*([0-9]+(?:\\.[0-9]+)?)\\s+` +
  `(${CODE_PATTERN})`;

export function resolveCodeId(rawCode: string): string | null {
  const normalized = rawCode.replace(/[«»"]/g, "").replace(/\s+/g, " ").trim();
  for (const [pattern, codeId] of CODE_ALIAS_MAP) {
    if (pattern.test(normalized)) return codeId;
  }
  return null;
}

export function findCitationsInText(text: string): CitationMatch[] {
  const regex = new RegExp(CITATION_SOURCE, "gi");
  const results: CitationMatch[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const [raw, clauseNum, articleNum, rawCode] = match;
    const codeId = resolveCodeId(rawCode);
    if (!codeId) continue;
    const item: CitationMatch = {
      raw,
      start: match.index,
      end: match.index + raw.length,
      codeId,
      articleNum,
    };
    if (clauseNum) item.clauseNum = clauseNum;
    results.push(item);
  }
  return results;
}
