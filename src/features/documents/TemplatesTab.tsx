import { useState } from "react";
import { EditPencil, Plus, Trash } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { TemplateModal } from "@/features/documents/TemplateModal";
import { ipc } from "@/lib/ipc";
import type { ClientRecord, TemplateRecord } from "@/types/legal";

const CATEGORY_FILTERS = [
  { id: "all", label: "Все" }, { id: "claim", label: "Иски" },
  { id: "pretension", label: "Претензии" }, { id: "contract", label: "Договоры" },
  { id: "other", label: "Другое" },
];

const CATEGORY_LABELS: Record<string, string> = { claim: "Иск", pretension: "Претензия", contract: "Договор", other: "Другое" };

interface TemplatesTabProps {
  templates: TemplateRecord[];
  clients: ClientRecord[];
  onRefresh: () => Promise<void>;
  onOpenDoc: (docId: string) => void;
}

export function TemplatesTab({ templates, clients, onRefresh, onOpenDoc }: TemplatesTabProps) {
  const [category, setCategory] = useState("all");
  const [selectedClientId, setSelectedClientId] = useState("");
  const [modalTemplate, setModalTemplate] = useState<TemplateRecord | null | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visible = category === "all" ? templates : templates.filter((t) => t.category === category);

  async function handleCreateDoc(tpl: TemplateRecord) {
    setError(null);
    setBusyId(tpl.id);
    try {
      const doc = await ipc.createFromTemplate(tpl.id, null, selectedClientId || null, null);
      await onRefresh();
      onOpenDoc(doc.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось создать документ из шаблона");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(tpl: TemplateRecord) {
    if (tpl.is_builtin) return;
    setError(null);
    try {
      await ipc.deleteTemplate(tpl.id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить шаблон");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setCategory(f.id)}
              className={[
                "h-7 cursor-pointer rounded-[4px] border px-2.5 text-[12px] transition-colors duration-[var(--duration-fast)]",
                category === f.id
                  ? "border-[var(--text-primary)] bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]",
              ].join(" ")}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Автозаполнение по доверителю"
            value={selectedClientId}
            onChange={(e) => setSelectedClientId(e.target.value)}
            className="h-8 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)]"
          >
            <option value="">Без автозаполнения доверителя</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.short_name || c.name}</option>
            ))}
          </select>
          <Button variant="primary" onClick={() => setModalTemplate(null)}>
            <Plus width={15} height={15} strokeWidth={1.5} />
            <span>Новый шаблон</span>
          </Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-[4px] border border-[var(--status-danger)] px-3 py-2 text-[12px] text-[var(--status-danger)]">
          {error}
        </div>
      )}

      {visible.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-6 py-10 text-center">
          <div className="text-[13px] text-[var(--text-muted)]">
            {category === "all"
              ? "Шаблонов пока нет. Создайте свой первый шаблон с переменными подстановки."
              : "В этой категории пока нет шаблонов."}
          </div>
          <Button size="sm" variant="secondary" onClick={() => setModalTemplate(null)}>
            <Plus width={14} height={14} strokeWidth={1.5} />
            <span>Новый шаблон</span>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visible.map((tpl) => (
          <div
            key={tpl.id}
            className="flex flex-col justify-between gap-3 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="text-[14px] font-medium text-[var(--text-primary)]">{tpl.name}</div>
                <span className="shrink-0 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
                  {CATEGORY_LABELS[tpl.category] ?? tpl.category}
                </span>
              </div>
              <div className="mt-1.5 text-[12px] text-[var(--text-muted)]">
                {tpl.is_builtin ? "Встроенный шаблон" : "Пользовательский шаблон"}
                {tpl.variables.length > 0 ? `, ${tpl.variables.length} перем.` : ""}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <Button size="sm" variant="secondary" disabled={busyId === tpl.id} onClick={() => void handleCreateDoc(tpl)}>
                {busyId === tpl.id ? "Создание..." : "Создать документ"}
              </Button>
              {!tpl.is_builtin && (
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setModalTemplate(tpl)} aria-label="Редактировать шаблон" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                    <EditPencil width={14} height={14} strokeWidth={1.5} />
                  </button>
                  <button type="button" onClick={() => void handleDelete(tpl)} aria-label="Удалить шаблон" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--status-danger)]">
                    <Trash width={14} height={14} strokeWidth={1.5} />
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
        </div>
      )}

      {modalTemplate !== undefined && (
        <TemplateModal template={modalTemplate} onClose={() => setModalTemplate(undefined)} onSaved={() => void onRefresh()} />
      )}
    </div>
  );
}
