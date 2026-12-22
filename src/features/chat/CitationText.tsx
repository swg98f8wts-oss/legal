import type { ReactNode } from "react";
import { findCitationsInText } from "@/lib/citations";
import type { LawPeekRef } from "@/types/legal";

interface CitationTextProps {
  text: string;
  onOpenCitation: (ref: LawPeekRef) => void;
}

function renderWithCitations(segment: string, keyPrefix: string, onOpenCitation: (ref: LawPeekRef) => void): ReactNode[] {
  const matches = findCitationsInText(segment);
  if (matches.length === 0) return [segment];
  const out: ReactNode[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.start > cursor) out.push(segment.slice(cursor, m.start));
    const ref: LawPeekRef = m.clauseNum
      ? { codeId: m.codeId, articleNum: m.articleNum, clauseNum: m.clauseNum }
      : { codeId: m.codeId, articleNum: m.articleNum };
    out.push(
      <button
        key={`${keyPrefix}-${m.start}-${m.raw}`}
        type="button"
        onClick={() => onOpenCitation(ref)}
        className="inline cursor-pointer rounded-[4px] bg-[var(--bg-surface)] px-1 py-0.5 text-left font-medium text-[var(--text-primary)] underline decoration-[var(--border-hairline)] underline-offset-[3px] transition-colors hover:bg-[var(--bg-hover)] hover:decoration-[var(--text-primary)]"
      >
        {m.raw}
      </button>,
    );
    cursor = m.end;
  }
  if (cursor < segment.length) out.push(segment.slice(cursor));
  return out;
}

function renderInline(line: string, lineKey: string, onOpenCitation: (ref: LawPeekRef) => void): ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  const out: ReactNode[] = [];
  tokens.forEach((tok, idx) => {
    if (!tok) return;
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      out.push(
        <span key={`${lineKey}-b-${idx}`} className="font-medium text-[var(--text-primary)]">
          {renderWithCitations(tok.slice(2, -2), `${lineKey}-b-${idx}`, onOpenCitation)}
        </span>,
      );
    } else if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      out.push(
        <code key={`${lineKey}-c-${idx}`} className="rounded-[4px] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[13px] text-[var(--text-primary)]">
          {tok.slice(1, -1)}
        </code>,
      );
    } else {
      out.push(...renderWithCitations(tok, `${lineKey}-t-${idx}`, onOpenCitation));
    }
  });
  return out;
}

export function CitationText({ text, onOpenCitation }: CitationTextProps) {
  const lines = text.split("\n");
  return (
    <div className="space-y-2 text-[15px] leading-[1.65] font-normal text-[var(--text-primary)]">
      {lines.map((rawLine, i) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) return <div key={`sp-${i}`} className="h-1" />;

        if (line.startsWith("### ")) {
          return (
            <h3 key={`h3-${i}`} className="pt-2 text-[15px] leading-[1.35] font-medium text-[var(--text-primary)]">
              {renderInline(line.slice(4), `h3-${i}`, onOpenCitation)}
            </h3>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h2 key={`h2-${i}`} className="pt-2 text-[17px] leading-[1.3] font-medium text-[var(--text-primary)]">
              {renderInline(line.slice(3), `h2-${i}`, onOpenCitation)}
            </h2>
          );
        }
        const bulletMatch = line.match(/^\s*(?:•|-|\*)\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={`li-${i}`} className="flex items-start gap-2.5 pl-1">
              <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--text-muted)]" />
              <div className="min-w-0 flex-1">{renderInline(bulletMatch[1], `li-${i}`, onOpenCitation)}</div>
            </div>
          );
        }
        return (
          <div key={`p-${i}`} className="whitespace-pre-wrap">
            {renderInline(line, `p-${i}`, onOpenCitation)}
          </div>
        );
      })}
    </div>
  );
}
