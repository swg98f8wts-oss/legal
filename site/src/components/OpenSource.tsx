import { ArrowRight, Github, Windows } from "iconoir-react";
import { GITHUB, RELEASES, STACK } from "../data/links";
import { useI18n } from "../i18n/I18nProvider";
import { Reveal } from "./Reveal";

export function OpenSource() {
  const { t } = useI18n();

  return (
    <section className="section wrap" id="open-source">
      <div className="open-grid">
        <Reveal className="section-head">
          <span className="eyebrow">{t.open.eyebrow}</span>
          <h2 className="title">{t.open.title}</h2>
        </Reveal>
        <Reveal className="open-copy" delay={0.1}>
          <p className="body">{t.open.body}</p>
          <p className="body">{t.open.roadmap}</p>
          <div className="stack">
            <span className="stack-label">{t.open.stackLabel}</span>
            <ul>
              {STACK.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>

      <Reveal className="cta" y={32}>
        <img className="cta-mark" src="/logo.png" alt="" width={64} height={64} />
        <h2 className="title">{t.open.ctaTitle}</h2>
        <p className="lead">{t.open.ctaBody}</p>
        <div className="hero-cta">
          <a className="btn lg" href={RELEASES}>
            <Windows aria-hidden />
            <span>{t.hero.primary}</span>
          </a>
          <a className="btn-ghost lg outlined" href={GITHUB}>
            <Github aria-hidden />
            <span>{t.hero.secondary}</span>
            <ArrowRight aria-hidden className="arrow" />
          </a>
        </div>
      </Reveal>
    </section>
  );
}
