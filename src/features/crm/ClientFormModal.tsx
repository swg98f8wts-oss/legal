import { useEffect, useState, type FormEvent } from "react";
import { Xmark } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CLIENT_KIND_OPTIONS } from "@/features/crm/clientLabels";
import { ipc } from "@/lib/ipc";
import type { ClientRecord } from "@/types/legal";

interface ClientFormModalProps {
  client: ClientRecord | null;
  onClose: () => void;
  onSaved: (saved: ClientRecord) => void;
}

export function ClientFormModal({ client, onClose, onSaved }: ClientFormModalProps) {
  const [form, setForm] = useState({
    kind: client?.kind || "legal_entity",
    name: client?.name || "",
    short_name: client?.short_name || "",
    inn: client?.inn || "",
    ogrn: client?.ogrn || "",
    kpp: client?.kpp || "",
    address: client?.address || "",
    phone: client?.phone || "",
    email: client?.email || "",
    contact_person: client?.contact_person || "",
    matter_summary: client?.matter_summary || "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isIndividual = form.kind === "individual";
  const isLegalEntity = form.kind === "legal_entity" || form.kind === "org";

  const setField = (key: keyof typeof form, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { setError("Укажите наименование или ФИО доверителя."); return; }
    const inn = form.inn.replace(/\s+/g, "");
    const ogrn = isIndividual ? "" : form.ogrn.replace(/\s+/g, "");
    const kpp = isLegalEntity ? form.kpp.replace(/\s+/g, "") : "";
    const email = form.email.trim();
    if (inn && !/^\d{10}$|^\d{12}$/.test(inn)) {
      setError("ИНН должен содержать 10 цифр (юрлицо) или 12 цифр (физлицо / ИП).");
      return;
    }
    if (ogrn && !/^\d{13}$|^\d{15}$/.test(ogrn)) {
      setError("ОГРН должен содержать 13 цифр, ОГРНИП — 15 цифр.");
      return;
    }
    if (kpp && !/^\d{9}$/.test(kpp)) {
      setError("КПП должен содержать 9 цифр.");
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Укажите корректный адрес электронной почты.");
      return;
    }
    setSaving(true); setError(null);
    try {
      const saved = await ipc.upsertClient({
        id: client?.id ?? null,
        kind: form.kind,
        name: form.name.trim(),
        short_name: form.short_name.trim(),
        inn,
        ogrn,
        kpp,
        address: form.address.trim(),
        phone: form.phone.trim(),
        email,
        contact_person: form.contact_person.trim(),
        matter_summary: form.matter_summary.trim(),
      });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить карточку доверителя.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={client ? "Редактировать доверителя" : "Новый доверитель"} className="w-full max-w-[540px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-popover)]">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3.5">
          <h2 className="text-[18px] font-normal text-[var(--text-primary)]">{client ? "Редактировать доверителя" : "Новый доверитель"}</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть окно" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
            <Xmark width={16} height={16} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex max-h-[75vh] flex-col gap-3 overflow-y-auto px-5 py-4">
          <div className="flex gap-1.5">
            {CLIENT_KIND_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setField("kind", opt.value)}
                className={[
                  "h-7 cursor-pointer rounded-[4px] border px-3 text-[12px] transition-colors duration-[var(--duration-fast)]",
                  form.kind === opt.value
                    ? "border-[var(--text-primary)] bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)] font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]",
                ].join(" ")}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
            <span>Наименование или ФИО</span>
            <Input aria-label="Наименование или ФИО" value={form.name} onChange={(e) => setField("name", e.target.value)} required />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>Краткое название</span>
              <Input aria-label="Краткое название" value={form.short_name} onChange={(e) => setField("short_name", e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>ИНН</span>
              <Input aria-label="ИНН" value={form.inn} onChange={(e) => setField("inn", e.target.value)} className="tabular-nums" />
            </label>
            {!isIndividual && (
              <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
                <span>ОГРН / ОГРНИП</span>
                <Input aria-label="ОГРН" value={form.ogrn} onChange={(e) => setField("ogrn", e.target.value)} className="tabular-nums" />
              </label>
            )}
            {isLegalEntity && (
              <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
                <span>КПП</span>
                <Input aria-label="КПП" value={form.kpp} onChange={(e) => setField("kpp", e.target.value)} className="tabular-nums" />
              </label>
            )}
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>Телефон</span>
              <Input aria-label="Телефон" value={form.phone} onChange={(e) => setField("phone", e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
              <span>Email</span>
              <Input aria-label="Email" type="email" value={form.email} onChange={(e) => setField("email", e.target.value)} />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
            <span>Адрес</span>
            <Input aria-label="Адрес" value={form.address} onChange={(e) => setField("address", e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
            <span>Представитель</span>
            <Input aria-label="Представитель" value={form.contact_person} onChange={(e) => setField("contact_person", e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
            <span>Суть дела</span>
            <textarea aria-label="Суть дела" rows={2} value={form.matter_summary} onChange={(e) => setField("matter_summary", e.target.value)} className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-[14px] text-[var(--text-primary)] focus-visible:border-[var(--text-primary)] focus-visible:outline-none" />
          </label>

          {error && <p className="text-[12px] text-[var(--status-danger)]">{error}</p>}

          <div className="flex justify-end gap-2 border-t border-[var(--border-hairline)] pt-3">
            <Button variant="secondary" onClick={onClose}>Отмена</Button>
            <Button type="submit" variant="primary" disabled={saving}>{saving ? "Сохранение..." : "Сохранить"}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
