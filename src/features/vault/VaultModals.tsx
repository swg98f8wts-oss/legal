import { useEffect, useState } from "react";
import { Xmark } from "iconoir-react";
import { toast } from "@/store/useToastStore";
import type { ClientRecord, DocumentRecord } from "@/types/legal";

function errText(err: unknown, fallback: string): string {
  if (typeof err === "string" && err.trim()) return err;
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string" && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

interface CreateVaultModalProps {
  clients: ClientRecord[];
  onSubmit: (data: { name: string; code: string; description: string; client_id: string | null }) => Promise<void>;
  onClose: () => void;
}

export function CreateVaultModal({ clients, onSubmit, onClose }: CreateVaultModalProps) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [clientId, setClientId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ name: name.trim(), code: code.trim(), description: "", client_id: clientId || null });
      onClose();
    } catch (err) {
      const msg = errText(err, "Не удалось создать архив");
      setError(msg);
      toast(msg, "danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <form
        role="dialog"
        aria-label="Новый архив"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => void handleSave(e)}
        className="anim-pop w-full max-w-[440px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-medium text-[var(--text-primary)]">Новый архив</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]">
            <Xmark width={16} height={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">Название дела или проекта</label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Напр.: Спор по поставке ООО Альфа"
              className="h-9 w-full rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[13px] text-[var(--text-primary)] focus:border-[var(--text-secondary)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">Номер дела или шифр (необязательно)</label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="А40-12345/2026"
              className="h-9 w-full rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[13px] text-[var(--text-primary)] focus:border-[var(--text-secondary)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">Доверитель из CRM</label>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="h-9 w-full rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[13px] text-[var(--text-primary)]"
            >
              <option value="">Без привязки</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.short_name || c.name}</option>)}
            </select>
          </div>
        </div>

        {error && <p className="mt-3 text-[12px] text-[var(--status-danger)]">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-8 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] px-3 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]">
            Отмена
          </button>
          <button type="submit" disabled={!name.trim() || busy} className="h-8 cursor-pointer rounded-[4px] bg-[var(--btn-primary-bg)] px-3.5 text-[13px] font-medium text-[var(--btn-primary-fg)] disabled:opacity-40">
            {busy ? "Создание..." : "Создать"}
          </button>
        </div>
      </form>
    </div>
  );
}

interface AttachLegalDocModalProps {
  docs: DocumentRecord[];
  onSelect: (docId: string) => Promise<void>;
  onClose: () => void;
}

export function AttachLegalDocModal({ docs, onSelect, onClose }: AttachLegalDocModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="Добавить из документов Legal"
        onMouseDown={(e) => e.stopPropagation()}
        className="anim-pop w-full max-w-[460px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-medium text-[var(--text-primary)]">Добавить из документов Legal</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]">
            <Xmark width={16} height={16} strokeWidth={1.5} />
          </button>
        </div>
        <div className="mt-3 max-h-[300px] space-y-1 overflow-y-auto">
          {docs.length === 0 ? (
            <p className="py-6 text-[13px] text-[var(--text-muted)]">В разделе «Документы» пока нет сохранённых файлов.</p>
          ) : docs.map((d) => (
            <button
              key={d.id}
              type="button"
              disabled={busyId !== null}
              onClick={async () => {
                setBusyId(d.id);
                try {
                  await onSelect(d.id);
                  onClose();
                } catch (err) {
                  toast(errText(err, "Не удалось добавить документ в архив"), "danger");
                } finally {
                  setBusyId(null);
                }
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-[4px] px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
            >
              <span className="truncate font-medium">{d.title}</span>
              <span className="ml-3 shrink-0 text-[11px] text-[var(--text-muted)]">{busyId === d.id ? "Добавление..." : d.doc_type}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface DraftFromVaultModalProps {
  scopeCount: number;
  onDraft: (data: { docType: string; title: string; instruction: string }) => Promise<void>;
  onClose: () => void;
}

export function DraftFromVaultModal({ scopeCount, onDraft, onClose }: DraftFromVaultModalProps) {
  const [docType, setDocType] = useState("legal_memo");
  const [title, setTitle] = useState("Правовая справка по материалам дела");
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onDraft({ docType, title: title.trim(), instruction: instruction.trim() });
      onClose();
    } catch (err) {
      const msg = errText(err, "Не удалось создать документ по архиву");
      setError(msg);
      toast(msg, "danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <form
        role="dialog"
        aria-label="Создать документ по архиву"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => void handleSubmit(e)}
        className="anim-pop w-full max-w-[460px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-medium text-[var(--text-primary)]">Создать документ по архиву</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]">
            <Xmark width={16} height={16} strokeWidth={1.5} />
          </button>
        </div>
        <p className="mt-1 text-[12px] text-[var(--text-muted)]">Источников в работе: {scopeCount}</p>
        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">Тип документа</label>
            <select value={docType} onChange={(e) => setDocType(e.target.value)} className="h-9 w-full rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[13px] text-[var(--text-primary)]">
              <option value="legal_memo">Правовая справка / меморандум</option>
              <option value="lawsuit">Исковое заявление</option>
              <option value="claim">Досудебная претензия</option>
              <option value="response">Отзыв / возражения</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">Название</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="h-9 w-full rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[13px] text-[var(--text-primary)]" />
          </div>
          <div>
            <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">Задача для ИИ</label>
            <textarea rows={3} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="Напр.: Обобщи судебные акты по пропуску срока давности и сформулируй позицию истца" className="w-full rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-[13px] text-[var(--text-primary)]" />
          </div>
        </div>
        {error && <p className="mt-3 text-[12px] text-[var(--status-danger)]">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-8 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] px-3 text-[13px] text-[var(--text-secondary)]">Отмена</button>
          <button type="submit" disabled={!title.trim() || busy} className="h-8 cursor-pointer rounded-[4px] bg-[var(--btn-primary-bg)] px-3.5 text-[13px] font-medium text-[var(--btn-primary-fg)] disabled:opacity-40">
            {busy ? "Подготовка..." : "Создать в редакторе"}
          </button>
        </div>
      </form>
    </div>
  );
}
