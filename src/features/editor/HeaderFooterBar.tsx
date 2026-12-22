import { useEffect } from "react";
import { Xmark } from "iconoir-react";

export interface HeaderFooterConfig {
  headerText: string;
  footerText: string;
  align: "left" | "center" | "right";
  pageNumbers: "none" | "top" | "bottom";
  numberFormat: "num" | "page_n" | "page_n_of_m";
  differentFirstPage: boolean;
}

export const DEFAULT_HEADER_FOOTER: HeaderFooterConfig = {
  headerText: "",
  footerText: "",
  align: "center",
  pageNumbers: "none",
  numberFormat: "page_n",
  differentFirstPage: false,
};

export function formatPageNumber(page: number, total: number, fmt: HeaderFooterConfig["numberFormat"]): string {
  if (fmt === "num") return String(page);
  if (fmt === "page_n_of_m") return `Стр. ${page} из ${total}`;
  return `Стр. ${page}`;
}

interface HeaderFooterBarProps {
  config: HeaderFooterConfig;
  focusZone: "header" | "footer";
  onChange: (next: HeaderFooterConfig) => void;
  onClose: () => void;
}

export function HeaderFooterBar({ config, focusZone, onChange, onClose }: HeaderFooterBarProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="region"
      aria-label="Настройка колонтитулов"
      className="anim-pop no-print flex flex-wrap items-center gap-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2 text-[12px]"
    >
      <span className="font-medium text-[var(--text-primary)]">Колонтитулы:</span>

      <input
        autoFocus={focusZone === "header"}
        value={config.headerText}
        onChange={(e) => onChange({ ...config, headerText: e.target.value })}
        placeholder="Верхний колонтитул..."
        aria-label="Текст верхнего колонтитула"
        className="h-7 w-[170px] rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
      />
      <input
        autoFocus={focusZone === "footer"}
        value={config.footerText}
        onChange={(e) => onChange({ ...config, footerText: e.target.value })}
        placeholder="Нижний колонтитул..."
        aria-label="Текст нижнего колонтитула"
        className="h-7 w-[170px] rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
      />

      <select
        aria-label="Нумерация страниц"
        value={config.pageNumbers}
        onChange={(e) => onChange({ ...config, pageNumbers: e.target.value as HeaderFooterConfig["pageNumbers"] })}
        className="h-7 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)]"
      >
        <option value="none">Без нумерации</option>
        <option value="bottom">Номера внизу</option>
        <option value="top">Номера вверху</option>
      </select>

      {config.pageNumbers !== "none" && (
        <select
          aria-label="Формат номера страницы"
          value={config.numberFormat}
          onChange={(e) => onChange({ ...config, numberFormat: e.target.value as HeaderFooterConfig["numberFormat"] })}
          className="h-7 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)]"
        >
          <option value="num">1</option>
          <option value="page_n">Стр. 1</option>
          <option value="page_n_of_m">Стр. 1 из N</option>
        </select>
      )}

      <select
        aria-label="Выравнивание колонтитулов"
        value={config.align}
        onChange={(e) => onChange({ ...config, align: e.target.value as HeaderFooterConfig["align"] })}
        className="h-7 cursor-pointer rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)]"
      >
        <option value="left">Слева</option>
        <option value="center">По центру</option>
        <option value="right">Справа</option>
      </select>

      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
        <input
          type="checkbox"
          checked={config.differentFirstPage}
          onChange={(e) => onChange({ ...config, differentFirstPage: e.target.checked })}
          className="h-3.5 w-3.5 cursor-pointer accent-[var(--text-primary)]"
        />
        <span>Особый для 1-й стр.</span>
      </label>

      <button
        type="button"
        onClick={onClose}
        className="ml-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-[4px] bg-[var(--btn-primary-bg)] px-2.5 text-[12px] font-medium text-[var(--btn-primary-fg)] hover:opacity-90"
      >
        <Xmark width={13} height={13} strokeWidth={1.5} />
        <span>Закрыть колонтитулы</span>
      </button>
    </div>
  );
}
