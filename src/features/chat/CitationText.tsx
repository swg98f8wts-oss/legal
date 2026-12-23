import type { ReactNode } from "react";
import { findCitationsInText } from "@/lib/citations";
import type { LawPeekRef, VaultPeekRef } from "@/types/legal";
import { InlineCitationPill } from "./InlineCitationPill";

interface CitationTextProps {
  text: string;
  onOpenCitation: (ref: LawPeekRef) => void;
  onOpenVaultSource?: (ref: VaultPeekRef) => void;
}

const VAULT_CITE_RE = /\[\[vault:([^:\]]+):([^|\]]+)\|([^\]]+)\]\]/g;
const MD_LINK_RE = /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;

function renderLawCitations(segment: string, keyPrefix: string, onOpenCitation: (ref: LawPeekRef) => void): ReactNode[] {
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
      <InlineCitationPill
        key={`${keyPrefix}-${m.start}-${m.raw}`}
        kind="law"
        label={m.raw}
        lawRef={ref}
        onOpenLaw={onOpenCitation}
      />,
    );
    cursor = m.end;
  }
  if (cursor < segment.length) out.push(segment.slice(cursor));
  return out;
}

function renderLinksAndLaws(
  segment: string,
  keyPrefix: string,
  onOpenCitation: (ref: LawPeekRef) => void,
  onOpenVaultSource?: (ref: VaultPeekRef) => void,
): ReactNode[] {
  const out: ReactNode[] = [];
  let cursor = 0;
  let idx = 0;
  VAULT_CITE_RE.lastIndex = 0;
  let vm: RegExpExecArray | null;
  while ((vm = VAULT_CITE_RE.exec(segment)) !== null) {
    if (vm.index > cursor) {
      out.push(...renderWebAndLaws(segment.slice(cursor, vm.index), `${keyPrefix}-pre-${idx}`, onOpenCitation));
    }
    const vaultRef: VaultPeekRef = { fileId: vm[1], chunkId: vm[2], label: vm[3] };
    out.push(
      <InlineCitationPill
        key={`${keyPrefix}-v-${idx}`}
        kind="vault"
        label={vm[3]}
        vaultRef={vaultRef}
        onOpenVault={(ref) => onOpenVaultSource?.(ref)}
      />,
    );
    cursor = vm.index + vm[0].length;
    idx += 1;
  }
  if (cursor < segment.length) {
    out.push(...renderWebAndLaws(segment.slice(cursor), `${keyPrefix}-tail-${idx}`, onOpenCitation));
  }
  return out;
}

function renderWebAndLaws(segment: string, keyPrefix: string, onOpenCitation: (ref: LawPeekRef) => void): ReactNode[] {
  const out: ReactNode[] = [];
  let cursor = 0;
  let idx = 0;
  MD_LINK_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MD_LINK_RE.exec(segment)) !== null) {
    if (m.index > cursor) {
      out.push(...renderLawCitations(segment.slice(cursor, m.index), `${keyPrefix}-t-${idx}`, onOpenCitation));
    }
    out.push(
      <InlineCitationPill
        key={`${keyPrefix}-w-${idx}`}
        kind="web"
        title={m[2]}
        url={m[3]}
      />,
    );
    cursor = m.index + m[0].length;
    idx += 1;
  }
  if (cursor < segment.length) {
    out.push(...renderLawCitations(segment.slice(cursor), `${keyPrefix}-e-${idx}`, onOpenCitation));
  }
  return out;
}

function renderInline(
  line: string,
  lineKey: string,
  onOpenCitation: (ref: LawPeekRef) => void,
  onOpenVaultSource?: (ref: VaultPeekRef) => void,
): ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  const out: ReactNode[] = [];
  tokens.forEach((tok, idx) => {
    if (!tok) return;
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      out.push(
        <span key={`${lineKey}-b-${idx}`} className="font-medium text-[var(--text-primary)]">
          {renderLinksAndLaws(tok.slice(2, -2), `${lineKey}-b-${idx}`, onOpenCitation, onOpenVaultSource)}
        </span>,
      );
    } else if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      out.push(
        <code key={`${lineKey}-c-${idx}`} className="rounded-[4px] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[13px] text-[var(--text-primary)]">
          {tok.slice(1, -1)}
        </code>,
      );
    } else {
      out.push(...renderLinksAndLaws(tok, `${lineKey}-t-${idx}`, onOpenCitation, onOpenVaultSource));
    }
  });
  return out;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let current = "";
  let bracketDepth = 0;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i += 1;
      continue;
    }
    if (ch === "[" && trimmed[i + 1] === "[") {
      bracketDepth += 1;
      current += "[[";
      i += 1;
      continue;
    }
    if (ch === "]" && trimmed[i + 1] === "]" && bracketDepth > 0) {
      bracketDepth -= 1;
      current += "]]";
      i += 1;
      continue;
    }
    if (ch === "|" && bracketDepth === 0) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparator(line: string): boolean {
  const t = line.trim();
  return /^\|?[\s:-]+(?:\|[\s:-]+)+\|?$/.test(t) && t.includes("-");
}

