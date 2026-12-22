import { EditPencil, Page, PageEdit, Plus } from "iconoir-react";
import type { TemplateRecord } from "@/types/legal";

interface DocumentsQuickStartProps {
  templates: TemplateRecord[];
  busyKey: string | null;
  onCreateFromTemplate: (tpl: TemplateRecord) => void;
  onCreateBlank: () => void;
}

const CARDS = [
  { key: "claim", category: "claim", title: "Исковое заявление", sub: "Шапка суда, расчёт и требования", Icon: PageEdit },
  { key: "pretension", category: "pretension", title: "Досудебная претензия", sub: "Порядок ч. 5 ст. 4 АПК РФ", Icon: EditPencil },
  { key: "contract", category: "contract", title: "Договор", sub: "Реквизиты сторон и ответственность", Icon: Page },
] as const;

export function DocumentsQuickStart({
  templates,
  busyKey,
  onCreateFromTemplate,
  onCreateBlank,
}: DocumentsQuickStartProps) {
  return (
    <div className="anim-page-enter rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6">
      <div className="mb-4 text-[14px] font-medium text-[var(--text-primary)]">
        Быстрый старт
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {CARDS.map(({ key, category, title, sub, Icon }) => {
          const tpl = templates.find((t) => t.category === category);
          const disabled = busyKey !== null;
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => (tpl ? onCreateFromTemplate(tpl) : onCreateBlank())}
              className="flex cursor-pointer flex-col items-start gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-left hover:border-[var(--text-muted)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
            >
              <Icon width={18} height={18} strokeWidth={1.5} className="text-[var(--text-primary)]" />
              <div className="text-[14px] font-medium text-[var(--text-primary)]">
                {busyKey === key ? "Создание..." : title}
              </div>
              <div className="text-[12px] font-normal text-[var(--text-muted)]">{sub}</div>
            </button>
          );
        })}

        <button
          type="button"
          disabled={busyKey !== null}
          onClick={onCreateBlank}
          className="flex cursor-pointer flex-col items-start gap-2 rounded-[8px] border border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-left hover:border-[var(--text-muted)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
        >
          <Plus width={18} height={18} strokeWidth={1.5} className="text-[var(--text-primary)]" />
          <div className="text-[14px] font-medium text-[var(--text-primary)]">
            {busyKey === "blank" ? "Создание..." : "Чистый лист A4"}
          </div>
          <div className="text-[12px] font-normal text-[var(--text-muted)]">
            Новый документ с нуля
          </div>
        </button>
      </div>
    </div>
  );
}
