import { useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";
import { CROPS, FULL, SHOT_H, SHOT_W, type Rect } from "../data/shots";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { useI18n } from "../i18n/I18nProvider";
import { Reveal } from "./Reveal";
import { ShotCrop, ShotImage } from "./ShotCrop";

const MAX_SCALE = 1.8;
const FOCUS: Rect[] = [CROPS.citations, CROPS.checklist, CROPS.composer];

/** Scale and translate (in % of the frame) that center a source rect in the frame. */
function focusOn(rect: Rect) {
  const s = Math.min(SHOT_W / rect.w, SHOT_H / rect.h, MAX_SCALE);
  const cx = ((rect.x + rect.w / 2) / SHOT_W) * 100;
  const cy = ((rect.y + rect.h / 2) / SHOT_H) * 100;
  const clamp = (v: number) => Math.min(0, Math.max((1 - s) * 100, v));
  return { s, x: clamp(50 - s * cx), y: clamp(50 - s * cy) };
}

const FRAMES = [FULL, ...FOCUS, ...FOCUS.slice(-1)].map(focusOn);
// full → step 1 → step 2 → step 3 (held)
const STOPS = [0.08, 0.3, 0.58, 0.86, 1];

export function ZoomStory() {
  const { t } = useI18n();
  const reduced = usePrefersReducedMotion();
  const trackRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(-1);

  const { scrollYProgress } = useScroll({ target: trackRef, offset: ["start start", "end end"] });
  const p = useSpring(scrollYProgress, { stiffness: 90, damping: 26, mass: 0.5 });

  const scale = useTransform(p, STOPS, FRAMES.map((f) => f.s));
  const x = useTransform(useTransform(p, STOPS, FRAMES.map((f) => f.x)), (v) => `${v}%`);
  const y = useTransform(useTransform(p, STOPS, FRAMES.map((f) => f.y)), (v) => `${v}%`);

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    setStep(v < 0.18 ? -1 : v < 0.45 ? 0 : v < 0.72 ? 1 : 2);
  });

  const head = (
    <div className="section-head">
      <span className="eyebrow">{t.zoom.eyebrow}</span>
      <h2 className="title">{t.zoom.title}</h2>
      <p className="lead">{t.zoom.lead}</p>
    </div>
  );

  if (reduced) {
    return (
      <section className="section wrap zoom-static" id="citations">
        {head}
        {t.zoom.steps.map((entry, index) => (
          <div className="zoom-static-row" key={entry.title}>
            <div>
              <h3 className="subtitle">{entry.title}</h3>
              <p className="body">{entry.body}</p>
            </div>
            <ShotCrop crop={{ ...FOCUS[index], shot: "assistant" }} alt={t.zoom.alt} />
          </div>
        ))}
      </section>
    );
  }

  return (
    <section className="section zoom" id="citations">
      <div className="zoom-track" ref={trackRef}>
        <div className="zoom-sticky wrap">
          <div className="zoom-copy">
            {head}
            <ol className="zoom-steps">
              {t.zoom.steps.map((entry, index) => (
                <li key={entry.title} className={index === step ? "active" : index < step ? "done" : ""}>
                  <span className="zoom-index">{index + 1}</span>
                  <div>
                    <h3>{entry.title}</h3>
                    <p>{entry.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <Reveal className="zoom-tile-wrap" y={40}>
            <div className="tile zoom-stage" data-tone="purple">
              <div className="shot zoom-frame">
                <motion.div className="zoom-canvas" style={{ scale, x, y }}>
                  <ShotImage name="assistant" alt={t.zoom.alt} />
                </motion.div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
