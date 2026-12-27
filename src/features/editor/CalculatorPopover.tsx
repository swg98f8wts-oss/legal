import { useEffect, useRef, useState } from "react";
import { Xmark } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatRubles } from "@/features/editor/AutoHeaderHelper";
import { PenaltyCalculatorTab } from "@/features/editor/PenaltyCalculatorTab";
import { ipc } from "@/lib/ipc";
import type { ClaimKind, CourtType, PartyKind, PenaltyResult, StateDutyResult } from "@/types/legal";

interface CalculatorPopoverProps {
  onClose: () => void;
  onInsertDuty: (claimKopecks: number, dutyKopecks: number) => void;
  onInsertPenaltyTable: (result: PenaltyResult) => void;
}

const CLAIM_KINDS: Array<{ value: ClaimKind; label: string }> = [
  { value: "property", label: "Имущественный иск" },
  { value: "non_property", label: "Неимущественный иск" },
  { value: "court_order", label: "Судебный приказ" },
  { value: "appeal", label: "Апелляционная жалоба" },
  { value: "cassation", label: "Кассационная жалоба" },
  { value: "supreme_cassation", label: "Кассационная жалоба в ВС РФ" },
  { value: "supervisory", label: "Надзорная жалоба" },
  { value: "bankruptcy", label: "Банкротство" },
];

export function CalculatorPopover({ onClose, onInsertDuty, onInsertPenaltyTable }: CalculatorPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<"duty" | "penalty">("duty");
  const [courtType, setCourtType] = useState<CourtType>("soyu");
  const [claimKind, setClaimKind] = useState<ClaimKind>("property");
  const [partyKind, setPartyKind] = useState<PartyKind>("individual");
  const [isConsumer, setIsConsumer] = useState(false);
  const [amountStr, setAmountStr] = useState("100000");
  const [calcState, setCalcState] = useState<{ result: StateDutyResult; claimKopecks: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const onMouseDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onMouseDown);
    };
  }, [onClose]);

  const needsAmount = claimKind === "property" || claimKind === "court_order";
  const canApplyZozpp = partyKind === "individual" && claimKind === "property";
  const parsedAmount = Number(amountStr.replace(/\s+/g, "").replace(",", "."));
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const claimKopecks = needsAmount && validAmount ? Math.round(parsedAmount * 100) : 0;

  async function handleCalcDuty() {
    setError(null);
    if (needsAmount && !validAmount) {
      setError("Укажите корректную положительную цену иска (₽)");
      return;
    }
    setLoading(true);
    try {
      const res = await ipc.calculateStateDuty({
        court_type: courtType,
        claim_kind: claimKind,
        party_kind: partyKind,
        claim_amount_kopecks: needsAmount ? claimKopecks : null,
        is_consumer_zozpp: canApplyZozpp && isConsumer,
      });
      setCalcState({ result: res, claimKopecks });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка расчёта госпошлины");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Калькуляторы"
      className="no-print absolute right-0 top-10 z-30 w-[396px] max-w-[calc(100vw-32px)] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5"
      style={{ boxShadow: "var(--shadow-popover)" }}
    >
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
        <div className="flex items-center gap-3 whitespace-nowrap">
          <button type="button" onClick={() => setTab("duty")} className={`cursor-pointer whitespace-nowrap text-[13px] ${tab === "duty" ? "font-medium text-[var(--text-primary)]" : "font-normal text-[var(--text-muted)]"}`}>
            Госпошлина (259-ФЗ)
          </button>
          <button type="button" onClick={() => setTab("penalty")} className={`cursor-pointer whitespace-nowrap text-[13px] ${tab === "penalty" ? "font-medium text-[var(--text-primary)]" : "font-normal text-[var(--text-muted)]"}`}>
            Проценты 395 / Неустойка
          </button>
        </div>
        <button type="button" onClick={onClose} aria-label="Закрыть калькулятор" className="shrink-0 cursor-pointer rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]">
          <Xmark width={15} height={15} strokeWidth={1.5} />
        </button>
      </div>

      {tab === "penalty" ? (
        <PenaltyCalculatorTab onInsertTable={(r) => { onInsertPenaltyTable(r); onClose(); }} />
      ) : (
        <div className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2">
            <select aria-label="Суд" value={courtType} onChange={(e) => { setCourtType(e.target.value as CourtType); setCalcState(null); setError(null); }} className="h-8 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[13px] text-[var(--text-primary)]">
              <option value="soyu">СОЮ</option>
              <option value="arbitrazh">Арбитраж</option>
            </select>
            <select aria-label="Заявитель" value={partyKind} onChange={(e) => { setPartyKind(e.target.value as PartyKind); setCalcState(null); setError(null); }} className="h-8 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[13px] text-[var(--text-primary)]">
              <option value="individual">Физлицо</option>
              <option value="organization">Юрлицо</option>
            </select>
          </div>
          <select aria-label="Категория обращения" value={claimKind} onChange={(e) => { setClaimKind(e.target.value as ClaimKind); setCalcState(null); setError(null); }} className="h-8 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[13px] text-[var(--text-primary)]">
            {CLAIM_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
          {needsAmount && (
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-secondary)]">
              Цена иска (₽)
              <Input aria-label="Цена иска (₽)" value={amountStr} onChange={(e) => { setAmountStr(e.target.value); setCalcState(null); setError(null); }} className="tabular-nums" />
            </label>
          )}
          {canApplyZozpp && (
            <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--text-secondary)]">
              <input type="checkbox" checked={isConsumer} onChange={(e) => { setIsConsumer(e.target.checked); setCalcState(null); }} />
              Льгота ЗоЗПП (до 1 млн ₽)
            </label>
          )}
          {error && <p className="text-[12px] text-[var(--status-danger)]">{error}</p>}
          <Button size="sm" variant="primary" onClick={() => void handleCalcDuty()} disabled={loading}>
            {loading ? "Расчёт..." : "Рассчитать"}
          </Button>
          {calcState && (
            <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-[12px]">
              <div className="flex items-baseline justify-between">
                <span className="text-[var(--text-muted)]">Госпошлина:</span>
                <span className="text-[15px] font-medium text-[var(--text-primary)] tabular-nums">{formatRubles(calcState.result.duty_kopecks)}</span>
              </div>
              <div className="mt-1 text-[var(--text-secondary)]">{calcState.result.formula_text}</div>
              <div className="mt-0.5 text-[var(--text-muted)]">{calcState.result.legal_basis}</div>
              <div className="mt-2.5 flex justify-end">
                <Button size="sm" variant="secondary" onClick={() => { onInsertDuty(calcState.claimKopecks, calcState.result.duty_kopecks); onClose(); }}>
                  Вставить в шапку
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
