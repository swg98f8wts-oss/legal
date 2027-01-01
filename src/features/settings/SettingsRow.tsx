import type { ReactNode } from "react";

interface SettingsGroupProps {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}

export function SettingsGroup({ title, description, action, children }: SettingsGroupProps) {
  return (
    <section className="flex flex-col">
      <div className="mb-2 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-medium text-[var(--text-primary)]">{title}</h2>
          {description && (
            <p className="mt-0.5 text-[12px] font-normal text-[var(--text-muted)]">{description}</p>
          )}
        </div>
        {action}
      </div>
      <div className="divide-y divide-[var(--border-hairline)]/65 border-t border-[var(--border-hairline)]/65">
        {children}
      </div>
    </section>
  );
}

interface SettingsRowProps {
  label: string;
  description?: string;
  children: ReactNode;
  stacked?: boolean;
}

export function SettingsRow({ label, description, children, stacked = false }: SettingsRowProps) {
  return (
    <div
      className={[
        "flex gap-4 py-3.5",
        stacked
          ? "flex-col"
          : "flex-col sm:flex-row sm:items-center sm:justify-between",
      ].join(" ")}
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-normal text-[var(--text-primary)]">{label}</div>
        {description && (
          <div className="mt-0.5 text-[12px] font-normal text-[var(--text-muted)]">{description}</div>
        )}
      </div>
      <div className={stacked ? "w-full" : "shrink-0"}>{children}</div>
    </div>
  );
}

interface SettingsSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}

export function SettingsSwitch({ checked, onChange, ariaLabel }: SettingsSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={[
        "relative inline-flex h-[22px] w-[40px] shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-[var(--duration-fast)]",
        checked
          ? "border-transparent bg-[var(--accent-toggle)]"
          : "border-[var(--border-hairline)] bg-[var(--bg-surface)]",
      ].join(" ")}
    >
      <span
        className={[
          "inline-block h-4 w-4 rounded-full transition-transform duration-[var(--duration-fast)]",
          checked
            ? "translate-x-[20px] bg-[var(--btn-primary-fg)]"
            : "translate-x-[2px] bg-[var(--text-muted)]",
        ].join(" ")}
      />
    </button>
  );
}
