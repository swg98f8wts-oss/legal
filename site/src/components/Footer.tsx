import { Computer, HalfMoon, SunLight } from "iconoir-react";
import { motion } from "motion/react";
import type { ThemePreference } from "../theme";
import { GITHUB, ISSUES, LICENSE, RELEASES } from "../data/links";
import { useI18n } from "../i18n/I18nProvider";
import { LanguageMenu } from "./LanguageMenu";

type FooterProps = {
  preference: ThemePreference;
  onTheme: (next: ThemePreference) => void;
};

export function Footer({ preference, onTheme }: FooterProps) {
  const { t } = useI18n();
  const year = new Date().getFullYear();

  const options: { value: ThemePreference; label: string; icon: typeof SunLight }[] = [
    { value: "system", label: t.footer.system, icon: Computer },
    { value: "light", label: t.footer.light, icon: SunLight },
    { value: "dark", label: t.footer.dark, icon: HalfMoon },
  ];

  return (
    <footer className="footer">
      <div className="wrap footer-top">
        <div className="footer-brand">
          <a className="brand" href="#top">
            <img src="/logo.png" alt="" width={28} height={28} />
            <span>Legal</span>
          </a>
          <p>{t.footer.tagline}</p>
        </div>
        <nav className="footer-col" aria-label={t.footer.product}>
          <h2>{t.footer.product}</h2>
          <a href="#product">{t.tabs.items[0]?.label}</a>
          <a href="#product">{t.tabs.items[1]?.label}</a>
          <a href="#product">{t.tabs.items[2]?.label}</a>
          <a href="#jurisdictions">{t.nav.jurisdictions}</a>
        </nav>
        <nav className="footer-col" aria-label={t.footer.project}>
          <h2>{t.footer.project}</h2>
          <a href={GITHUB}>GitHub</a>
          <a href={RELEASES}>{t.footer.releases}</a>
          <a href={ISSUES}>{t.footer.issues}</a>
          <a href={LICENSE}>{t.footer.license}</a>
        </nav>
        <div className="footer-col footer-prefs">
          <h2>{t.footer.theme}</h2>
          <div className="theme-switch" role="radiogroup" aria-label={t.a11y.theme}>
            {options.map(({ value, label, icon: Icon }) => {
              const checked = preference === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  aria-label={label}
                  title={label}
                  className={checked ? "theme-option active" : "theme-option"}
                  onClick={() => onTheme(value)}
                >
                  {checked && (
                    <motion.span
                      layoutId="theme-thumb"
                      className="theme-thumb"
                      transition={{ type: "spring", stiffness: 500, damping: 38 }}
                    />
                  )}
                  <Icon aria-hidden />
                </button>
              );
            })}
          </div>
          <h2>{t.a11y.language}</h2>
          <LanguageMenu placement="up" showLabel />
        </div>
      </div>
      <div className="wrap footer-bottom">
        <span>
          © {year} {t.footer.rights}
        </span>
        <span>{t.footer.disclaimer}</span>
      </div>
    </footer>
  );
}
