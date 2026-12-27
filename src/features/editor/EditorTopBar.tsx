import { Clock, NavArrowLeft, Refresh } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { PARTY_ROLES, type PartyRole } from "@/features/editor/AutoHeaderHelper";
import { CitationCheckBadge } from "@/features/editor/CitationCheckBadge";
import type { CheckedCitation, ClientRecord, LawPeekRef } from "@/types/legal";

export type SaveStatus = "saved" | "saving" | "dirty" | "error";

interface EditorTopBarProps {
  title: string;
  onTitleChange: (title: string) => void;
  clients: ClientRecord[];
  clientId: string;
  onClientChange: (clientId: string) => void;
  role: PartyRole;
  onRoleChange: (role: PartyRole) => void;
  onUpdateHeader: () => void;
  onOpenVersions?: () => void;
  citations: CheckedCitation[];
  onOpenCitation: (ref: LawPeekRef) => void;
  saveStatus: SaveStatus;
  onBack: () => void;
}

const SAVE_LABELS: Record<SaveStatus, string> = {
  saved: "Сохранено",
  saving: "Сохранение...",
  dirty: "Есть изменения",
  error: "Ошибка сохранения",
};

export function EditorTopBar({
  title,
  onTitleChange,
  clients,
  clientId,
  onClientChange,
  role,
  onRoleChange,
  onUpdateHeader,
  onOpenVersions,
  citations,
  onOpenCitation,
  saveStatus,
  onBack,
}: EditorTopBarProps) {
  return (
    <header className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Назад к документам"
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <NavArrowLeft width={16} height={16} strokeWidth={1.5} />
        </button>
        <input
          type="text"
          aria-label="Название документа"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="Без названия"
          className="min-w-[180px] flex-1 rounded-[4px] border border-transparent bg-transparent px-2 py-1 text-[15px] font-medium text-[var(--text-primary)] hover:border-[var(--border-hairline)] focus:border-[var(--text-primary)] focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Доверитель документа"
          value={clientId}
          onChange={(e) => onClientChange(e.target.value)}
          className="h-7 max-w-[180px] rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[12px] text-[var(--text-primary)]"
        >
          <option value="">Без доверителя</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>{c.short_name || c.name}</option>
          ))}
        </select>

        <select
          aria-label="Роль стороны"
          value={role}
          onChange={(e) => onRoleChange(e.target.value as PartyRole)}
          className="h-7 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[12px] text-[var(--text-primary)]"
        >
          {PARTY_ROLES.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>

        <Button size="sm" variant="secondary" onClick={onUpdateHeader}>
          <Refresh width={13} height={13} strokeWidth={1.5} />
          <span>Обновить шапку</span>
        </Button>

        {onOpenVersions && (
          <Button size="sm" variant="ghost" onClick={onOpenVersions} aria-label="История версий">
            <Clock width={13} height={13} strokeWidth={1.5} />
            <span>История</span>
          </Button>
        )}

        <CitationCheckBadge citations={citations} onOpenCitation={onOpenCitation} />

        <span
          className={`text-[12px] font-normal ${
            saveStatus === "error" ? "text-[var(--status-danger)]" : "text-[var(--text-muted)]"
          }`}
        >
          {SAVE_LABELS[saveStatus]}
        </span>
      </div>
    </header>
  );
}
