import { useEffect, useRef } from "react";
import Lenis from "lenis";
import { motion, useScroll, useTransform } from "motion/react";
import { DottedGlobe } from "./components/DottedGlobe";
import { Shot } from "./components/Shot";
import { usePrefersReducedMotion } from "./hooks/usePrefersReducedMotion";
import { useTheme } from "./hooks/useTheme";

const GITHUB = "https://github.com/swg98f8wts-oss/legal";
const RELEASES = "https://github.com/swg98f8wts-oss/legal/releases";

const FEATURES = [
  {
    title: "AI Vault with cited answers",
    body: "Collect case files into matter-specific libraries, then ask questions across a folder or a selected set of documents. Each answer links back to the passages it used.",
  },
  {
    title: "Table Review",
    body: "Define extraction columns and run them across many contracts or decisions. Every cell keeps a supporting quote and location, and items that need attention are flagged.",
  },
  {
    title: "Word-like editor",
    body: "Draft on paginated A4 pages with a familiar toolbar, templates, version history, DOCX import and export, and an in-editor AI panel whose edits can be undone.",
  },
  {
    title: "Legislation and case law",
    body: "Search a bundled offline database of codes and court decisions, then check citations in a document against that local corpus.",
  },
  {
    title: "Assistant with citations",
    body: "Streamed answers can search legislation, read workspace files, and draft documents. Optional web search is available when you want it.",
  },
  {
    title: "Local-first, your model",
    body: "Workspace data stays in local SQLite. Connect an OpenAI-compatible API or Gemini with your own key, or use the built-in offline rule-based mode.",
  },
];

