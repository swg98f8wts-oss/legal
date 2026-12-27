import { useState } from "react";
import { EditPencil, Xmark } from "iconoir-react";
import type { ClientRecord, LawyerProfile, TipTapDocJson } from "@/types/legal";

const VAR_RE = /\{\{([a-zA-Z0-9_.]+)\}\}/g;

const VAR_LABELS: Record<string, string> = {
  "client.name": "Доверитель (наименование / ФИО)",
  "client.inn": "ИНН доверителя",
  "client.ogrn": "ОГРН / ОГРНИП",
  "client.address": "Адрес доверителя",
  "client.phone": "Телефон доверителя",
  "court.name": "Наименование суда",
  "claim.amount": "Цена иска / сумма договора (₽)",
  state_duty: "Госпошлина (₽)",
  "lawyer.name": "Ответственный юрист / представитель",
};

export function findTemplateVars(node: unknown): string[] {
  const found = new Set<string>();
  function walk(val: unknown) {
    if (typeof val === "string") {
      VAR_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = VAR_RE.exec(val)) !== null) found.add(m[1]);
    } else if (Array.isArray(val)) {
      for (const item of val) walk(item);
    } else if (val && typeof val === "object") {
      for (const v of Object.values(val)) walk(v);
    }
  }
  walk(node);
  return Array.from(found);
}

export function replaceTemplateVarsInDoc(
  doc: TipTapDocJson,
  values: Record<string, string>,
): TipTapDocJson {
  function walk(val: unknown): unknown {
    if (typeof val === "string") {
      let next = val;
      for (const [key, rep] of Object.entries(values)) {
        if (rep.trim()) next = next.split(`{{${key}}}`).join(rep.trim());
      }
      return next;
    }
    if (Array.isArray(val)) return val.map(walk);
    if (val && typeof val === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val)) out[k] = walk(v);
      return out;
    }
    return val;
  }
  return walk(doc) as TipTapDocJson;
}

export function buildAutoVarMap(client: ClientRecord | null, lawyer: LawyerProfile | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (client) {
    if (client.name) map["client.name"] = client.name;
    if (client.inn) map["client.inn"] = client.inn;
    if (client.ogrn) map["client.ogrn"] = client.ogrn;
    if (client.address) map["client.address"] = client.address;
    if (client.phone) map["client.phone"] = client.phone;
  }
  if (lawyer?.full_name) map["lawyer.name"] = lawyer.full_name;
  return map;
}

interface TemplateVarsBarProps {
  vars: string[];
  client: ClientRecord | null;
  lawyer: LawyerProfile | null;
  onApply: (values: Record<string, string>) => void;
}

export function TemplateVarsBar({ vars, client, lawyer, onApply }: TemplateVarsBarProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  if (vars.length === 0) return null;

  const autoMap = buildAutoVarMap(client, lawyer);
  const autoMatches = vars.filter((v) => Boolean(autoMap[v]));

  function openForm() {
    setError(null);
    setDraft({ ...autoMap, ...draft });
    setOpen(true);
  }

  function handleApplyDraft() {
    const filled: Record<string, string> = {};
    for (const key of vars) {
      const raw = (draft[key] ?? "").trim();
      if (!raw) continue;
      if (key === "claim.amount" || key === "state_duty") {
        const num = Number(raw.replace(/\s+/g, "").replace(",", "."));
        if (!Number.isFinite(num) || num < 0) {
          setError(`Поле «${VAR_LABELS[key] || key}» должно содержать неотрицательное число`);
          return;
        }
      }
      filled[key] = raw;
    }
    if (Object.keys(filled).length === 0) {
      setError("Заполните хотя бы одно поле шаблона");
      return;
    }
    setError(null);
    onApply(filled);
    setOpen(false);
  }

  return (
    <div className="no-print border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
          <EditPencil width={13} height={13} strokeWidth={1.5} />
          <span>Незаполненные поля шаблона ({vars.length})</span>
        </span>
        <div className="flex items-center gap-2">
          {autoMatches.length > 0 && (
            <button
              type="button"
              onClick={() => onApply(autoMap)}
              className="h-6 cursor-pointer rounded-[4px] bg-[var(--btn-primary-bg)] px-2.5 text-[12px] font-medium text-[var(--btn-primary-fg)] hover:opacity-90"
            >
              Подставить реквизиты ({autoMatches.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => (open ? setOpen(false) : openForm())}
            className="h-6 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            {open ? "Свернуть" : "Заполнить поля"}
          </button>
        </div>
      </div>

      {open && (
        <div className="anim-pop mt-2 grid grid-cols-1 gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 sm:grid-cols-2">
          {vars.map((key) => (
            <label key={key} className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
              <span>{VAR_LABELS[key] || key}</span>
              <input
                value={draft[key] ?? ""}
                onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
                placeholder={`{{${key}}}`}
                className="h-7 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
              />
            </label>
          ))}
          {error && <p className="col-span-full text-[12px] text-[var(--status-danger)]">{error}</p>}
          <div className="col-span-full flex items-center justify-end gap-2 pt-1">
            <button type="button" onClick={() => { setError(null); setOpen(false); }} className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[4px] px-2.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]">
              <Xmark width={13} height={13} strokeWidth={1.5} />
              <span>Отмена</span>
            </button>
            <button
              type="button"
              onClick={handleApplyDraft}
              className="h-7 cursor-pointer rounded-[4px] bg-[var(--btn-primary-bg)] px-3 text-[12px] font-medium text-[var(--btn-primary-fg)] hover:opacity-90"
            >
              Применить ко всему документу
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
