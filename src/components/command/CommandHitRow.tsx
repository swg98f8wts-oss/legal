import { Book, Folder, Group, Journal, Page, Suitcase } from "iconoir-react";
import type { GlobalSearchHit } from "@/types/legal";

const ENTITY_LABELS: Record<string, string> = {
  article: "Закон",
  document: "Документ",
  practice: "Практика",
  client: "Доверитель",
  template: "Шаблон",
  vault: "ИИ-Архив",
};

function EntityIcon({ entity }: { entity: string }) {
  const props = { width: 15, height: 15, strokeWidth: 1.5, className: "shrink-0 text-[var(--text-muted)]" };
  switch (entity) {
    case "article":
      return <Book {...props} />;
    case "document":
      return <Page {...props} />;
    case "practice":
      return <Journal {...props} />;
    case "client":
      return <Group {...props} />;
    case "vault":
      return <Suitcase {...props} />;
    default:
      return <Folder {...props} />;
  }
}

export interface CommandHitRowProps {
  hit: GlobalSearchHit;
  selected: boolean;
  onSelect: (hit: GlobalSearchHit) => void;
  onHover: () => void;
}

export function CommandHitRow({ hit, selected, onSelect, onHover }: CommandHitRowProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(hit)}
      onMouseEnter={onHover}
      className={[
        "flex w-full items-center justify-between gap-3 rounded-[4px] px-3 py-2 text-left transition-colors cursor-pointer",
        selected ? "bg-[var(--bg-hover)]" : "hover:bg-[var(--bg-hover)]",
      ].join(" ")}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <EntityIcon entity={hit.entity} />
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-normal text-[var(--text-primary)]">
            {hit.title}
          </span>
          {hit.subtitle && (
            <span className="block truncate text-[12px] text-[var(--text-muted)]">
              {hit.subtitle}
            </span>
          )}
        </span>
      </span>
      <span className="shrink-0 text-[12px] text-[var(--text-muted)]">
        {ENTITY_LABELS[hit.entity] ?? hit.entity}
      </span>
    </button>
  );
}
