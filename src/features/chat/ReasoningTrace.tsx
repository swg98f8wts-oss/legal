import { useEffect, useState } from "react";
import { Book, Check, Globe, Journal, NavArrowDown, NavArrowRight, Page, Sparks, Suitcase } from "iconoir-react";
import type { ToolTraceItem } from "@/types/legal";

interface ReasoningTraceProps {
  tools: ToolTraceItem[];
  reasoningText?: string;
  durationSec?: number;
  isStreaming?: boolean;
}

const TOOL_LABELS: Record<string, string> = {
  search_laws: "Поиск правовой нормы",
  get_article: "Чтение статьи",
  search_practice: "Подбор судебной практики",
  web_search: "Поиск в интернете",
  fetch_webpage: "Чтение веб-страницы",
  search_pravo_live: "Поиск на pravo.gov.ru",
  search_vaults: "Поиск в ИИ-Архивах",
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

function renderToolIcon(name: string) {
  if (name === "web_search" || name === "fetch_webpage" || name === "search_pravo_live") return <Globe width={12} height={12} strokeWidth={1.6} />;
  if (name === "search_laws" || name === "get_article" || name === "check_citations") return <Book width={12} height={12} strokeWidth={1.6} />;
  if (name === "search_practice") return <Journal width={12} height={12} strokeWidth={1.6} />;
  if (name === "search_vaults") return <Suitcase width={12} height={12} strokeWidth={1.6} />;
  if (name === "create_document" || name === "update_document") return <Page width={12} height={12} strokeWidth={1.6} />;
  return <Check width={11} height={11} strokeWidth={1.8} />;
}

export function ReasoningTrace({
  tools,
  reasoningText = "",
  durationSec,
  isStreaming = false,
}: ReasoningTraceProps) {
  const [expanded, setExpanded] = useState(isStreaming);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    setExpanded(isStreaming);
    if (!isStreaming) return;
    setElapsed(0);
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isStreaming]);

  const hasBody = tools.length > 0 || reasoningText.trim().length > 0;
  if (!hasBody && !isStreaming) return null;

  const canToggle = hasBody || isStreaming;
  const open = canToggle && expanded;

  const title = isStreaming
    ? elapsed > 0
      ? `Рассуждаю (${elapsed} с)...`
      : "Рассуждаю..."
    : tools.length > 0
      ? `Ход работы агента (${tools.length})`
      : durationSec && durationSec > 0
        ? `Обдумывал ${durationSec} с`
        : "Рассуждения";

  return (
    <div className="mb-3 w-full">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => canToggle && setExpanded((prev) => !prev)}
        className="group inline-flex cursor-pointer items-center gap-1.5 py-0.5 text-[13px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
      >
        <Sparks
          width={14}
          height={14}
          strokeWidth={1.5}
          className={isStreaming ? "animate-pulse text-[var(--text-secondary)]" : "text-[var(--text-muted)]"}
        />
        <span className={isStreaming ? "shimmer-text" : ""}>{title}</span>
        {canToggle && (
          open ? (
            <NavArrowDown width={13} height={13} strokeWidth={1.5} className="text-[var(--text-muted)]" />
          ) : (
            <NavArrowRight width={13} height={13} strokeWidth={1.5} className="text-[var(--text-muted)]" />
          )
        )}
      </button>

      {open && hasBody && (
        <div className="anim-page-enter mt-1.5 ml-2 space-y-2.5 border-l border-[var(--border-hairline)] pl-3.5">
          {reasoningText.trim() && (
            <div className="max-h-[180px] overflow-y-auto whitespace-pre-wrap text-[12px] leading-[1.55] font-normal text-[var(--text-muted)]">
              {reasoningText.trim()}
            </div>
          )}

          {tools.length > 0 && (
            <ol className="space-y-1.5">
              {tools.map((tool, index) => (
                <li key={`${tool.name}-${index}`} className="flex items-start gap-2 text-[12px] leading-[1.45]">
                  <span
                    className={[
                      "mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full",
                      tool.ok ? "text-[var(--text-secondary)]" : "text-[var(--status-danger)]",
                    ].join(" ")}
                  >
                    {renderToolIcon(tool.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className={tool.ok ? "font-medium text-[var(--text-secondary)]" : "font-medium text-[var(--status-danger)]"}>
                      {TOOL_LABELS[tool.name] ?? tool.name}
                    </span>
                    {tool.summary && (
                      <span className="ml-1.5 text-[12px] font-normal text-[var(--text-muted)]">
                        {tool.summary}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
