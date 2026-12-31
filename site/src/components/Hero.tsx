import { useRef } from "react";
import { motion, useScroll, useSpring, useTransform } from "motion/react";
import { ArrowRight, Github, Windows } from "iconoir-react";
import { CROPS } from "../data/shots";
import { GITHUB, RELEASES } from "../data/links";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { useI18n } from "../i18n/I18nProvider";
import { EASE_OUT } from "./Reveal";
import { ShotCrop, ShotImage } from "./ShotCrop";

function rise(delay: number, reduced: boolean) {
  if (reduced) return {};
  return {
    initial: { opacity: 0, y: 18, filter: "blur(8px)" },
    animate: { opacity: 1, y: 0, filter: "blur(0px)" },
    transition: { duration: 1, delay, ease: EASE_OUT },
  };
}

export function Hero() {
  const { t, locale } = useI18n();
  const reduced = usePrefersReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({ target: stageRef, offset: ["start end", "end start"] });
  const p = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.4 });
  const m = reduced ? 0 : 1;

  const tileScale = useTransform(p, [0, 0.5], [1 - 0.05 * m, 1]);
  const shotY = useTransform(p, [0, 1], [60 * m, -60 * m]);
  const shotTilt = useTransform(p, [0, 0.45], [14 * m, 0]);
  const pillY = useTransform(p, [0, 1], [140 * m, -160 * m]);
  const cellsY = useTransform(p, [0, 1], [220 * m, -240 * m]);

  const words = t.hero.title.split(" ");

  return (
    <section className="hero" id="top">
      <div className="wrap hero-copy">
        <h1 className="display" key={locale} aria-label={t.hero.title}>
          {words.map((word, index) => (
            <motion.span
              aria-hidden
              className="word"
              key={`${word}-${index}`}
              {...rise(0.05 + index * 0.045, reduced)}
            >
              {word}
            </motion.span>
          ))}
        </h1>
        <motion.p className="lead hero-lead" {...rise(0.35, reduced)}>
          {t.hero.lead}
        </motion.p>
        <motion.div className="hero-cta" {...rise(0.45, reduced)}>
          <a className="btn lg" href={RELEASES}>
            <Windows aria-hidden />
            <span>{t.hero.primary}</span>
          </a>
          <a className="btn-ghost lg" href={GITHUB}>
            <Github aria-hidden />
            <span>{t.hero.secondary}</span>
            <ArrowRight aria-hidden className="arrow" />
          </a>
        </motion.div>
        <motion.p className="hero-note" {...rise(0.55, reduced)}>
          {t.hero.note}
        </motion.p>
      </div>

      <motion.div className="wrap hero-stage" ref={stageRef} {...rise(0.6, reduced)}>
        <motion.div className="tile hero-tile" data-tone="blue" style={{ scale: tileScale }}>
          <motion.div className="shot hero-shot" style={{ y: shotY, rotateX: shotTilt }}>
            <ShotImage name="assistant" alt={t.hero.altMain} priority />
          </motion.div>
        </motion.div>
        <motion.div className="float float-pill" style={{ y: pillY }}>
          <ShotCrop crop={CROPS.citations} alt={t.hero.altPill} priority />
        </motion.div>
        <motion.div className="float float-cells" style={{ y: cellsY }}>
          <ShotCrop crop={CROPS.cells} alt={t.hero.altCells} />
        </motion.div>
      </motion.div>
    </section>
  );
}
