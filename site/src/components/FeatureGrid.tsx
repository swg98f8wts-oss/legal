import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { Lock, OpenBook, Suitcase } from "iconoir-react";
import { CROPS, type CropKey } from "../data/shots";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { useI18n } from "../i18n/I18nProvider";
import { Reveal } from "./Reveal";
import { ShotCrop } from "./ShotCrop";

const BIG: { crop: CropKey; tone: string; drift: number }[] = [
  { crop: "citations", tone: "blue", drift: 36 },
  { crop: "flags", tone: "yellow", drift: 56 },
  { crop: "editAgent", tone: "pink", drift: 44 },
];

const SMALL = [
  { icon: OpenBook, tone: "orange" },
  { icon: Suitcase, tone: "brown" },
  { icon: Lock, tone: "green" },
];

type BigTileProps = { title: string; body: string; alt: string; crop: CropKey; tone: string; drift: number; delay: number };

function BigTile({ title, body, alt, crop, tone, drift, delay }: BigTileProps) {
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], reduced ? [0, 0] : [drift, -drift]);

  return (
    <Reveal as="article" className="grid-cell" delay={delay}>
      <div className="tile grid-tile" data-tone={tone} ref={ref}>
        <div className="grid-text">
          <h3 className="subtitle">{title}</h3>
          <p className="body">{body}</p>
        </div>
        <motion.div className={`grid-shot grid-shot-${crop}`} style={{ y }}>
          <ShotCrop crop={CROPS[crop]} alt={alt} />
        </motion.div>
      </div>
    </Reveal>
  );
}

export function FeatureGrid() {
  const { t } = useI18n();

  return (
    <section className="section wrap" id="features">
      <Reveal className="section-head">
        <span className="eyebrow">{t.grid.eyebrow}</span>
        <h2 className="title">{t.grid.title}</h2>
      </Reveal>

      <div className="grid-big">
        {t.grid.big.map((card, index) => {
          const cfg = BIG[index] ?? BIG[0];
          return <BigTile key={card.title} {...card} {...cfg} delay={index * 0.08} />;
        })}
      </div>

      <div className="grid-small">
        {t.grid.small.map((card, index) => {
          const { icon: Icon, tone } = SMALL[index] ?? SMALL[0];
          return (
            <Reveal as="article" className="small-tile" delay={index * 0.08} key={card.title}>
              <span className="chip" data-tone={tone}>
                <Icon aria-hidden />
              </span>
              <h3>{card.title}</h3>
              <p>{card.body}</p>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}
