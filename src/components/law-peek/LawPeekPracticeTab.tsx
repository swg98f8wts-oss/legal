import { Button } from "@/components/ui/Button";
import type { PracticeCase } from "@/types/legal";

interface LawPeekPracticeTabProps {
  cases: PracticeCase[];
  loading: boolean;
  onInsertRef: (text: string) => void;
}

export function LawPeekPracticeTab({
  cases,
  loading,
  onInsertRef,
}: LawPeekPracticeTabProps) {
  if (loading) {
    return (
      <p className="py-6 text-[13px] font-normal text-[var(--text-muted)]">
        Поиск судебной практики...
      </p>
    );
  }

  if (cases.length === 0) {
    return (
      <p className="py-6 text-[13px] font-normal text-[var(--text-muted)]">
        По этой норме нет позиций в локальной базе практики.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {cases.map((item) => {
        const refText = `${item.case_number} (${item.court_name}, ${item.decision_date})`;
        return (
          <article
            key={item.id}
            className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3"
          >
            <div className="text-[13px] leading-[1.35] font-medium text-[var(--text-primary)]">
              {item.case_number}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] font-normal text-[var(--text-muted)] tabular-nums">
              <span>{item.court_name}</span>
              <span>{item.decision_date}</span>
            </div>
            <p className="mt-2 text-[13px] leading-[1.45] font-normal text-[var(--text-secondary)]">
              {item.legal_position || item.summary}
            </p>
            <div className="mt-2.5 flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onInsertRef(refText)}
              >
                Вставить ссылку
              </Button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
