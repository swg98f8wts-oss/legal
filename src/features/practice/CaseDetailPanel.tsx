import { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ChatBubbleEmpty, Check, Copy, OpenNewWindow } from "iconoir-react";
import { Button } from "@/components/ui/Button";
import { CitationText } from "@/features/chat/CitationText";
import { CATEGORY_LABELS, COURT_LEVEL_LABELS, parseArticleTag } from "@/features/practice/practiceLabels";
import { useAppStore } from "@/store/useAppStore";
import type { PracticeCase } from "@/types/legal";

interface CaseDetailPanelProps {
  item: PracticeCase | null;
}

function norm(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

function extractUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s)]+/i);
  return m ? m[0] : null;
}

export function CaseDetailPanel({ item }: CaseDetailPanelProps) {
  const openLawPeek = useAppStore((s) => s.openLawPeek);
  const editorInsertText = useAppStore((s) => s.editorInsertText);
  const openChatWithPrompt = useAppStore((s) => s.openChatWithPrompt);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!item) {
    return (
      <div className="flex h-full items-center justify-center px-8 text-center text-[14px] text-[var(--text-muted)]">
        Выберите судебный акт из списка слева для просмотра текста и правовой позиции.
      </div>
    );
  }

  function handleInsertReference() {
    if (!item) return;
    const refText = `${item.case_number} от ${item.decision_date} (${item.court_name})`;
    if (editorInsertText) {
      editorInsertText(refText);
      setFeedback("Вставлено в документ");
    } else {
      void navigator.clipboard?.writeText(refText);
      setFeedback("Ссылка скопирована");
    }
    window.setTimeout(() => setFeedback(null), 1800);
  }

  function handleAskAi() {
    if (!item) return;
    openChatWithPrompt(
      `Проанализируй правовую позицию по акту «${item.case_number}» от ${item.decision_date} (${item.title}) и объясни, как применить её в споре.`,
    );
  }

  const cited = item.cited_articles
    .map(parseArticleTag)
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const titleNorm = norm(item.title);
  const summaryNorm = norm(item.summary);
  const posNorm = norm(item.legal_position);
  const cleanFull = item.full_text.replace(/\s*Официальное опубликование:\s*https?:\/\/\S+/i, "").trim();
  const fullNorm = norm(cleanFull);
  const sourceUrl = extractUrl(item.full_text);

  const showSummary = Boolean(summaryNorm) && summaryNorm !== titleNorm && !fullNorm.startsWith(summaryNorm.slice(0, 120));
  const showPosition = Boolean(posNorm) && posNorm !== titleNorm && posNorm !== summaryNorm && !fullNorm.startsWith(posNorm.slice(0, 120));
  const showFullText = Boolean(fullNorm) && fullNorm !== titleNorm && fullNorm !== posNorm;

  return (
    <article className="flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <header className="shrink-0 border-b border-[var(--border-hairline)] px-6 py-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--text-muted)] tabular-nums">
          <span>{COURT_LEVEL_LABELS[item.court_level] ?? item.court_level}</span>
          <span>{item.decision_date}</span>
          {item.category && <span>{CATEGORY_LABELS[item.category] ?? item.category}</span>}
        </div>
        <h2 className="mt-1.5 text-[20px] leading-[1.25] font-normal text-[var(--text-primary)]">{item.case_number}</h2>
        <div className="mt-1 text-[13px] font-normal text-[var(--text-secondary)]">{item.court_name}</div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto flex max-w-[70ch] flex-col gap-5">
          <h3 className="text-[16px] leading-[1.4] font-medium text-[var(--text-primary)]">{item.title}</h3>

          {showSummary && (
            <p className="text-[14px] leading-[1.65] font-normal text-[var(--text-secondary)]">{item.summary}</p>
          )}

          {showPosition && (
            <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <div className="mb-1.5 text-[12px] font-medium text-[var(--text-muted)]">Правовая позиция</div>
              <CitationText text={item.legal_position} onOpenCitation={openLawPeek} />
            </div>
          )}

          {showFullText && (
            <section className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
              <div className="text-[12px] font-medium text-[var(--text-muted)]">Текст судебного акта</div>
              <CitationText text={cleanFull} onOpenCitation={openLawPeek} />
            </section>
          )}

          {cited.length > 0 && (
            <div className="border-t border-[var(--border-hairline)] pt-4">
              <div className="text-[12px] font-medium text-[var(--text-muted)]">Упомянутые нормы</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {cited.map((art) => (
                  <button
                    key={`${art.codeId}:${art.articleNum}`}
                    type="button"
                    onClick={() => openLawPeek({ codeId: art.codeId, articleNum: art.articleNum })}
                    className="h-7 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[12px] font-normal text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    {art.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] px-6 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="primary" onClick={handleInsertReference}>
            {feedback ? <Check width={14} height={14} strokeWidth={1.5} /> : <Copy width={14} height={14} strokeWidth={1.5} />}
            <span>{feedback ?? "Вставить ссылку в документ"}</span>
          </Button>
          <Button size="sm" variant="secondary" onClick={handleAskAi}>
            <ChatBubbleEmpty width={14} height={14} strokeWidth={1.5} />
            <span>Спросить у Агента</span>
          </Button>
          {sourceUrl && (
            <Button size="sm" variant="ghost" onClick={() => void openUrl(sourceUrl).catch(() => window.open(sourceUrl, "_blank"))}>
              <OpenNewWindow width={14} height={14} strokeWidth={1.5} />
              <span>pravo.gov.ru</span>
            </Button>
          )}
        </div>
        <span className="text-[12px] text-[var(--text-muted)]">
          {item.source === "vsrf_plenum" ? "Пленум ВС РФ" : item.source === "pravo_ksrf" ? "КС РФ (pravo.gov.ru)" : item.source}
        </span>
      </footer>
    </article>
  );
}
