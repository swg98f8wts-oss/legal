import { Attachment, ChatBubble, Page, Plus, Trash } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { formatBytes } from "@/features/crm/clientLabels";
import type { ChatThreadRecord, ClientFileRecord, DocumentRecord, TemplateRecord } from "@/types/legal";

interface ClientRelatedSectionsProps {
  docs: DocumentRecord[];
  files: ClientFileRecord[];
  threads: ChatThreadRecord[];
  templates: TemplateRecord[];
  pickerOpen: boolean;
  busyTplId: string | null;
  fileError: string | null;
  onTogglePicker: () => void;
  onCreateDoc: (tpl: TemplateRecord) => void;
  onOpenDoc: (docId: string) => void;
  onAttachFile: () => void;
  onDeleteFile: (fileId: string) => void;
  onOpenThread: (threadId: string) => void;
}

export function ClientRelatedSections({
  docs, files, threads, templates, pickerOpen, busyTplId, fileError,
  onTogglePicker, onCreateDoc, onOpenDoc, onAttachFile, onDeleteFile, onOpenThread,
}: ClientRelatedSectionsProps) {
  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-normal text-[var(--text-primary)]">Документы доверителя</h2>
          <Button size="sm" variant="primary" onClick={onTogglePicker}>
            <Plus width={14} height={14} strokeWidth={1.5} />
            <span>Создать документ</span>
          </Button>
        </div>
        {pickerOpen && (
          <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
            <div className="mb-2 text-[12px] text-[var(--text-muted)]">Выберите шаблон для автозаполнения реквизитов:</div>
            <div className="flex flex-wrap gap-2">
              {templates.map((tpl) => (
                <Button key={tpl.id} size="sm" variant="secondary" disabled={busyTplId === tpl.id} onClick={() => onCreateDoc(tpl)}>
                  {tpl.name}
                </Button>
              ))}
            </div>
          </div>
        )}
        <div className="divide-y divide-[var(--border-hairline)] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
          {docs.length === 0 ? (
            <div className="px-4 py-4 text-[13px] text-[var(--text-muted)]">Нет документов по этому доверителю.</div>
          ) : docs.map((doc) => (
            <button key={doc.id} type="button" onClick={() => onOpenDoc(doc.id)} className="flex w-full cursor-pointer items-center justify-between px-4 py-2.5 text-left hover:bg-[var(--bg-hover)]">
              <span className="flex items-center gap-2 text-[14px] text-[var(--text-primary)]"><Page width={15} height={15} strokeWidth={1.5} />{doc.title}</span>
              <span className="text-[12px] text-[var(--text-muted)] tabular-nums">{doc.updated_at.slice(0, 10)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-normal text-[var(--text-primary)]">Файлы доверителя</h2>
            <Button size="sm" variant="secondary" onClick={onAttachFile}>
              <Attachment width={14} height={14} strokeWidth={1.5} />
              <span>Добавить файл</span>
            </Button>
          </div>
          {fileError && <p className="text-[12px] text-[var(--status-danger)]">{fileError}</p>}
          <div className="divide-y divide-[var(--border-hairline)] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
            {files.length === 0 ? (
              <div className="px-4 py-4 text-[13px] text-[var(--text-muted)]">Файлы не прикреплены.</div>
            ) : files.map((file) => (
              <div key={file.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-[13px] text-[var(--text-primary)]">{file.filename}</div>
                  <div className="text-[11px] text-[var(--text-muted)] tabular-nums">{formatBytes(file.size_bytes)}</div>
                </div>
                <button type="button" onClick={() => onDeleteFile(file.id)} aria-label={`Удалить ${file.filename}`} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--status-danger)]">
                  <Trash width={14} height={14} strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <h2 className="text-[17px] font-normal text-[var(--text-primary)]">Чаты по доверителю</h2>
          <div className="divide-y divide-[var(--border-hairline)] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
            {threads.length === 0 ? (
              <div className="px-4 py-4 text-[13px] text-[var(--text-muted)]">Нет связанных чатов.</div>
            ) : threads.map((t) => (
              <button key={t.id} type="button" onClick={() => onOpenThread(t.id)} className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-[var(--bg-hover)]">
                <span className="flex min-w-0 items-center gap-2 text-[13px] text-[var(--text-primary)]"><ChatBubble width={14} height={14} strokeWidth={1.5} className="shrink-0" /><span className="truncate">{t.title}</span></span>
                <span className="shrink-0 text-[11px] text-[var(--text-muted)] tabular-nums">{t.updated_at.slice(0, 10)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
