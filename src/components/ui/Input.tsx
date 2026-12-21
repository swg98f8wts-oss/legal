import { forwardRef, type InputHTMLAttributes } from "react";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { hasError = false, className = "", ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      className={[
        "h-8 w-full rounded-[4px] bg-[var(--bg-surface)] px-2.5 text-[14px] font-normal",
        "text-[var(--text-primary)] placeholder:text-[var(--text-muted)]",
        "border transition-colors duration-[var(--duration-fast)] ease-[var(--ease-harvey)]",
        hasError
          ? "border-[var(--status-danger)] focus-visible:outline-1 focus-visible:outline-[var(--status-danger)]"
          : "border-[var(--border-hairline)] focus-visible:border-[var(--text-primary)] focus-visible:outline-none",
        "disabled:cursor-not-allowed disabled:opacity-45",
        className,
      ].join(" ")}
      {...props}
    />
  );
});
