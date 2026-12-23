import { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Book, Globe, OpenNewWindow, Page } from "iconoir-react";
import type { LawPeekRef, VaultPeekRef } from "@/types/legal";

interface WebCitationProps {
  kind: "web";
  title: string;
  url: string;
}

interface LawCitationProps {
  kind: "law";
  label: string;
  lawRef: LawPeekRef;
  onOpenLaw: (ref: LawPeekRef) => void;
}

interface VaultCitationProps {
  kind: "vault";
  label: string;
  vaultRef: VaultPeekRef;
  onOpenVault: (ref: VaultPeekRef) => void;
}

type InlineCitationPillProps = WebCitationProps | LawCitationProps | VaultCitationProps;

function extractHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl.slice(0, 24);
  }
}

export function InlineCitationPill(props: InlineCitationPillProps) {
  const [hovered, setHovered] = useState(false);

  if (props.kind === "vault") {
    return (
      <span
        className="relative inline-block align-baseline"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <button
          type="button"
          onClick={() => props.onOpenVault(props.vaultRef)}
          className="mx-0.5 inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 align-baseline text-[11px] leading-[1.2] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
        >
          <Page width={11} height={11} strokeWidth={1.6} className="shrink-0 text-[var(--text-muted)]" />
          <span className="max-w-[200px] truncate">{props.label}</span>
        </button>
        {hovered && (
          <span
            role="tooltip"
            className="anim-pop pointer-events-none absolute bottom-full left-1/2 z-40 mb-1.5 w-[250px] -translate-x-1/2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-left shadow-[var(--shadow-popover)]"
          >
            <span className="block text-[12px] font-medium text-[var(--text-primary)]">{props.label}</span>
            {props.vaultRef.quote && (
              <span className="mt-1 block line-clamp-3 text-[11px] font-normal text-[var(--text-secondary)]">
                «{props.vaultRef.quote}»
              </span>
            )}
            <span className="mt-1 block text-[11px] font-normal text-[var(--text-muted)]">
              Нажмите, чтобы открыть оригинал фрагмента справа
            </span>
          </span>
        )}
      </span>
    );
  }

  if (props.kind === "law") {
    return (
      <span
        className="relative inline-block align-baseline"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <button
          type="button"
          onClick={() => props.onOpenLaw(props.lawRef)}
          className="mx-0.5 inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 align-baseline text-[12px] leading-[1.2] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
        >
          <Book width={11} height={11} strokeWidth={1.6} className="shrink-0 text-[var(--text-muted)]" />
          <span>{props.label}</span>
        </button>
        {hovered && (
          <span
            role="tooltip"
            className="anim-pop pointer-events-none absolute bottom-full left-1/2 z-40 mb-1.5 w-[230px] -translate-x-1/2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-left shadow-[var(--shadow-popover)]"
          >
            <span className="block text-[12px] font-medium text-[var(--text-primary)]">{props.label}</span>
            <span className="mt-0.5 block text-[11px] font-normal text-[var(--text-muted)]">
              Нажмите, чтобы открыть полный текст статьи и практику справа
            </span>
          </span>
        )}
      </span>
    );
  }

  const host = extractHost(props.url);
  function handleOpen() {
    if (props.kind !== "web") return;
    void openUrl(props.url).catch(() => window.open(props.url, "_blank", "noopener,noreferrer"));
  }

  return (
    <span
      className="relative inline-block align-baseline"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        onClick={handleOpen}
        className="mx-0.5 inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 align-baseline text-[11px] leading-[1.2] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
      >
        <Globe width={10} height={10} strokeWidth={1.6} className="shrink-0 text-[var(--text-muted)]" />
        <span className="max-w-[140px] truncate">{host}</span>
      </button>
      {hovered && (
        <span
          role="tooltip"
          className="anim-pop pointer-events-none absolute bottom-full left-1/2 z-40 mb-1.5 w-[260px] -translate-x-1/2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-left shadow-[var(--shadow-popover)]"
        >
          <span className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <span className="truncate">{host}</span>
            <OpenNewWindow width={11} height={11} strokeWidth={1.5} className="shrink-0" />
          </span>
          <span className="mt-1 block line-clamp-2 text-[12px] font-medium text-[var(--text-primary)]">
            {props.title || host}
          </span>
          <span className="mt-1 block truncate text-[11px] font-normal text-[var(--text-muted)]">
            {props.url}
          </span>
        </span>
      )}
    </span>
  );
}
