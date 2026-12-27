import { useCallback, useEffect, useState } from "react";
import { open as dialogOpen } from "@tauri-apps/plugin-dialog";
import { Plus, Upload } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { DocumentsQuickStart } from "@/features/documents/DocumentsQuickStart";
import { DocumentsTable } from "@/features/documents/DocumentsTable";
import { TemplatesTab } from "@/features/documents/TemplatesTab";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { confirmDelete } from "@/store/useConfirmStore";
import { toast } from "@/store/useToastStore";
import type { ClientRecord, DocumentRecord, TemplateRecord } from "@/types/legal";

export function DocumentsHub() {
  const { openDocument, refreshRecents } = useAppStore();
  const [tab, setTab] = useState<"docs" | "templates">("docs");
  const [query, setQuery] = useState("");
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [d, t, c] = await Promise.all([
      ipc.listDocuments(null, query.trim() || null),
      ipc.listTemplates(null),
      ipc.listClients(null),
    ]);
    setDocs(d);
    setTemplates(t);
    setClients(c);
  }, [query]);

  useEffect(() => {
    void loadAll().catch(() => {});
  }, [loadAll]);

  function formatErr(e: unknown, fallback: string): string {
    if (typeof e === "string" && e.trim()) return e;
    if (e && typeof e === "object" && "message" in e && typeof e.message === "string" && e.message.trim()) {
      return e.message;
    }
    return fallback;
  }

  async function handleNewDocument() {
    setError(null);
    setQuickBusy("blank");
    try {
      const created = await ipc.saveDocument({
        title: "Новый документ",
        doc_type: "other",
        content_json: JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] }),
      });
      await refreshRecents();
      openDocument(created.id);
    } catch (e) {
      const msg = formatErr(e, "Не удалось создать документ");
      setError(msg);
      toast(msg, "danger");
    } finally {
      setQuickBusy(null);
    }
  }

  async function handleQuickTemplate(tpl: TemplateRecord) {
    setError(null);
    setQuickBusy(tpl.category);
    try {
      const created = await ipc.createFromTemplate(tpl.id, null, null, null);
      await refreshRecents();
      toast(`Создан документ по шаблону «${tpl.name}»`);
      openDocument(created.id);
    } catch (e) {
      const msg = formatErr(e, "Не удалось создать документ из шаблона");
      setError(msg);
      toast(msg, "danger");
    } finally {
      setQuickBusy(null);
    }
  }

  async function handleImportDocx() {
    setError(null);
    try {
      const selected = await dialogOpen({ multiple: false, filters: [{ name: "Word", extensions: ["docx"] }] });
      if (!selected || typeof selected !== "string") return;
      const content = await ipc.importDocx(selected);
      const base = selected.split(/[\\/]/).pop()?.replace(/\.docx$/i, "") || "Импортированный документ";
      const created = await ipc.saveDocument({ title: base, doc_type: "other", content_json: JSON.stringify(content) });
      await refreshRecents();
      openDocument(created.id);
    } catch (e) {
      const msg = formatErr(e, "Не удалось импортировать .docx");
      setError(msg);
      toast(msg, "danger");
    }
  }

  async function handleAssignClient(docId: string, clientId: string) {
    setError(null);
    try {
      await ipc.assignDocumentClient(docId, clientId || null);
      await loadAll();
    } catch (e) {
      const msg = formatErr(e, "Не удалось привязать доверителя");
      setError(msg);
      toast(msg, "danger");
    }
  }

  async function handleDelete(docId: string) {
    setError(null);
    const ok = await confirmDelete("Удалить документ?", "Вы уверены, что хотите удалить этот документ?");
    if (!ok) return;
    try {
      await ipc.deleteDocument(docId);
      await Promise.all([loadAll(), refreshRecents()]);
      toast("Документ удалён");
    } catch (e) {
      const msg = formatErr(e, "Не удалось удалить документ");
      setError(msg);
      toast(msg, "danger");
    }
  }

  return (
    <section className="mx-auto flex h-full w-full max-w-[1040px] flex-col gap-5 px-8 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-normal text-[var(--text-primary)]">Документы</h1>
          <div className="mt-3 flex gap-5 border-b border-[var(--border-hairline)]">
            {(["docs", "templates"] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={[
                  "cursor-pointer border-b-2 pb-2 text-[14px] transition-colors duration-[var(--duration-fast)]",
                  tab === key
                    ? "border-[var(--text-primary)] font-medium text-[var(--text-primary)]"
                    : "border-transparent font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                {key === "docs" ? "Мои документы" : "Шаблоны"}
              </button>
            ))}
          </div>
        </div>
        {tab === "docs" && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => void handleImportDocx()}>
              <Upload width={15} height={15} strokeWidth={1.5} />
              <span>Импорт .docx</span>
            </Button>
            <Button variant="primary" onClick={() => void handleNewDocument()}>
              <Plus width={15} height={15} strokeWidth={1.5} />
              <span>Новый документ</span>
            </Button>
          </div>
        )}
      </div>

      {error && <p className="text-[13px] text-[var(--status-danger)]">{error}</p>}

      {tab === "templates" ? (
        <TemplatesTab
          templates={templates}
          clients={clients}
          onRefresh={async () => { await loadAll(); await refreshRecents(); }}
          onOpenDoc={openDocument}
        />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="max-w-[340px]">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по названию или тексту..."
              aria-label="Поиск документов"
            />
          </div>
          {docs.length === 0 && !query.trim() ? (
            <DocumentsQuickStart
              templates={templates}
              busyKey={quickBusy}
              onCreateFromTemplate={(tpl) => void handleQuickTemplate(tpl)}
              onCreateBlank={() => void handleNewDocument()}
            />
          ) : (
            <DocumentsTable
              docs={docs}
              clients={clients}
              hasQuery={Boolean(query.trim())}
              onOpenDoc={openDocument}
              onAssignClient={(docId, clientId) => void handleAssignClient(docId, clientId)}
              onDeleteDoc={(docId) => void handleDelete(docId)}
            />
          )}
        </div>
      )}
    </section>
  );
}
