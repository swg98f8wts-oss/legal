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
    title: "AI Vault",
    body: "Keep case files in separate collections and ask questions across a folder or a selected set of documents. Each answer links to the passages it used.",
  },
  {
    title: "Table Review",
    body: "Define extraction columns and run them across many contracts or decisions. Every cell keeps a supporting quote and location, and items that need attention are flagged.",
  },
  {
    title: "Document editor",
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
    title: "Local storage, your model",
    body: "Workspace data stays in local SQLite. Connect an OpenAI-compatible API or Gemini with your own key, or use the built-in offline rule-based mode.",
  },
];

export default function App() {
  const { preference, theme, cycle } = useTheme();
  const reducedMotion = usePrefersReducedMotion();
  const heroRef = useRef<HTMLElement>(null);
  const showcaseRef = useRef<HTMLElement>(null);

  const { scrollYProgress: heroProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const { scrollYProgress: showcaseProgress } = useScroll({
    target: showcaseRef,
    offset: ["start end", "end start"],
  });

  const heroY = useTransform(heroProgress, [0, 1], [0, reducedMotion ? 0 : 64]);
  const heroRotate = useTransform(heroProgress, [0, 1], [reducedMotion ? 0 : 8, reducedMotion ? 0 : 1]);
  const railLeftY = useTransform(heroProgress, [0, 1], [0, reducedMotion ? 0 : 36]);
  const railRightY = useTransform(heroProgress, [0, 1], [0, reducedMotion ? 0 : 88]);
  const shotOneY = useTransform(showcaseProgress, [0, 1], [reducedMotion ? 0 : 48, reducedMotion ? 0 : -36]);
  const shotTwoY = useTransform(showcaseProgress, [0, 1], [reducedMotion ? 0 : -28, reducedMotion ? 0 : 40]);

  useEffect(() => {
    if (reducedMotion) return;
    const lenis = new Lenis({ autoRaf: true, lerp: 0.08 });
    return () => lenis.destroy();
  }, [reducedMotion]);

  const themeLabel = preference === "system" ? "System" : preference === "light" ? "Light" : "Dark";

  return (
    <div className="page">
      <a className="skip" href="#main">
        Skip to content
      </a>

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
            <button
              className="theme-toggle"
              type="button"
              onClick={cycle}
              aria-label={`Color theme: ${themeLabel}. Activate to change.`}
            >
              {themeLabel}
            </button>
            <a className="btn" href={RELEASES}>
              Download
            </a>
          </div>
        </div>
      </header>

      <main id="main">
        <section className="hero wrap" id="top" ref={heroRef}>
          <h1>A local workspace for statutes, files, and drafts.</h1>
          <p className="lead">
            Legal is an open-source desktop app for Windows. Search bundled legislation, question a
            case file, compare contracts in a table, and draft on an A4 page. Answers cite the passage
            they used.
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
            <motion.div className="shot-frame" style={{ y: heroY, rotateX: heroRotate }}>
              <Shot
                name="assistant"
                priority
                alt="Legal AI assistant answering a question about a services agreement, with inline citations"
              />
            </motion.div>
            <div className="shot-rail">
              <motion.div className="shot-frame" style={{ y: railLeftY }}>
                <Shot name="table-review" alt="Table Review comparing key terms across several contracts" />
              </motion.div>
              <motion.div className="shot-frame" style={{ y: railRightY }}>
                <Shot name="editor" alt="Document editor showing a services agreement on an A4 page" />
              </motion.div>
            </div>
          </div>
        </section>

        <section className="section wrap" id="product" ref={showcaseRef}>
          <h2>The same screens the desktop app shows.</h2>
          <p className="copy">
            These are real captures from Legal, using fictional demo data. The assistant cites its
            sources, Table Review compares a set of contracts, and the editor keeps the draft on an A4
            page.
          </p>

          <div className="showcase">
            <div>
              <h3>Cited answers</h3>
              <p className="copy">
                Ask about a matter and read the clause, page, or article behind each point. Open the
                citation before you rely on the sentence.
              </p>
            </div>
            <motion.div className="shot-frame" style={{ y: shotOneY }}>
              <Shot
                name="assistant"
                alt="Assistant reply with inline citations to the services agreement and later correspondence"
              />
            </motion.div>
          </div>

          <div className="showcase reverse">
            <motion.div className="shot-frame" style={{ y: shotTwoY }}>
              <Shot
                name="table-review"
                alt="Table Review grid comparing parties, price, termination, liability, and risks"
              />
            </motion.div>
            <div>
              <h3>Contracts, side by side</h3>
              <p className="copy">
                Table Review turns a folder of agreements into a working grid: parties, price,
                termination, liability, and the clauses that need a second look.
              </p>
            </div>
          </div>

          <div className="showcase">
            <div>
              <h3>Drafting on the page</h3>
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
          <h2>What the desktop app does today.</h2>
          <p className="copy">
            Research the law, question the file, review documents in bulk, and draft in one place.
            Unfinished work stays on the roadmap.
          </p>
          <div className="feature-list">
            {FEATURES.map((feature) => (
              <article className="feature-row" key={feature.title}>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="section wrap" id="globe">
          <div className="globe-layout">
            <div>
              <h2>Civil-law jurisdictions — where Legal fits</h2>
              <p className="copy">
                Legal’s legislation model follows codified law: codes, sections, chapters, and numbered
                articles. That structure matches civil-law systems. Vaults, drafting, and client files
                remain useful for general legal work in any system.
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
              <p className="hint">
                Drag to rotate. The current release ships with the codified law of one civil-law
                jurisdiction. Additional acts can be imported as structured JSON.
              </p>
            </div>
            <div className="globe-stage">
              <DottedGlobe theme={theme} reducedMotion={reducedMotion} />
            </div>
          </div>
        </section>

        <section className="section wrap" id="open-source">
          <h2>Early development. Contributions welcome.</h2>
          <p className="copy">
            Legal is alpha software, version 0.6.3. Core workflows are usable for evaluation, with
            unfinished edges and a changing interface. Try it with sample or anonymized data before
            relying on it for real matters.
          </p>
          <div className="note">
            <p className="copy">
              Planned work includes published Windows installers, interface localization, installable
              jurisdiction packs, and better local-model support. The repository does not yet publish
              GitHub Releases, so the download button opens the Releases page.
            </p>
          </div>
          <p className="stack-line">Tauri 2, Rust, React 19, TypeScript, SQLite, TipTap, and Vite. MIT license.</p>
        </section>
      </main>

      <footer className="footer">
        <div className="wrap footer-inner">
          <span>Legal · MIT License · Not legal advice</span>
          <a href={GITHUB}>github.com/swg98f8wts-oss/legal</a>
        </div>
      </footer>
    </div>
  );
}
