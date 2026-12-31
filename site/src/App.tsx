import { useEffect } from "react";
import Lenis from "lenis";
import { FeatureGrid } from "./components/FeatureGrid";
import { FeatureTabs } from "./components/FeatureTabs";
import { Facts } from "./components/Facts";
import { Footer } from "./components/Footer";
import { GlobeSection } from "./components/GlobeSection";
import { Hero } from "./components/Hero";
import { Nav } from "./components/Nav";
import { OpenSource } from "./components/OpenSource";
import { ZoomStory } from "./components/ZoomStory";
import { usePrefersReducedMotion } from "./hooks/usePrefersReducedMotion";
import { useTheme } from "./hooks/useTheme";
import { useI18n } from "./i18n/I18nProvider";

export default function App() {
  const { t } = useI18n();
  const { preference, theme, setPreference } = useTheme();
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;
    const lenis = new Lenis({ autoRaf: true, lerp: 0.09, anchors: { offset: -64 } });
    return () => lenis.destroy();
  }, [reducedMotion]);

  return (
    <div className="page">
      <a className="skip" href="#main">
        {t.a11y.skip}
      </a>
      <Nav />
      <main id="main">
        <Hero />
        <Facts />
        <FeatureTabs />
        <ZoomStory />
        <FeatureGrid />
        <GlobeSection theme={theme} />
        <OpenSource />
      </main>
      <Footer preference={preference} onTheme={setPreference} />
    </div>
  );
}
