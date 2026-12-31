import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import type { ResolvedTheme } from "../theme";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { useI18n } from "../i18n/I18nProvider";
import { DottedGlobe } from "./DottedGlobe";
import { Reveal } from "./Reveal";

export function GlobeSection({ theme }: { theme: ResolvedTheme }) {
  const { t } = useI18n();
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], reduced ? [0, 0] : [60, -60]);
  const scale = useTransform(scrollYProgress, [0, 0.5], reduced ? [1, 1] : [0.9, 1]);

  return (
    <section className="section wrap" id="jurisdictions">
      <div className="tile globe-tile" data-tone="gray">
        <Reveal className="globe-copy">
          <span className="eyebrow">{t.globe.eyebrow}</span>
          <h2 className="title">{t.globe.title}</h2>
          <p className="body">{t.globe.body}</p>
          <ul className="legend">
            <li>
              <span className="dot civil" /> {t.globe.civil}
            </li>
            <li>
              <span className="dot mixed" /> {t.globe.mixed}
            </li>
            <li>
              <span className="dot other" /> {t.globe.other}
            </li>
          </ul>
          <p className="hint">{t.globe.hint}</p>
        </Reveal>
        <motion.div className="globe-stage" ref={ref} style={{ y, scale }}>
          <DottedGlobe theme={theme} reducedMotion={reduced} />
        </motion.div>
      </div>
    </section>
  );
}
