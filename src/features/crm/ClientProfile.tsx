import { useCallback, useEffect, useState } from "react";
import { open as dialogOpen } from "@tauri-apps/plugin-dialog";
import { ArrowLeft, EditPencil, Trash } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { getClientKindLabel } from "@/features/crm/clientLabels";
import { ClientRelatedSections } from "@/features/crm/ClientRelatedSections";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import type { ChatThreadRecord, ClientFileRecord, ClientRecord, DocumentRecord, TemplateRecord } from "@/types/legal";

interface ClientProfileProps {
  client: ClientRecord;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function ClientProfile({ client, onBack, onEdit, onDelete }: ClientProfileProps) {
  const { openDocument, openThread, refreshRecents } = useAppStore();
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [files, setFiles] = useState<ClientFileRecord[]>([]);
  const [threads, setThreads] = useState<ChatThreadRecord[]>([]);
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [lawyerName, setLawyerName] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busyTplId, setBusyTplId] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const loadRelated = useCallback(async () => {
    const [d, f, t, tpls, settings] = await Promise.all([
      ipc.listDocuments(client.id),
      ipc.listClientFiles(client.id),
      ipc.listChatThreads(),
      ipc.listTemplates(),
      ipc.getSettings(),
    ]);
    setDocs(d);
    setFiles(f);
    setThreads(t.filter((item) => item.client_id === client.id));
    setTemplates(tpls);
    setLawyerName(settings.lawyer.full_name || "");
  }, [client.id]);

  useEffect(() => { void loadRelated().catch(() => {}); }, [loadRelated]);

  async function handleCreateDoc(tpl: TemplateRecord) {
    setBusyTplId(tpl.id);
    try {
      const created = await ipc.createFromTemplate(tpl.id, null, client.id, {
        "client.name": client.name, "client.inn": client.inn, "client.ogrn": client.ogrn,
        "client.address": client.address, "client.phone": client.phone, "lawyer.name": lawyerName,
      });
      setPickerOpen(false);
      await refreshRecents();
      openDocument(created.id);
    } finally {
      setBusyTplId(null);
    }
  }

  async function handleAttachFile() {
    setFileError(null);
    const selected = await dialogOpen({
      multiple: false,
      filters: [{ name: "Документы", extensions: ["docx", "pdf", "txt", "md"] }],
    });
    if (typeof selected !== "string" || !selected) return;
    try {
      await ipc.attachClientFile(client.id, selected);
      await loadRelated();
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "Не удалось прикрепить файл.");
    }
  }

  async function handleDeleteFile(fileId: string) {
    await ipc.deleteClientFile(fileId);
    await loadRelated();
  }

  const requisites = [
    ["ИНН", client.inn], ["ОГРН / ОГРНИП", client.ogrn], ["КПП", client.kpp],
    ["Телефон", client.phone], ["Email", client.email],
    ["Представитель", client.contact_person], ["Адрес", client.address],
  ].filter(([, val]) => Boolean(val && val.trim()));

  return (
    <section className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-8 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div className="min-w-0">
          <button type="button" onClick={onBack} className="mb-2 inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-[var(--text-muted)] hover:text-[var(--text-primary)]">
            <ArrowLeft width={14} height={14} strokeWidth={1.5} />
            <span>Все доверители</span>
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] leading-[1.2] font-normal text-[var(--text-primary)]">{client.name}</h1>
            <span className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[12px] text-[var(--text-secondary)]">
              {getClientKindLabel(client.kind)}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={onEdit}>
            <EditPencil width={14} height={14} strokeWidth={1.5} />
            <span>Редактировать</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={onDelete} className="text-[var(--status-danger)]">
            <Trash width={14} height={14} strokeWidth={1.5} />
            <span>Удалить</span>
          </Button>
        </div>
      </div>

      <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {requisites.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <div className="text-[11px] text-[var(--text-muted)]">{label}</div>
              <div className="truncate text-[13px] text-[var(--text-primary)] tabular-nums">{value}</div>
            </div>
          ))}
        </div>
        {client.matter_summary && (
          <div className="mt-3 border-t border-[var(--border-hairline)] pt-3">
            <div className="text-[11px] text-[var(--text-muted)]">Суть дела</div>
            <p className="mt-0.5 text-[13px] leading-[1.5] text-[var(--text-primary)]">{client.matter_summary}</p>
          </div>
        )}
      </div>

      <ClientRelatedSections
        docs={docs} files={files} threads={threads} templates={templates}
        pickerOpen={pickerOpen} busyTplId={busyTplId} fileError={fileError}
        onTogglePicker={() => setPickerOpen((v) => !v)}
        onCreateDoc={(tpl) => void handleCreateDoc(tpl)}
        onOpenDoc={openDocument} onAttachFile={() => void handleAttachFile()}
        onDeleteFile={(id) => void handleDeleteFile(id)} onOpenThread={openThread}
      />
    </section>
  );
}
