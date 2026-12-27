import type { ClientRecord, LawyerProfile, PenaltyResult, TipTapDocJson } from "@/types/legal";

export const PARTY_ROLES = ["Истец", "Ответчик", "Заявитель", "Заказчик", "Исполнитель"] as const;
export type PartyRole = (typeof PARTY_ROLES)[number];

interface TipTapNode {
  type: string;
  attrs?: Record<string, unknown>;
  text?: string;
  marks?: Array<Record<string, unknown>>;
  content?: TipTapNode[];
}

const HEADER_LINE_RE =
  /^(В\s|Истец:|Ответчик:|Заявитель:|Заказчик:|Исполнитель:|Третье лицо:|Дело\s*№|ИНН\s|Адрес:|Тел\.?:|Представитель:|Цена иска:|Госпошлина:)/i;
const AUTO_CLIENT_LINE_RE =
  /^(Истец:|Заявитель:|Заказчик:|Исполнитель:|ИНН\s|Адрес:|Тел\.?:|Представитель:)/i;
const COURT_LINE_RE = /^В\s/i;
const DUTY_LINE_RE = /^(Цена иска|Госпошлина):/i;

export function formatRubles(kopecks: number): string {
  return `${(kopecks / 100).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽`;
}

function rightParagraph(text: string): TipTapNode {
  return { type: "paragraph", attrs: { textAlign: "right" }, content: [{ type: "text", text }] };
}

function plainTextOf(node: TipTapNode): string {
  return node.text ?? (node.content ?? []).map(plainTextOf).join("");
}

function replaceVarsInNode(node: TipTapNode, vars: Record<string, string>): TipTapNode {
  const next: TipTapNode = { ...node };
  if (typeof next.text === "string") {
    let text = next.text;
    for (const [k, v] of Object.entries(vars)) {
      if (text.includes(`{{${k}}}`)) text = text.split(`{{${k}}}`).join(v);
    }
    next.text = text;
  }
  if (Array.isArray(next.content)) next.content = next.content.map((c) => replaceVarsInNode(c, vars));
  return next;
}

export function substituteClientTokens(
  doc: TipTapDocJson, client: ClientRecord | null, lawyer: LawyerProfile | null, role: PartyRole,
): TipTapDocJson {
  const vars: Record<string, string> = { "party.role": role };
  if (client) {
    Object.assign(vars, {
      "client.name": client.name, "client.inn": client.inn || "—", "client.ogrn": client.ogrn || "—",
      "client.kpp": client.kpp || "—", "client.address": client.address || "—",
      "client.phone": client.phone || "—", "client.email": client.email || "—",
    });
  }
  if (lawyer?.full_name) vars["lawyer.name"] = lawyer.full_name;
  if (lawyer?.firm_name) vars["lawyer.firm"] = lawyer.firm_name;
  return replaceVarsInNode(doc as unknown as TipTapNode, vars) as unknown as TipTapDocJson;
}

function headerBlockEndIndex(content: TipTapNode[]): number {
  let idx = 0;
  while (idx < content.length) {
    const n = content[idx];
    if (n.type !== "paragraph") break;
    const text = plainTextOf(n).trim();
    if (n.attrs?.textAlign === "right" || HEADER_LINE_RE.test(text)) idx += 1;
    else break;
  }
  return idx;
}

export function applyAutoHeader(
  doc: TipTapDocJson,
  client: ClientRecord | null,
  lawyer: LawyerProfile | null,
  role: PartyRole,
  prevClientName?: string | null,
): TipTapDocJson {
  const substituted = substituteClientTokens(doc, client, lawyer, role) as unknown as TipTapNode;
  const content = Array.isArray(substituted.content) ? [...substituted.content] : [];
  const headerEnd = headerBlockEndIndex(content);
  const existing = content.slice(0, headerEnd);

  const trackedNames = [client?.name, prevClientName]
    .filter((s): s is string => Boolean(s && s.trim()));
  const isManagedClientLine = (line: string) =>
    AUTO_CLIENT_LINE_RE.test(line) ||
    (/^Ответчик:/i.test(line) && trackedNames.some((n) => line.includes(n)));

  const courtLines: TipTapNode[] = [];
  const otherLines: TipTapNode[] = [];
  const dutyLines: TipTapNode[] = [];
  for (const node of existing) {
    const text = plainTextOf(node).trim();
    if (!text || isManagedClientLine(text)) continue;
    if (COURT_LINE_RE.test(text)) courtLines.push(node);
    else if (DUTY_LINE_RE.test(text)) dutyLines.push(node);
    else otherLines.push(node);
  }

  const partyLines: TipTapNode[] = [];
  if (client) {
    const ids = [client.inn ? `ИНН ${client.inn}` : "", client.ogrn ? `ОГРН ${client.ogrn}` : ""].filter(Boolean).join(", ");
    partyLines.push(rightParagraph(`${role}: ${client.name}${ids ? `, ${ids}` : ""}`));
    if (client.address) partyLines.push(rightParagraph(`Адрес: ${client.address}`));
  }
  if (lawyer?.full_name) {
    partyLines.push(rightParagraph(`Представитель: ${lawyer.status ? `${lawyer.status} ` : ""}${lawyer.full_name}`));
  }
  return {
    ...substituted,
    content: [...courtLines, ...partyLines, ...otherLines, ...dutyLines, ...content.slice(headerEnd)],
  } as unknown as TipTapDocJson;
}

export function upsertHeaderDutyLines(doc: TipTapDocJson, claimKopecks: number, dutyKopecks: number): TipTapDocJson {
  const root = doc as unknown as TipTapNode;
  const content = Array.isArray(root.content) ? [...root.content] : [];
  const headerEnd = headerBlockEndIndex(content);
  const kept = content.slice(0, headerEnd).filter((n) => !DUTY_LINE_RE.test(plainTextOf(n).trim()));
  const dutyBlock: TipTapNode[] = [];
  if (claimKopecks > 0) dutyBlock.push(rightParagraph(`Цена иска: ${formatRubles(claimKopecks)}`));
  dutyBlock.push(rightParagraph(`Госпошлина: ${formatRubles(dutyKopecks)}`));
  return { ...root, content: [...kept, ...dutyBlock, ...content.slice(headerEnd)] } as unknown as TipTapDocJson;
}

function tableCell(text: string, isHeader = false): TipTapNode {
  return { type: isHeader ? "tableHeader" : "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

export function buildPenaltyTableNode(result: PenaltyResult): TipTapDocJson {
  const headerRow: TipTapNode = {
    type: "tableRow",
    content: ["Период", "Дней", "Ставка", "Расчёт", "Сумма"].map((h) => tableCell(h, true)),
  };
  const bodyRows: TipTapNode[] = result.periods.map((p) => ({
    type: "tableRow",
    content: [
      tableCell(`${p.from} — ${p.to}`), tableCell(String(p.days)), tableCell(`${p.rate_percent}%`),
      tableCell(p.formula), tableCell(formatRubles(p.amount_kopecks)),
    ],
  }));
  const totalRow: TipTapNode = {
    type: "tableRow",
    content: [
      tableCell("Итого", true), tableCell(String(result.total_days), true), tableCell("—", true),
      tableCell(result.legal_basis, true), tableCell(formatRubles(result.total_kopecks), true),
    ],
  };
  return { type: "table", content: [headerRow, ...bodyRows, totalRow] };
}
