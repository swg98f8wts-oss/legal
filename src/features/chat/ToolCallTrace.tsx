import { useState } from "react";
import { NavArrowDown, NavArrowRight } from "iconoir-react";
import type { ToolTraceItem } from "@/types/legal";

interface ToolCallTraceProps {
  tools: ToolTraceItem[];
}

const TOOL_LABELS: Record<string, string> = {
  search_laws: "Поиск нормы",
  get_article: "Чтение статьи",
  search_practice: "Подбор практики",
  list_clients: "Список доверителей",
  get_client: "Карточка доверителя",
  list_documents: "Список документов",
  read_document: "Чтение документа",
  search_client_files: "Поиск по файлам",
  list_templates: "Список шаблонов",
  create_document: "Создание документа",
  update_document: "Обновление документа",
  assign_document_client: "Привязка доверителя",
  calculate_state_duty: "Расчёт госпошлины",
  calculate_penalty: "Расчёт неустойки",
};

function labelForTool(name: string): string {
  return TOOL_LABELS[name] ?? name;
}

export function ToolCallTrace({ tools }: ToolCallTraceProps) {
  const [expanded, setExpanded] = useState(false);

  if (tools.length === 0) return null;

  return (
    <div className="mb-3">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] px-1.5 py-1 text-[12px] font-medium text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] ease-[var(--ease-harvey)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
      >
        {expanded ? (
          <NavArrowDown width={14} height={14} strokeWidth={1.5} />
        ) : (
          <NavArrowRight width={14} height={14} strokeWidth={1.5} />
        )}
        <span>Действия ассистента ({tools.length})</span>
      </button>

      {expanded && (
        <ul className="mt-1.5 space-y-1 border-l border-[var(--border-hairline)] pl-3">
          {tools.map((tool, index) => (
            <li
              key={`${tool.name}-${index}`}
              className="flex items-baseline gap-2 text-[12px] leading-[1.45]"
            >
              <span
                className={
                  tool.ok
                    ? "shrink-0 font-medium text-[var(--text-secondary)]"
                    : "shrink-0 font-medium text-[var(--status-danger)]"
                }
              >
                {labelForTool(tool.name)}
              </span>
              {tool.summary && (
                <span className="min-w-0 truncate font-normal text-[var(--text-muted)]">
                  {tool.summary}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
