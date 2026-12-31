import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Language, NavArrowDown } from "iconoir-react";
import { LOCALES, useI18n } from "../i18n/I18nProvider";
import { EASE_OUT } from "./Reveal";

type LanguageMenuProps = { placement?: "down" | "up"; showLabel?: boolean };

/** Language picker used in the header (opens down) and footer (opens up). */
export function LanguageMenu({ placement = "down", showLabel = false }: LanguageMenuProps) {
  const { locale, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = LOCALES.find((item) => item.code === locale) ?? LOCALES[0];

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const offset = placement === "down" ? -6 : 6;

  return (
    <div className="lang" ref={rootRef}>
      <button
        type="button"
        className="btn-ghost lang-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t.a11y.language}: ${current.label}`}
        onClick={() => setOpen((value) => !value)}
      >
        <Language aria-hidden />
        <span>{showLabel ? current.label : current.short}</span>
        <NavArrowDown aria-hidden className={open ? "caret open" : "caret"} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="menu"
            className={`lang-menu ${placement}`}
            initial={{ opacity: 0, y: offset, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: offset, scale: 0.97 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
          >
            {LOCALES.map((item) => (
              <li key={item.code} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={item.code === locale}
                  lang={item.code}
                  onClick={() => {
                    setLocale(item.code);
                    setOpen(false);
                  }}
                >
                  <span>{item.label}</span>
                  {item.code === locale && <Check aria-hidden />}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