export default function App() {
  const { preference, theme, cycle } = useTheme();
  const reducedMotion = usePrefersReducedMotion();
  const heroRef = useRef<HTMLElement>(null);
  const showcaseRef = useRef<HTMLElement>(null);

  const { scrollY } = useScroll();
  const { scrollYProgress: heroProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const { scrollYProgress: showcaseProgress } = useScroll({
    target: showcaseRef,
    offset: ["start end", "end start"],
  });

  const heroY = useTransform(heroProgress, [0, 1], [0, reducedMotion ? 0 : 90]);
  const heroRotate = useTransform(heroProgress, [0, 1], [reducedMotion ? 0 : 16, reducedMotion ? 0 : 4]);
  const floatAY = useTransform(scrollY, [0, 700], [0, reducedMotion ? 0 : -70]);
  const floatBY = useTransform(scrollY, [0, 700], [0, reducedMotion ? 0 : 50]);
  const shotOneY = useTransform(showcaseProgress, [0, 1], [reducedMotion ? 0 : 70, reducedMotion ? 0 : -70]);
  const shotTwoY = useTransform(showcaseProgress, [0, 1], [reducedMotion ? 0 : -40, reducedMotion ? 0 : 50]);

  useEffect(() => {
    if (reducedMotion) return;
    const lenis = new Lenis({ autoRaf: true, lerp: 0.08 });
    return () => lenis.destroy();
  }, [reducedMotion]);

  return (
    <div className="page">
      <div className="grid-bg" />
      <div className="wash" />

      <header className="nav">
        <div className="wrap nav-inner">
          <a className="brand" href="#top">
            <img src="/logo.png" alt="" width={28} height={28} />
            Legal
          </a>
          <nav className="nav-links" aria-label="Primary">
            <a href="#product">Product</a>
            <a href="#features">Features</a>
            <a href="#globe">Civil law</a>
            <a href={GITHUB}>GitHub</a>
          </nav>
          <div className="nav-actions">
            <button className="theme-toggle" type="button" onClick={cycle} aria-label="Cycle color theme">
              {preference === "system" ? "System" : preference}
            </button>
            <a className="btn" href={RELEASES}>
              Download
            </a>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="hero wrap" ref={heroRef}>
          <div className="eyebrow">Open source · Local-first · Windows</div>
          <h1>Legal work, kept on your desk.</h1>
          <p className="lead">
            An open-source desktop workspace for research, cited answers, contract review, and drafting.
            Your files stay in local storage. You choose the model.
          </p>
          <div className="hero-cta">
            <a className="btn" href={RELEASES}>
              Download for Windows
            </a>
            <a className="btn-ghost" href={GITHUB}>
              View on GitHub
            </a>
          </div>

          <div className="stage">
            <motion.div
              className="shot-frame"
              style={{ y: heroY, rotateX: heroRotate }}
            >
              <Shot
                name="assistant"
                alt="Legal AI assistant answering a question about a services agreement, with inline citations"
              />
            </motion.div>
            <motion.div className="float-card float-a" style={{ y: floatAY }}>
              <Shot name="table-review" alt="Table Review comparing key terms across several contracts" />
            </motion.div>
            <motion.div className="float-card float-b" style={{ y: floatBY }}>
              <Shot name="editor" alt="Document editor showing a services agreement on an A4 page" />
            </motion.div>
          </div>
        </section>

        <section className="section wrap" id="product" ref={showcaseRef}>
          <div className="kicker">Product</div>
          <h2>The workspace, shown as it actually runs.</h2>
          <p className="copy">
            These are real screens from Legal, using fictional demo data. The assistant cites sources,
            Table Review compares a stack of contracts, and the editor keeps drafting on an A4 page.
          </p>

          <div className="showcase-grid">
            <div>
              <h3>Cited answers, not loose summaries</h3>
              <p className="copy">
                Ask about a matter and read the clause, page, or article behind each point. Hover a
                citation to check the source before you rely on it.
              </p>
            </div>
            <motion.div className="shot-frame" style={{ y: shotOneY }}>
              <Shot
                name="assistant"
                alt="Assistant reply with inline citations to the services agreement and later correspondence"
              />
            </motion.div>
          </div>

          <div className="showcase-grid reverse">
            <motion.div className="shot-frame" style={{ y: shotTwoY }}>
              <Shot
                name="table-review"
                alt="Table Review grid comparing parties, price, termination, liability, and risks"
              />
            </motion.div>
            <div>
              <h3>Compare a stack of contracts at once</h3>
              <p className="copy">
                Table Review turns a folder of agreements into a working grid: parties, price,
                termination, liability, and the clauses that deserve a second look.
              </p>
            </div>
          </div>

          <div className="showcase-grid">
            <div>
              <h3>Draft without leaving the file</h3>
              <p className="copy">
                The editor is a word processor for legal work: A4 pagination, formatting, version
                history, DOCX import and export, and an AI panel beside the page.
              </p>
            </div>
            <motion.div className="shot-frame" style={{ y: shotOneY }}>
              <Shot
                name="editor"
                alt="A4 document editor with the AI panel reviewing termination and liability clauses"
              />
            </motion.div>
          </div>
        </section>

        <section className="section wrap" id="features">
          <div className="kicker">Features</div>
          <h2>Built for the way legal work actually moves.</h2>
          <p className="copy">
            Research the law, question the file, review documents in bulk, and draft in one place.
            Claims below follow the current README; unfinished items stay on the roadmap.
          </p>
          <div className="feature-grid">
            {FEATURES.map((feature) => (
              <article className="feature" key={feature.title}>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="section wrap" id="globe">
          <div className="globe-layout">
            <div>
              <div className="kicker">Where it fits</div>
              <h2>Civil-law jurisdictions — where Legal fits</h2>
              <p className="copy">
                Legal’s legislation model follows codified law: codes, sections, chapters, and numbered
                articles. That structure is a natural match for civil-law systems. Vaults, drafting, and
                client files remain useful for general legal work in any system.
              </p>
              <div className="legend">
                <span className="swatch">
                  <span className="dot civil" /> Civil-law jurisdictions — where Legal fits
                </span>
                <span className="swatch">
                  <span className="dot mixed" /> Mixed systems
                </span>
                <span className="swatch">
                  <span className="dot other" /> Other systems
                </span>
              </div>
              <p className="hint">Drag to rotate. The current release ships with the codified law of one civil-law jurisdiction; additional acts can be imported as structured JSON.</p>
            </div>
            <div className="globe-stage">
              <DottedGlobe theme={theme} reducedMotion={reducedMotion} />
            </div>
          </div>
        </section>

        <section className="section wrap" id="open-source">
          <div className="kicker">Open source</div>
          <h2>Early development. Contributions welcome.</h2>
          <p className="copy">
            Legal is alpha software, version 0.6.3. Core workflows are usable for evaluation, with
            unfinished edges and a changing interface. Try it with sample or anonymized data before
            relying on it for real matters.
          </p>
          <div className="note">
            <p className="copy" style={{ margin: 0 }}>
              Planned work includes published Windows installers, interface localization, installable
              jurisdiction packs, and better local-model support. The repository does not yet publish
              GitHub Releases, so the download button opens the Releases page.
            </p>
          </div>
          <div className="stack" aria-label="Tech stack">
            {["Tauri 2", "Rust", "React 19", "TypeScript", "SQLite", "TipTap", "Vite", "MIT"].map(
              (item) => (
                <span className="chip" key={item}>
                  {item}
                </span>
              ),
            )}
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="wrap footer-inner">
          <span>Legal · MIT License · Not legal advice</span>
          <span>
            <a href={GITHUB}>github.com/swg98f8wts-oss/legal</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
