import { useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { ChatBubbleEmpty, PageEdit, Pause, Play, Table2Columns } from "iconoir-react";
import { CROPS, type CropKey } from "../data/shots";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { useI18n } from "../i18n/I18nProvider";
import { EASE_OUT, Reveal } from "./Reveal";
import { ShotCrop } from "./ShotCrop";

const TABS: { icon: typeof ChatBubbleEmpty; tone: string; crop: CropKey }[] = [
  { icon: ChatBubbleEmpty, tone: "blue", crop: "agent" },
  { icon: Table2Columns, tone: "yellow", crop: "table" },
  { icon: PageEdit, tone: "red", crop: "editor" },
];

const DURATION_S = 7;

export function FeatureTabs() {
  const { t } = useI18n();
  const reduced = usePrefersReducedMotion();
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [stopped, setStopped] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const inView = useInView(rootRef, { amount: 0.35 });

  const autoplay = !reduced && !stopped;
  const running = autoplay && inView && !hovered;
  const items = t.tabs.items;
  const tab = TABS[active] ?? TABS[0];
  const item = items[active] ?? items[0];

  const select = (index: number) => {
    const next = (index + items.length) % items.length;
    setActive(next);
    tabRefs.current[next]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") select(active + 1);
    else if (event.key === "ArrowLeft") select(active - 1);
    else return;
    event.preventDefault();
  };

  return (
    <section className="section tabs-section" id="product" ref={rootRef}>
      <div className="wrap">
        <Reveal className="section-head center">
          <span className="eyebrow">{t.tabs.eyebrow}</span>
          <h2 className="title">{t.tabs.title}</h2>
        </Reveal>

        <Reveal delay={0.1} className="tabs-bar">
          <div role="tablist" aria-label={t.tabs.eyebrow} className="tabs" onKeyDown={onKeyDown}>
            {items.map((entry, index) => {
              const Icon = TABS[index]?.icon ?? ChatBubbleEmpty;
              const selected = index === active;
              return (
                <button
                  key={entry.label}
                  ref={(node) => { tabRefs.current[index] = node; }}
                  role="tab"
                  id={`tab-${index}`}
                  aria-selected={selected}
                  aria-controls="tab-panel"
                  tabIndex={selected ? 0 : -1}
                  className={selected ? "tab active" : "tab"}
                  data-tone={TABS[index]?.tone}
                  onClick={() => setActive(index)}
                >
                  <Icon aria-hidden />
                  <span>{entry.label}</span>
                  {selected && autoplay && (
                    <span
                      className="tab-progress"
                      style={{ animationDuration: `${DURATION_S}s`, animationPlayState: running ? "running" : "paused" }}
                      onAnimationEnd={() => setActive((active + 1) % items.length)}
                    />
                  )}
                </button>
              );
            })}
          </div>
          {!reduced && (
            <button
              type="button"
              className="btn-ghost tabs-toggle"
              aria-label={stopped ? t.a11y.play : t.a11y.pause}
              onClick={() => setStopped((value) => !value)}
            >
              {stopped ? <Play aria-hidden /> : <Pause aria-hidden />}
            </button>
          )}
        </Reveal>

        <div
          id="tab-panel"
          role="tabpanel"
          aria-labelledby={`tab-${active}`}
          className="tile tabs-panel"
          data-tone={tab.tone}
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active}
              className="tabs-slide"
              initial={reduced ? false : { opacity: 0, y: 24, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? undefined : { opacity: 0, y: -12, scale: 0.985 }}
              transition={{ duration: 0.55, ease: EASE_OUT }}
            >
              <div className="tabs-text">
                <h3 className="subtitle">{item.title}</h3>
                <p className="body">{item.body}</p>
              </div>
              <ShotCrop crop={CROPS[tab.crop]} alt={item.alt} className={`tabs-shot shot-${tab.crop}`} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
