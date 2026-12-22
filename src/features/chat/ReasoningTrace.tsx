import { useState } from "react";
import { Check, NavArrowDown, NavArrowRight, Sparks } from "iconoir-react";
import type { ToolTraceItem } from "@/types/legal";

interface ReasoningTraceProps {
  tools: ToolTraceItem[];
  isStreaming?: boolean;
}

const TOOL_LABELS: Record<string, string> = {
  search_laws: "Поиск правовой нормы",
  get_article: "Чтение статьи",
  search_practice: "Подбор судебной практики",
  check_citations: "Проверка ссылок",
  list_clients: "Поиск доверителя",
  get_client: "Карточка доверителя",
  list_documents: "Просмотр документов",
  read_document: "Чтение документа",
  search_client_files: "Анализ вложений",
  list_templates: "Выбор шаблона",
  create_document: "Создание документа",
  update_document: "Обновление документа",
  assign_document_client: "Привязка доверителя",
  calculate_state_duty: "Расчёт госпошлины",
  calculate_penalty: "Расчёт неустойки",
};

export function ReasoningTrace({ tools, isStreaming = false }: ReasoningTraceProps) {
  const [expanded, setExpanded] = useState(false);
  const open = isStreaming ? true : expanded;

  if (tools.length === 0 && !isStreaming) return null;

  const heading = isStreaming
    ? tools.length > 0
      ? `Выполняю шаги (${tools.length})...`
      : "Анализирую запрос..."
    : `Ход работы ассистента (${tools.length})`;

  return (
    <div className="mb-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setExpanded((prev) => !prev)}
        className="group inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]"
      >
        <Sparks
          width={13}
          height={13}
          strokeWidth={1.5}
          className={isStreaming ? "animate-pulse text-amber-500" : "text-[var(--text-muted)]"}
        />
        <span className={isStreaming ? "animate-pulse" : ""}>{heading}</span>
        {open ? (
          <NavArrowDown width={13} height={13} strokeWidth={1.5} className="text-[var(--text-muted)]" />
        ) : (
          <NavArrowRight width={13} height={13} strokeWidth={1.5} className="text-[var(--text-muted)]" />
        )}
      </button>

      {open && tools.length > 0 && (
        <ol className="anim-page-enter mt-2 ml-2.5 space-y-2 border-l border-[var(--border-hairline)] pl-3.5">
          {tools.map((tool, index) => (
            <li key={`${tool.name}-${index}`} className="relative flex items-start gap-2 text-[12px] leading-[1.45]">
              <span
                className={[
                  "mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                  tool.ok
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 text-[var(--status-danger)]",
                ].join(" ")}
              >
                <Check width={10} height={10} strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <span className={tool.ok ? "font-medium text-[var(--text-primary)]" : "font-medium text-[var(--status-danger)]"}>
                  {TOOL_LABELS[tool.name] ?? tool.name}
                </span>
                {tool.summary && (
                  <p className="mt-0.5 text-[12px] font-normal text-[var(--text-muted)]">
                    {tool.summary}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
