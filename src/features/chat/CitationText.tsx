import type { ReactNode } from "react";
import { findCitationsInText } from "@/lib/citations";
import type { LawPeekRef } from "@/types/legal";

interface CitationTextProps {
  text: string;
  onOpenCitation: (ref: LawPeekRef) => void;
}

export function CitationText({ text, onOpenCitation }: CitationTextProps) {
  const matches = findCitationsInText(text);
  const nodes: ReactNode[] = [];
  let lastIndex = 0;

  for (const match of matches) {
    if (match.start > lastIndex) {
      nodes.push(text.slice(lastIndex, match.start));
    }

    const ref: LawPeekRef = match.clauseNum
      ? { codeId: match.codeId, articleNum: match.articleNum, clauseNum: match.clauseNum }
      : { codeId: match.codeId, articleNum: match.articleNum };

    nodes.push(
      <button
        key={`${match.start}-${match.raw}`}
        type="button"
        onClick={() => onOpenCitation(ref)}
        className="inline cursor-pointer rounded-[4px] p-0 text-left font-normal text-[var(--text-primary)] underline decoration-[var(--border-hairline)] underline-offset-[3px] transition-[text-decoration-color] duration-[var(--duration-fast)] ease-[var(--ease-harvey)] hover:decoration-[var(--text-primary)] focus-visible:outline-1 focus-visible:outline-[var(--text-primary)]"
      >
        {match.raw}
      </button>,
    );
    lastIndex = match.end;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return (
    <div className="whitespace-pre-wrap text-[15px] leading-[1.6] font-normal text-[var(--text-primary)]">
      {nodes}
    </div>
  );
}
