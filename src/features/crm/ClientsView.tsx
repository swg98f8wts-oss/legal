import { useCallback, useEffect, useMemo, useState } from "react";
import { NavArrowRight, Plus } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ClientFormModal } from "@/features/crm/ClientFormModal";
import { ClientProfile } from "@/features/crm/ClientProfile";
import { CLIENT_KIND_OPTIONS, getClientKindLabel, matchesClientKind } from "@/features/crm/clientLabels";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { confirmDelete } from "@/store/useConfirmStore";
import { toast } from "@/store/useToastStore";
import type { ClientRecord } from "@/types/legal";

const KIND_FILTERS = [{ value: "all", label: "Все" }, ...CLIENT_KIND_OPTIONS];

export function ClientsView() {
  const activeClientId = useAppStore((s) => s.activeClientId);
  const openClient = useAppStore((s) => s.openClient);

  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [modalClient, setModalClient] = useState<ClientRecord | null | undefined>(undefined);
  const [loading, setLoading] = useState(false);

  const loadClients = useCallback(async () => {
    setLoading(true);
    try { setClients(await ipc.listClients(query.trim() || null)); }
    catch { setClients([]); }
    finally { setLoading(false); }
  }, [query]);

  useEffect(() => { void loadClients(); }, [loadClients]);

  const visibleClients = useMemo(
    () => clients.filter((c) => matchesClientKind(c.kind, kindFilter)),
    [clients, kindFilter],
  );

  const selectedClient = useMemo(
    () => (activeClientId ? clients.find((c) => c.id === activeClientId) ?? null : null),
    [clients, activeClientId],
  );

  async function handleDelete(clientId: string) {
    const ok = await confirmDelete("Удалить доверителя?", "Вы уверены, что хотите удалить этого доверителя?");
    if (!ok) return;
    await ipc.deleteClient(clientId);
    openClient(null);
    await loadClients();
    toast("Доверитель удалён");
  }

  return (
    <>
      {selectedClient ? (
        <ClientProfile
          client={selectedClient}
          onBack={() => openClient(null)}
          onEdit={() => setModalClient(selectedClient)}
          onDelete={() => void handleDelete(selectedClient.id)}
        />
      ) : (
        <section className="mx-auto flex w-full max-w-[1000px] flex-col gap-5 px-8 py-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-[28px] leading-[1.15] font-normal text-[var(--text-primary)]">Доверители</h1>
            <Button variant="primary" onClick={() => setModalClient(null)}>
              <Plus width={15} height={15} strokeWidth={1.5} />
              <span>Новый доверитель</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="w-full max-w-[340px]">
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по названию, ИНН или делу..." aria-label="Поиск доверителей" />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {KIND_FILTERS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setKindFilter(opt.value)}
                  className={[
                    "h-7 cursor-pointer rounded-[4px] border px-2.5 text-[12px] transition-colors duration-[var(--duration-fast)]",
                    kindFilter === opt.value
                      ? "border-[var(--text-primary)] bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]",
                  ].join(" ")}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
            {loading ? (
              <div className="px-4 py-8 text-center text-[13px] text-[var(--text-muted)]">Загрузка доверителей...</div>
            ) : visibleClients.length === 0 ? (
              <div className="px-4 py-8 text-center text-[13px] text-[var(--text-muted)]">
                Доверители не найдены. Добавьте первого доверителя для автозаполнения документов.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {visibleClients.map((client) => (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => openClient(client.id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-hover)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-medium text-[var(--text-primary)]">{client.name}</span>
                        <span className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                          {getClientKindLabel(client.kind)}
                        </span>
                        {client.inn && <span className="text-[12px] text-[var(--text-muted)] tabular-nums">ИНН {client.inn}</span>}
                      </div>
                      {client.matter_summary && <div className="mt-1 line-clamp-1 text-[13px] text-[var(--text-secondary)]">{client.matter_summary}</div>}
                    </div>
                    <NavArrowRight width={16} height={16} strokeWidth={1.5} className="shrink-0 text-[var(--text-muted)]" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {modalClient !== undefined && (
        <ClientFormModal
          client={modalClient}
          onClose={() => setModalClient(undefined)}
          onSaved={(saved) => {
            setModalClient(undefined);
            void loadClients().then(() => { if (selectedClient) openClient(saved.id); });
          }}
        />
      )}
    </>
  );
}
