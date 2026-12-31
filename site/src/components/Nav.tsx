import { useEffect, useState } from "react";
import { Download } from "iconoir-react";
import { GITHUB, RELEASES } from "../data/links";
import { useI18n } from "../i18n/I18nProvider";
import { LanguageMenu } from "./LanguageMenu";

export function Nav() {
  const { t } = useI18n();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={scrolled ? "nav scrolled" : "nav"}>
      <div className="wrap nav-inner">
        <a className="brand" href="#top">
          <img src="/logo.png" alt="" width={28} height={28} />
          <span>Legal</span>
        </a>
        <nav className="nav-links" aria-label={t.a11y.primaryNav}>
          <a href="#product">{t.nav.product}</a>
          <a href="#features">{t.nav.features}</a>
          <a href="#jurisdictions">{t.nav.jurisdictions}</a>
          <a href="#open-source">{t.nav.openSource}</a>
          <a href={GITHUB}>GitHub</a>
        </nav>
        <div className="nav-actions">
          <LanguageMenu />
          <a className="btn" href={RELEASES}>
            <Download aria-hidden className="dl" />
            <span>{t.nav.download}</span>
          </a>
        </div>
      </div>
    </header>
  );
}