export function CitationText({ text, onOpenCitation, onOpenVaultSource }: CitationTextProps) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trimEnd();
    if (!line.trim()) {
      blocks.push(<div key={`sp-${i}`} className="h-1" />);
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().includes("|")) {
        rows.push(splitTableRow(lines[j]));
        j += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-[6px] border border-[var(--border-hairline)]">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                {headers.map((h, hi) => (
                  <th key={`th-${hi}`} className="px-3 py-2 font-medium text-[var(--text-primary)]">
                    {renderInline(h, `tbl-${i}-h-${hi}`, onOpenCitation, onOpenVaultSource)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={`tr-${ri}`} className="border-b border-[var(--border-hairline)] last:border-b-0">
                  {headers.map((_, ci) => (
                    <td key={`td-${ri}-${ci}`} className="px-3 py-2 align-top font-normal text-[var(--text-secondary)]">
                      {renderInline(r[ci] ?? "", `tbl-${i}-r-${ri}-c-${ci}`, onOpenCitation, onOpenVaultSource)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      i = j - 1;
      continue;
    }

    if (/^-{3,}$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} className="my-2 border-t border-[var(--border-hairline)]" />);
      continue;
    }
    if (line.startsWith("### ")) {
      blocks.push(
        <h3 key={`h3-${i}`} className="pt-2 text-[15px] leading-[1.35] font-medium text-[var(--text-primary)]">
          {renderInline(line.slice(4), `h3-${i}`, onOpenCitation, onOpenVaultSource)}
        </h3>,
      );
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push(
        <h2 key={`h2-${i}`} className="pt-2 text-[17px] leading-[1.3] font-medium text-[var(--text-primary)]">
          {renderInline(line.slice(3), `h2-${i}`, onOpenCitation, onOpenVaultSource)}
        </h2>,
      );
      continue;
    }
    if (line.startsWith("# ")) {
      blocks.push(
        <h1 key={`h1-${i}`} className="pt-2 text-[19px] leading-[1.25] font-medium text-[var(--text-primary)]">
          {renderInline(line.slice(2), `h1-${i}`, onOpenCitation, onOpenVaultSource)}
        </h1>,
      );
      continue;
    }
    if (line.startsWith("> ")) {
      blocks.push(
        <blockquote key={`bq-${i}`} className="border-l-2 border-[var(--text-muted)] pl-3 text-[14px] text-[var(--text-secondary)]">
          {renderInline(line.slice(2), `bq-${i}`, onOpenCitation, onOpenVaultSource)}
        </blockquote>,
      );
      continue;
    }
    const orderedMatch = line.match(/^\s*(\d+[.)])\s+(.*)$/);
    if (orderedMatch) {
      blocks.push(
        <div key={`ol-${i}`} className="flex items-start gap-2 pl-1">
          <span className="min-w-[18px] shrink-0 text-[14px] font-medium text-[var(--text-muted)] tabular-nums">
            {orderedMatch[1]}
          </span>
          <div className="min-w-0 flex-1">{renderInline(orderedMatch[2], `ol-${i}`, onOpenCitation, onOpenVaultSource)}</div>
        </div>,
      );
      continue;
    }
    const bulletMatch = line.match(/^\s*(?:•|-|\*)\s+(.*)$/);
    if (bulletMatch) {
      blocks.push(
        <div key={`li-${i}`} className="flex items-start gap-2.5 pl-1">
          <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--text-muted)]" />
          <div className="min-w-0 flex-1">{renderInline(bulletMatch[1], `li-${i}`, onOpenCitation, onOpenVaultSource)}</div>
        </div>,
      );
      continue;
    }
    blocks.push(
      <div key={`p-${i}`} className="whitespace-pre-wrap">
        {renderInline(line, `p-${i}`, onOpenCitation, onOpenVaultSource)}
      </div>,
    );
  }

  return (
    <div className="space-y-2 text-[15px] leading-[1.65] font-normal text-[var(--text-primary)]">
      {blocks}
    </div>
  );
}
