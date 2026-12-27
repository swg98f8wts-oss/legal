import { useEffect, useState } from "react";
import { Xmark } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ipc } from "@/lib/ipc";
import type { TemplateRecord } from "@/types/legal";

const CATEGORIES = [
  { value: "contract", label: "Договор" },
  { value: "claim", label: "Иск" },
  { value: "pretension", label: "Претензия" },
  { value: "other", label: "Другое" },
];

const VARIABLES = [
  "{{client.name}}",
  "{{client.inn}}",
  "{{client.ogrn}}",
  "{{client.address}}",
  "{{court.name}}",
  "{{claim.amount}}",
  "{{state_duty}}",
  "{{lawyer.name}}",
];

function tiptapToPlainText(rawJson: string): string {
  try {
    const doc = JSON.parse(rawJson) as { content?: Array<{ content?: Array<{ text?: string }> }> };
    return (doc.content ?? [])
      .map((node) => (node.content ?? []).map((t) => t.text ?? "").join(""))
      .join("\n");
  } catch {
    return "";
  }
}

function plainTextToTiptap(text: string): string {
  const lines = text.split("\n");
  const content = lines.map((line) =>
    line.length > 0
      ? { type: "paragraph", content: [{ type: "text", text: line }] }
      : { type: "paragraph" },
  );
  return JSON.stringify({ type: "doc", content });
}

interface TemplateModalProps {
  template: TemplateRecord | null;
  onClose: () => void;
  onSaved: () => void;
}

export function TemplateModal({ template, onClose, onSaved }: TemplateModalProps) {
  const [name, setName] = useState(template?.name ?? "");
  const [category, setCategory] = useState(template?.category ?? "claim");
  const [body, setBody] = useState(template ? tiptapToPlainText(template.content_json) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function insertVar(token: string) {
    setBody((prev) => (prev ? `${prev} ${token}` : token));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError("Укажите название шаблона"); return; }
    if (!body.trim()) { setError("Заполните текст шаблона"); return; }
    setSaving(true);
    setError(null);
    const usedVars = VARIABLES.filter((v) => body.includes(v)).map((v) => v.slice(2, -2));
    try {
      await ipc.upsertTemplate({
        id: template?.id ?? null,
        name: name.trim(),
        category,
        content_json: plainTextToTiptap(body),
        variables: usedVars,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить шаблон");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={template ? "Редактировать шаблон" : "Новый шаблон"}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => void handleSubmit(e)} className="flex w-full max-w-[560px] flex-col gap-3 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5" style={{ boxShadow: "var(--shadow-popover)" }}>
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-normal text-[var(--text-primary)]">{template ? "Редактировать шаблон" : "Новый шаблон"}</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="cursor-pointer rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]">
            <Xmark width={16} height={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <label className="col-span-2 flex flex-col gap-1 text-[12px] text-[var(--text-secondary)]">
            Название
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Например, Претензия по поставке" />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--text-secondary)]">
            Категория
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-8 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[13px] text-[var(--text-primary)]">
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </label>
        </div>

        <div>
          <div className="mb-1.5 text-[12px] text-[var(--text-muted)]">Переменные подстановки:</div>
          <div className="flex flex-wrap gap-1.5">
            {VARIABLES.map((v) => (
              <button key={v} type="button" onClick={() => insertVar(v)} className="cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                {v}
              </button>
            ))}
          </div>
        </div>

        <label className="flex flex-col gap-1 text-[12px] text-[var(--text-secondary)]">
          Текст шаблона
          <textarea
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="В {{court.name}}&#10;Истец: {{client.name}}, ИНН {{client.inn}}..."
            className="w-full rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-[13px] leading-[1.5] text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
          />
        </label>

        {error && <p className="text-[12px] text-[var(--status-danger)]">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>Отмена</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? "Сохранение..." : "Сохранить шаблон"}</Button>
        </div>
      </form>
    </div>
  );
}
