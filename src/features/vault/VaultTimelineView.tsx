import { useState } from "react";
import { ArrowLeft, Clock, NavArrowRight, Page, PageEdit, Refresh } from "iconoir-react";
import { buildTimelineTipTapDoc } from "@/features/vault/vaultExport";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { toast } from "@/store/useToastStore";
import type { TimelinePayload, VaultAnalysisRecord, VaultRecord } from "@/types/legal";

interface VaultTimelineViewProps {
  vault: VaultRecord;
  analysis: VaultAnalysisRecord | null;
  scopeFileIds: string[];
  onSaved: (record: VaultAnalysisRecord) => void;
  onBack: () => void;
}

export function VaultTimelineView({
  vault,
  analysis,
  scopeFileIds,
  onSaved,
  onBack,
}: VaultTimelineViewProps) {
  const openVaultPeek = useAppStore((s) => s.openVaultPeek);
  const openDocument = useAppStore((s) => s.openDocument);
  const refreshRecents = useAppStore((s) => s.refreshRecents);

  const [title, setTitle] = useState(analysis?.title || `Хронология — ${vault.name}`);
  const [payload, setPayload] = useState<TimelinePayload>(
    (analysis?.payload as TimelinePayload | undefined) ?? { events: [] },
  );
  const [running, setRunning] = useState(false);

  async function handleGenerate() {
    if (running) return;
    setRunning(true);
    try {
      const rec = await ipc.runVaultTimeline(vault.id, title.trim() || "Хронология дела", scopeFileIds);
      setPayload(rec.payload as TimelinePayload);
      onSaved(rec);
      toast("Процессуальная хронология сформирована");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Ошибка построения хронологии", "danger");
    } finally {
      setRunning(false);
    }
  }

  async function handleExportToEditor() {
    const { json } = buildTimelineTipTapDoc(title, payload);
    const saved = await ipc.saveDocument({
      title,
      doc_type: "legal_memo",
      client_id: vault.client_id,
      content_json: JSON.stringify(json),
    });
    await refreshRecents();
    openDocument(saved.id);
    toast("Хронология перенесена в редактор Legal");
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-[920px] flex-col px-8 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <div className="flex items-center gap-1.5 text-[13px] text-[var(--text-muted)]">
          <button type="button" onClick={onBack} className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] px-1.5 py-1 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
            <ArrowLeft width={14} height={14} strokeWidth={1.5} />
            <span>{vault.name}</span>
          </button>
          <NavArrowRight width={13} height={13} strokeWidth={1.5} />
          <input
            aria-label="Название хронологии"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-[260px] rounded-[4px] bg-transparent px-1.5 py-0.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface)] focus:bg-[var(--bg-surface)] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          {payload.events.length > 0 && (
            <button type="button" onClick={() => void handleExportToEditor()} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
              <PageEdit width={13} height={13} strokeWidth={1.5} />
              <span>В редактор</span>
            </button>
          )}
          <button
            type="button"
            disabled={running}
            onClick={() => void handleGenerate()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[4px] bg-[var(--btn-primary-bg)] px-3.5 text-[12px] font-medium text-[var(--btn-primary-fg)] disabled:opacity-50"
          >
            <Refresh width={13} height={13} strokeWidth={1.5} className={running ? "animate-spin" : ""} />
            <span>{running ? "Извлечение..." : "Собрать хронологию"}</span>
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-6">
        {payload.events.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Clock width={28} height={28} strokeWidth={1.5} className="text-[var(--text-muted)]" />
            <div className="text-[14px] font-medium text-[var(--text-primary)]">Хронология ещё не построена</div>
            <p className="max-w-[420px] text-[13px] text-[var(--text-muted)]">
              Нажмите «Собрать хронологию», чтобы выстроить ключевые даты, договоры, претензии и судебные акты по порядку со ссылками на документы.
            </p>
          </div>
        ) : (
          <ol className="relative ml-3 space-y-5 border-l border-[var(--border-hairline)] pl-6">
            {payload.events.map((ev, idx) => (
              <li key={`${ev.date}-${idx}`} className="relative">
                <span className="absolute top-1.5 -left-[29px] h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-canvas)] bg-[var(--text-primary)]" />
                <div className="tabular-nums text-[12px] font-medium text-[var(--text-muted)]">
                  {ev.display_date || ev.date}
                </div>
                <div className="mt-0.5 text-[14px] font-medium text-[var(--text-primary)]">{ev.event}</div>
                <p className="mt-1 text-[13px] leading-[1.55] text-[var(--text-secondary)]">{ev.summary}</p>
                {ev.file_id && (
                  <button
                    type="button"
                    onClick={() => openVaultPeek({
                      fileId: ev.file_id as string,
                      chunkId: ev.chunk_id ?? undefined,
                      quote: ev.quote,
                      label: `${ev.filename}${ev.location_label ? `, ${ev.location_label}` : ""}`,
                    })}
                    className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <Page width={11} height={11} strokeWidth={1.5} />
                    <span>{ev.filename}{ev.location_label ? `, ${ev.location_label}` : ""}</span>
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
