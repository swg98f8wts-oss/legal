import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatRubles } from "@/features/editor/AutoHeaderHelper";
import { ipc } from "@/lib/ipc";
import type { PenaltyMode, PenaltyResult } from "@/types/legal";

interface PenaltyCalculatorTabProps {
  onInsertTable: (result: PenaltyResult) => void;
}

const MODES: Array<{ value: PenaltyMode; label: string }> = [
  { value: "gk395", label: "Проценты по ст. 395 ГК РФ" },
  { value: "daily_percent", label: "Договорная (% в день)" },
  { value: "key_rate_fraction", label: "Доля ставки ЦБ (1/N)" },
  { value: "zozpp_1pct", label: "ЗоЗПП — 1% в день (товар)" },
  { value: "zozpp_3pct", label: "ЗоЗПП — 3% в день (услуги)" },
];

export function PenaltyCalculatorTab({ onInsertTable }: PenaltyCalculatorTabProps) {
  const [mode, setMode] = useState<PenaltyMode>("gk395");
  const [principal, setPrincipal] = useState("100000");
  const [dateFrom, setDateFrom] = useState("2025-01-01");
  const [dateTo, setDateTo] = useState("2025-06-01");
  const [rate, setRate] = useState("0.1");
  const [result, setResult] = useState<PenaltyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const needsRate = mode === "daily_percent" || mode === "key_rate_fraction";

  function handleModeChange(nextMode: PenaltyMode) {
    setMode(nextMode);
    setResult(null);
    setError(null);
    if (nextMode === "key_rate_fraction") setRate("300");
    else if (nextMode === "daily_percent") setRate("0.1");
  }

  async function handleCalc() {
    setError(null);
    const num = Number(principal.replace(/\s+/g, "").replace(",", "."));
    if (!Number.isFinite(num) || num <= 0) {
      setError("Укажите корректную сумму долга");
      return;
    }
    let parsedRate: number | null = null;
    if (needsRate) {
      const candidate = Number(rate.replace(/\s+/g, "").replace(",", "."));
      if (!Number.isFinite(candidate) || candidate <= 0) {
        setError(mode === "key_rate_fraction" ? "Укажите знаменатель доли больше 0" : "Укажите ставку больше 0");
        return;
      }
      parsedRate = candidate;
    }
    setLoading(true);
    try {
      const res = await ipc.calculatePenalty({
        mode,
        principal_kopecks: Math.round(num * 100),
        date_from: dateFrom,
        date_to: dateTo,
        rate: parsedRate,
      });
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось выполнить расчёт");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2.5">
      <label className="flex flex-col gap-1 text-[12px] text-[var(--text-secondary)]">
        Режим расчёта
        <select
          aria-label="Режим расчёта неустойки"
          value={mode}
          onChange={(e) => handleModeChange(e.target.value as PenaltyMode)}
          className="h-8 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[13px] text-[var(--text-primary)]"
        >
          {MODES.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-[12px] text-[var(--text-secondary)]">
        Сумма долга (₽)
        <Input aria-label="Сумма долга (₽)" value={principal} onChange={(e) => { setPrincipal(e.target.value); setResult(null); }} className="tabular-nums" />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-[12px] text-[var(--text-secondary)]">
          Дата с
          <Input type="date" aria-label="Дата с" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setResult(null); }} />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-[var(--text-secondary)]">
          Дата по
          <Input type="date" aria-label="Дата по" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setResult(null); }} />
        </label>
      </div>

      {needsRate && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--text-secondary)]">
          {mode === "key_rate_fraction" ? "Знаменатель доли (например, 300 для 1/300)" : "Ставка (% в день)"}
          <Input aria-label="Ставка" value={rate} onChange={(e) => { setRate(e.target.value); setResult(null); }} className="tabular-nums" />
        </label>
      )}

      {error && <p className="text-[12px] text-[var(--status-danger)]">{error}</p>}

      <Button size="sm" variant="primary" onClick={() => void handleCalc()} disabled={loading}>
        {loading ? "Расчёт..." : "Рассчитать"}
      </Button>

      {result && (
        <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-[12px]">
          <div className="flex items-baseline justify-between">
            <span className="text-[var(--text-muted)]">Итого ({result.total_days} дн.):</span>
            <span className="text-[15px] font-medium text-[var(--text-primary)] tabular-nums">{formatRubles(result.total_kopecks)}</span>
          </div>
          <div className="mt-1 text-[var(--text-muted)]">{result.legal_basis}</div>
          <div className="mt-2 max-h-28 overflow-y-auto border-t border-[var(--border-hairline)] pt-1.5">
            {result.periods.map((p) => (
              <div key={`${p.from}-${p.to}`} className="flex justify-between py-0.5 text-[11px] tabular-nums text-[var(--text-secondary)]">
                <span>{p.from} — {p.to} ({p.days} дн., {p.rate_percent}%)</span>
                <span>{formatRubles(p.amount_kopecks)}</span>
              </div>
            ))}
          </div>
          <div className="mt-2.5 flex justify-end">
            <Button size="sm" variant="secondary" onClick={() => onInsertTable(result)}>Вставить таблицу расчёта</Button>
          </div>
        </div>
      )}
    </div>
  );
}
