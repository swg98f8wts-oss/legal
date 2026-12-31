/** English copy. This object defines the shape every other locale must satisfy. */
export const en = {
  meta: {
    title: "Legal — the open-source legal AI workspace for Windows",
    description:
      "Legal is an open-source, local-first legal AI workspace for Windows. Research legislation, question case files, review contracts in a table, and draft on an A4 page with cited answers.",
  },
  a11y: {
    skip: "Skip to content",
    primaryNav: "Primary",
    language: "Language",
    theme: "Color theme",
    pause: "Pause autoplay",
    play: "Resume autoplay",
  },
  nav: {
    product: "Product",
    features: "Features",
    jurisdictions: "Jurisdictions",
    openSource: "Open source",
    download: "Download",
  },
  hero: {
    title: "The legal AI workspace that shows its sources.",
    lead: "Research legislation, question a case file, compare contracts in a table, and draft on an A4 page. Every answer links to the passage behind it, and your data stays on your computer.",
    primary: "Download for Windows",
    secondary: "View on GitHub",
    note: "Free and open source · MIT license · Alpha 0.6.3",
    altMain: "Legal agent answering a question about a services agreement, with inline citations",
    altPill: "Citation pill pointing to page 5, clause 3.2 of the services agreement",
    altCells: "Table Review cells with termination terms and their source pages",
  },
  facts: [
    { title: "Open source", body: "MIT license. Read, audit, and build the code yourself." },
    { title: "Local-first", body: "Workspace data lives in SQLite on your machine." },
    { title: "Law offline", body: "Twelve codes and court practice, bundled and searchable." },
    { title: "Your model", body: "OpenAI-compatible or Gemini with your key, or offline mode." },
  ],
  tabs: {
    eyebrow: "One workspace",
    title: "Research, review, and draft without switching tools.",
    items: [
      {
        label: "Agent",
        title: "Ask a question, get a cited answer",
        body: "The agent searches legislation, reads files in your workspace, and drafts documents. Every point carries a citation you can open.",
        alt: "Agent reply with citation pills next to each point",
      },
      {
        label: "Table Review",
        title: "A folder of contracts becomes a grid",
        body: "Define columns such as parties, price, termination, and liability, then run them across many documents. Each cell keeps its page and clause.",
        alt: "Table Review grid comparing key terms across six contracts",
      },
      {
        label: "Editor",
        title: "Draft on a real A4 page",
        body: "Pagination, a familiar toolbar, templates, version history, DOCX import and export, and an agent beside the page whose edits can be undone.",
        alt: "A4 document editor with the agent panel reviewing clauses",
      },
    ],
  },
  zoom: {
    eyebrow: "Citations",
    title: "From answer to source in one click.",
    lead: "Built for work where every sentence has to hold up.",
    alt: "Agent conversation about early termination of a services agreement",
    steps: [
      { title: "Answers with citations", body: "Each claim points to a document, page, and clause, so you can read it before you rely on it." },
      { title: "Checklists you can act on", body: "Before you send a notice, the agent lists what to verify, with a source for every point." },
      { title: "Your files as context", body: "Drop documents into the chat or pick sources from a vault. Turn on deep research or web search when you need them." },
    ],
  },
  grid: {
    eyebrow: "In detail",
    title: "Everything a matter needs, in one desktop app.",
    big: [
      { title: "Sources you can check", body: "Citation pills name the document, page, and clause behind each sentence.", alt: "Summary paragraph with two citation pills" },
      { title: "Flags where it matters", body: "Table Review marks the clauses that need a second look: asymmetric termination, unlimited liability, undocumented changes.", alt: "Risks for review column in Table Review" },
      { title: "An agent that edits the draft", body: "Ask for changes in plain language. The agent proposes wording and inserts it into the document; one click rolls it back.", alt: "Agent panel suggesting new wording for clause 5.1" },
    ],
    small: [
      { title: "Legislation offline", body: "Search bundled codes and court practice without a connection, and check a draft's citations against the local corpus." },
      { title: "AI Vault", body: "Keep case files in separate collections and ask across a folder or a selected set of documents." },
      { title: "Private by default", body: "No account, no cloud workspace. Requests go only to the model provider you configure." },
    ],
  },
  globe: {
    eyebrow: "Jurisdictions",
    title: "Made for codified law.",
    body: "Legal’s legislation model follows codes, chapters, and numbered articles, the structure of civil-law systems. Vaults, drafting, and client files stay useful in any system.",
    civil: "Civil law",
    mixed: "Mixed systems",
    other: "Other systems",
    hint: "Drag to rotate. The current release ships with the codified law of one civil-law jurisdiction; more acts can be imported as structured JSON.",
  },
  open: {
    eyebrow: "Open source",
    title: "Early, open, and moving fast.",
    body: "Legal is alpha software. Core workflows are usable for evaluation, with unfinished edges and a changing interface. Try it with sample or anonymized data before relying on it for real matters.",
    roadmap: "Next up: published Windows installers, installable jurisdiction packs, and better local-model support.",
    stackLabel: "Built with",
    ctaTitle: "Try Legal today.",
    ctaBody: "Download the desktop app from GitHub Releases or build it from source.",
  },
  footer: {
    tagline: "The open-source legal AI workspace.",
    product: "Product",
    project: "Project",
    issues: "Issues",
    license: "License",
    releases: "Releases",
    theme: "Theme",
    system: "System",
    light: "Light",
    dark: "Dark",
    disclaimer: "Legal is software, not a law firm, and does not provide legal advice.",
    rights: "Legal contributors · MIT License",
  },
};

export type Dict = typeof en;
