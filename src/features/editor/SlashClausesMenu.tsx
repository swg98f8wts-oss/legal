import { useEffect } from "react";
import type { TipTapDocJson } from "@/types/legal";

export interface SlashClauseBlock {
  id: string;
  label: string;
  description: string;
  nodes: TipTapDocJson[];
}

export const SLASH_BLOCKS: SlashClauseBlock[] = [
  {
    id: "header",
    label: "Шапка иска",
    description: "Суд, истец, ответчик, цена иска, госпошлина",
    nodes: [
      { type: "paragraph", attrs: { textAlign: "right" }, content: [{ type: "text", text: "В {{court.name}}" }] },
      { type: "paragraph", attrs: { textAlign: "right" }, content: [{ type: "text", text: "Истец: {{client.name}}, ИНН {{client.inn}}, адрес: {{client.address}}" }] },
      { type: "paragraph", attrs: { textAlign: "right" }, content: [{ type: "text", text: "Ответчик: [Наименование, ИНН, адрес]" }] },
      { type: "paragraph", attrs: { textAlign: "right" }, content: [{ type: "text", text: "Цена иска: {{claim.amount}}" }] },
      { type: "paragraph", attrs: { textAlign: "right" }, content: [{ type: "text", text: "Госпошлина: {{state_duty}}" }] },
    ],
  },
  {
    id: "duty",
    label: "Расчёт цены иска и госпошлины",
    description: "Структура основного долга, процентов и госпошлины",
    nodes: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Расчёт цены иска и государственной пошлины" }] },
      { type: "paragraph", content: [{ type: "text", text: "1. Основной долг: [сумма] ₽." }] },
      { type: "paragraph", content: [{ type: "text", text: "2. Проценты по ст. 395 ГК РФ / неустойка: [сумма] ₽." }] },
      { type: "paragraph", content: [{ type: "text", text: "3. Государственная пошлина (пп. 1 п. 1 ст. 333.19 НК РФ): [сумма] ₽." }] },
    ],
  },
  {
    id: "jurisdiction",
    label: "Подсудность",
    description: "Обоснование подсудности спора",
    nodes: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Подсудность спора" }] },
      { type: "paragraph", content: [{ type: "text", text: "Настоящий спор подсуден указанному суду в соответствии со ст. 28 ГПК РФ (либо договорной подсудностью сторон)." }] },
    ],
  },
  {
    id: "prayer",
    label: "Просительная часть",
    description: "ПРОШУ СУД — список исковых требований",
    nodes: [
      { type: "heading", attrs: { level: 2, textAlign: "center" }, content: [{ type: "text", text: "ПРОШУ СУД:" }] },
      {
        type: "orderedList",
        content: [
          { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Взыскать с Ответчика в пользу Истца сумму основного долга в размере [сумма] ₽." }] }] },
          { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Взыскать расходы по уплате государственной пошлины в размере [сумма] ₽." }] }] },
        ],
      },
    ],
  },
  {
    id: "attachments",
    label: "Приложения",
    description: "Нумерованный перечень прилагаемых документов",
    nodes: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Приложения:" }] },
      {
        type: "orderedList",
        content: [
          { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Документ об уплате государственной пошлины." }] }] },
          { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Уведомление о вручении копии заявления Ответчику." }] }] },
          { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Доверенность представителя и копии доказательств по делу." }] }] },
        ],
      },
    ],
  },
  {
    id: "requisites",
    label: "Реквизиты сторон",
    description: "Таблица реквизитов и подписей сторон",
    nodes: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Реквизиты и подписи сторон" }] },
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Сторона 1" }] }] },
              { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Сторона 2" }] }] },
            ],
          },
          {
            type: "tableRow",
            content: [
              { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "{{client.name}}\nИНН {{client.inn}}, ОГРН {{client.ogrn}}\n{{client.address}}" }] }] },
              { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "[Наименование контрагента]\nИНН [ИНН], ОГРН [ОГРН]\n[Адрес]" }] }] },
            ],
          },
        ],
      },
    ],
  },
];

interface SlashClausesMenuProps {
  onSelect: (block: SlashClauseBlock) => void;
  onClose: () => void;
}

export function SlashClausesMenu({ onSelect, onClose }: SlashClausesMenuProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      role="menu"
      aria-label="Вставка юридического блока"
      className="no-print absolute left-0 top-10 z-30 w-[300px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
      style={{ boxShadow: "var(--shadow-popover)" }}
    >
      <div className="flex items-center justify-between px-2 py-1 text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
        <span>Юридические блоки (/)</span>
        <button type="button" onClick={onClose} className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]">
          Esc
        </button>
      </div>
      {SLASH_BLOCKS.map((block) => (
        <button
          key={block.id}
          type="button"
          role="menuitem"
          onClick={() => onSelect(block)}
          className="flex w-full cursor-pointer flex-col rounded-[4px] px-2.5 py-1.5 text-left transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-hover)]"
        >
          <span className="text-[13px] font-medium text-[var(--text-primary)]">{block.label}</span>
          <span className="text-[11px] font-normal text-[var(--text-muted)]">{block.description}</span>
        </button>
      ))}
    </div>
  );
}
