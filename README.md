<!-- Logo: save your logo as docs/assets/logo.png, or use the existing src-tauri/icons/128x128.png. -->
<div align="center">
<!--
<img src="docs/assets/logo.png" alt="Legal logo" width="96">
-->

<h1>Legal</h1>

<p><strong>An open-source, local-first legal AI workspace for your desktop.</strong></p>

<p>Research the law, question your case files, review documents in bulk, and draft in one calm, focused workspace.<br>Built with Rust and Tauri for Windows.</p>

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-2f5d50.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/platform-Windows-0078D4.svg?logo=windows11&amp;logoColor=white" alt="Platform: Windows">
  <img src="https://img.shields.io/badge/Tauri-2-24C8DB.svg?logo=tauri&amp;logoColor=white" alt="Tauri 2">
  <img src="https://img.shields.io/badge/Rust-backend-000000.svg?logo=rust&amp;logoColor=white" alt="Rust backend">
  <img src="https://img.shields.io/badge/React-19-20232A.svg?logo=react&amp;logoColor=61DAFB" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6.svg?logo=typescript&amp;logoColor=white" alt="TypeScript 5">
  <img src="https://img.shields.io/badge/version-0.6.3-6b6b6b.svg" alt="Version 0.6.3">
  <img src="https://img.shields.io/badge/status-alpha-orange.svg" alt="Status: alpha">
  <a href="#contributing"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" alt="PRs welcome"></a>
</p>

<p><strong>English</strong> | <a href="./README.ru.md">Русский</a> | <a href="./README.de.md">Deutsch</a></p>

<p>
  <a href="#why-legal-exists">Why Legal</a> ·
  <a href="#key-features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#contributing">Contributing</a>
</p>
</div>

> [!NOTE]
> **Early development (alpha), version 0.6.3.** Legal is under active development. The core workflows are already usable for evaluation, but you should expect unfinished edges, changing interfaces, and bugs. Please try it with sample or anonymized data before relying on it for real matters. Early feedback from lawyers and developers will directly shape the project.

## Screenshots

<!--
  Save screenshots to docs/screenshots/ using fictional or anonymized data,
  then remove this comment wrapper.


<img src="docs/screenshots/assistant.png" alt="AI assistant answering a legal question with inline citations" width="100%">

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/vault.png" alt="Vault: asking questions across a document collection"></td>
    <td width="50%"><img src="docs/screenshots/table-review.png" alt="Table Review: extracting terms from several contracts"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/editor.png" alt="Document editor with the AI panel open"></td>
    <td width="50%"><img src="docs/screenshots/legislation.png" alt="Legislation database showing an article and related case law"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/clients.png" alt="Client record with linked documents and files"></td>
    <td width="50%"><img src="docs/screenshots/dark-mode.png" alt="Legal in dark mode"></td>
  </tr>
</table>
-->

*Screenshots will be added soon. In the meantime, you can [build and run the app](#getting-started) to explore the interface.*

| Planned image | What it will show |
| --- | --- |
| <code>docs/screenshots/assistant.png</code> | The AI assistant answering a research question, with inline source citations and a preview of the cited provision. |
| <code>docs/screenshots/vault.png</code> | A Vault collection of case files, with a question and a cited answer beside the source document. |
| <code>docs/screenshots/table-review.png</code> | Table Review comparing several contracts: parties, prices, termination, and flagged items. |
| <code>docs/screenshots/editor.png</code> | The document editor on an A4 page, with the AI editing panel open. |
| <code>docs/screenshots/legislation.png</code> | Searching legislation and reading an article next to related court decisions. |
| <code>docs/screenshots/clients.png</code> | A client profile with linked documents and attached files. |
| <code>docs/screenshots/dark-mode.png</code> | The same workspace in the dark theme. |

## Why Legal exists

Most legal work moves constantly between four things: the law, the client's documents, the draft being written, and the facts of the matter. AI tools such as Harvey have shown how much of that work can be made easier, but leading commercial platforms are generally closed products sold to organizations, and they route work through the vendor's own cloud.

Independent lawyers, small firms, in-house teams, students, and clinics deserve an alternative they can inspect, adapt, and run themselves. Legal brings these workflows together in a desktop application:

- **Your workspace stays on your computer.** Documents, client records, conversations, and the legal database are stored locally in SQLite and the application's data directory. There is no required account.
- **You choose the AI provider.** Connect any OpenAI-compatible API or Google Gemini with your own key, or explore the app in its built-in offline mode.
- **Answers point back to sources.** Inline citations let you check the article or document passage behind a statement.
- **The workflow is open to inspection.** Legal professionals can see how their data is handled, and developers can adapt the app to new practice areas.

The legislation model follows the structure of codified law — codes, sections, chapters, and numbered articles — which makes it a natural fit for civil-law (Romano-Germanic) systems. Vaults, document drafting, and client management are useful for general legal work in any system.

> [!IMPORTANT]
> The current release ships with the codified legislation and case law of **one civil-law jurisdiction**, and the interface, built-in prompts, spell checker, and citation parser currently support **a single language**. Additional legislation can already be imported as structured JSON. Full support for switching between jurisdictions and languages is a **planned goal**, not a finished feature.

## Key features

All features below are present in the current code unless marked **Planned**.

### AI Vault

Organize case materials, contracts, and reference documents into separate collections that also serve as personal or matter-specific knowledge bases.

- Import PDF, DOCX, TXT, Markdown, and images (PNG, JPG, WEBP), or add documents written in Legal; arrange them in folders with automatic document categories.
- Ask questions across an entire collection or a selected set of files. Each answer links to the passages it used, which you can open in a side panel.
- Build a **chronological timeline** from the dates and events found in the files.
- Generate an editable **draft document** grounded in the selected files.
- Extract text from scanned pages and images through a vision-capable AI model (requires an API key).

### Table Review and document review

- **Table Review:** define the columns you need, each with its own extraction question, and apply them across many documents. Presets cover contracts, court decisions, and evidence.
- Each cell records a supporting quote and location; items that need attention are flagged for review. Export the table to CSV or send it to the editor.
- **Contract review:** the offline mode includes a rule-based check for contract risks. For long documents, AI table extraction currently considers only the first portions of each file (see the [roadmap](#roadmap)).

### Document editor

A built-in word processor designed for legal drafting, without switching to a separate application.

- Familiar formatting toolbar, fonts installed on the computer, tables, lists, margins, and paginated A4 layout.
- Headers and footers, page numbers, page breaks, find and replace, offline spell checking, and clean printing.
- Templates with fill-in variables, document version history and restore, Ctrl+Click preview of cited legal provisions, and calculators for court fees and penalties.
- Import Word documents and export to **DOCX**.
- An in-editor AI panel that drafts and edits the open document; AI edits can be undone.

### Legislation database

- Browse and search a **bundled offline database** of 12 complete legal codes (more than 6,000 articles), organized by section, chapter, and article.
- Search bundled court decisions alongside the legislation, with optional synchronization from the original online source.
- Check legal citations in a document against the local database.
- Import additional legal acts as structured JSON.
- **Planned:** installable jurisdiction packs, jurisdiction-specific citation rules, and multilingual search.

### AI assistant with citations

- Streamed answers from an assistant that can search legislation and case law, read workspace documents, create drafts, and edit existing documents. You can see which tools it used.
- Inline citations with hover previews, attachments via drag and drop, and saved conversation history.
- A deep research mode for more thorough questions, optional web search (DuckDuckGo), and voice dictation.
- A global command palette (<kbd>Ctrl</kbd>+<kbd>K</kbd>), a collapsible sidebar (<kbd>Ctrl</kbd>+<kbd>B</kbd>), light and dark themes, and adjustable interface scaling.

### Clients and matters

- Keep client records, attach files (DOCX, TXT, Markdown, and text-based PDF), and link documents to clients.
- Use a client as context for the AI assistant.
- **Planned:** dedicated matter management with deadlines, tasks, and team collaboration.

## Who it's for

| Audience | How Legal can help |
| --- | --- |
| **Solo practitioners and small firms** | Keep files on their own computers and pay only for the AI usage they choose. |
| **In-house legal teams** | Compare contracts, build timelines, and draft from reusable templates. |
| **Law students and legal researchers** | Read codified law and court decisions and verify citations. |
| **Legal clinics and legal aid organizations** | Run an inspectable tool without a per-seat platform subscription. |
| **Developers and legal-tech contributors** | Extend an open Rust and TypeScript codebase, especially to new jurisdictions and languages. |

## Tech stack

| Layer | Technology |
| --- | --- |
| Desktop runtime | [Tauri 2](https://tauri.app/) with Microsoft WebView2 on Windows |
| Backend | [Rust](https://www.rust-lang.org/) (edition 2021), Tokio, Serde, Reqwest |
| Local storage and search | [SQLite](https://www.sqlite.org/) via rusqlite (bundled), WAL mode, FTS5 full-text search, rust-stemmers |
| Document processing | docx-rs, quick-xml, lopdf, PDF.js |
| Frontend | [React 19](https://react.dev/), [TypeScript 5](https://www.typescriptlang.org/), [Vite 6](https://vite.dev/), [Tailwind CSS 4](https://tailwindcss.com/), [Zustand 5](https://zustand.docs.pmnd.rs/), Iconoir |
| Editor | [TipTap 2](https://tiptap.dev/) (ProseMirror), nspell |
| AI integration | OpenAI-compatible Chat Completions API, native Google Gemini API, built-in offline assistant |
| Package manager and builds | pnpm, GitHub Actions (Windows NSIS and MSI installers) |
| Testing | Vitest, Testing Library, Cargo test |

Legal uses the system web view instead of bundling a separate browser, and moves storage, parsing, and search into Rust. This keeps the desktop application compact and avoids a separate database server.

## Architecture

```mermaid
flowchart LR
    subgraph Desktop["Legal desktop application"]
        UI["React 19 + TypeScript UI<br/>Assistant · Vault · Editor · Legislation · Clients"]
        IPC["Tauri 2 IPC<br/>commands and streaming events"]
        subgraph Core["Rust backend"]
            DOC["Document import, DOCX export"]
            SEARCH["Search and citation checking"]
            AGENT["AI agent and tool execution"]
        end
        DB[("Local SQLite database<br/>WAL + FTS5")]
        FS[("Local client and Vault files")]
    end
    CORPUS["Bundled legislation<br/>and case-law corpus"]
    AI["Configured AI provider<br/>OpenAI-compatible API or Gemini"]
    WEB["Optional online sources<br/>legislation updates and web search"]

    UI <--> IPC
    IPC <--> Core
    DOC --> FS
    DOC --> DB
    SEARCH <--> DB
    AGENT <--> SEARCH
    CORPUS --> DB
    AGENT -->|"when a provider is configured"| AI
    Core -->|"when enabled or requested"| WEB
```

On first launch, the backend creates the local database and loads the bundled legal corpus. Imported Vault files are split into passages with page or paragraph locations and indexed for full-text search within their own collection.

## Getting started

### Prerequisites

- **Windows 10 or 11** (the primary and tested platform).
- **[Git](https://git-scm.com/)**.
- **[Node.js](https://nodejs.org/)**: 22.13 or later, or 24 LTS, as required by the PDF.js dependency. The current CI workflow uses Node.js 20.
- **[pnpm](https://pnpm.io/) 12**, the version used in CI. The Tauri configuration runs pnpm, so use pnpm rather than npm or Yarn.
- **[Rust](https://rustup.rs/)** stable toolchain with the MSVC target.
- **[Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)**: install the "Desktop development with C++" workload.
- **Microsoft Edge WebView2**: included with Windows 11 and most Windows 10 installations. The standard installer downloads WebView2 if it is missing.

See the [Tauri prerequisites guide](https://v2.tauri.app/start/prerequisites/) for details. SQLite is compiled from bundled sources, so no separate database installation is needed.

### Run in development

```powershell
npm install -g pnpm@12

git clone https://github.com/swg98f8wts-oss/legal.git
cd legal
pnpm install --frozen-lockfile
pnpm tauri dev
```

The first build compiles the Rust backend and may take several minutes. Subsequent launches are faster. Vite serves the frontend on <code>localhost:1420</code>; that port must be free.

### Build an installer

```powershell
pnpm tauri build
```

Installers are written to:

- <code>src-tauri/target/release/bundle/nsis/*.exe</code>
- <code>src-tauri/target/release/bundle/msi/*.msi</code>

For machines without internet access during installation, build an installer that includes WebView2:

```powershell
pnpm tauri build --config src-tauri/tauri.offline.conf.json
```

The [Windows build workflow](./.github/workflows/build-windows.yml) produces the same installers. The repository does not yet publish GitHub Releases, so build from source for now.

### Run checks

```powershell
pnpm exec tsc --noEmit                          # type-check the frontend
pnpm test                                       # frontend tests (Vitest)
pnpm build                                      # type-check and build the frontend only
cargo test --manifest-path src-tauri/Cargo.toml # Rust tests
```

Running only <code>pnpm dev</code> starts the frontend, but application features require the Tauri backend; use <code>pnpm tauri dev</code>.

### Configure AI

No environment files are required. AI settings are stored through the application's settings screen.

1. Launch Legal and open **Settings** at the bottom of the sidebar.
2. Leave **Local mode** selected to try the app without an API key. This is a deterministic, rule-based offline assistant that searches local data; it is not a language model.
3. For full AI capabilities, select **OpenAI-compatible API** and fill in:
   - **Base URL** — for example, <code>https://api.openai.com/v1</code>.
   - **API key** — your provider's key.
   - **Model** — the model name, for example <code>gpt-4o-mini</code>. Choose a model that supports tool calling.
4. Click **Test connection**, then save.

| Provider | Base URL |
| --- | --- |
| OpenAI or another compatible service | The service's API base URL (default: <code>https://api.openai.com/v1</code>) |
| Google Gemini | <code>https://generativelanguage.googleapis.com/v1beta/openai</code> — detected automatically and accessed through Gemini's native API |
| Self-hosted OpenAI-compatible server (e.g. Ollama, LM Studio) | The server's <code>/v1</code> URL. Main chat can call such a server; Vault AI features and OCR currently fall back to offline behavior or are disabled unless an API key is entered. Dedicated local-model support is planned. |

## Project structure

```text
legal/
├── .github/workflows/        # Windows build and installer CI
├── docs/superpowers/         # Design specifications and implementation plans
├── public/                   # Static frontend assets
├── scripts/                  # Python scripts for fetching and building the legal corpus
├── src/                      # React frontend
│   ├── components/           # App shell, sidebar, command palette, UI primitives
│   ├── features/
│   │   ├── chat/             # AI assistant
│   │   ├── vault/            # Vault, Table Review, timelines
│   │   ├── documents/        # Document library and templates
│   │   ├── editor/           # TipTap word processor and AI panel
│   │   ├── laws/             # Legislation browser
│   │   ├── practice/         # Case-law search
│   │   ├── crm/              # Client management
│   │   └── settings/         # AI, appearance, profile, legal database settings
│   ├── lib/                  # Typed Tauri IPC wrappers and citation helpers
│   ├── store/                # Zustand stores
│   ├── styles/               # Design tokens and editor styles
│   └── types/                # Shared TypeScript types
├── src-tauri/                # Rust backend
│   ├── resources/            # Bundled compressed legislation and case law
│   ├── src/
│   │   ├── commands/         # Commands exposed to the frontend
│   │   ├── core/             # AI, documents, search, citations, Vault
│   │   └── db/               # SQLite schema, migrations, initial data
│   ├── Cargo.toml
│   └── tauri.conf.json
├── package.json
├── pnpm-lock.yaml
└── vite.config.ts
```

## Roadmap

Completed foundations:

- [x] Desktop workspace with local SQLite storage and full-text search
- [x] AI assistant with tool use and source citations
- [x] Built-in document editor, templates, and DOCX import/export
- [x] Offline legislation and case-law database
- [x] Vault with document Q&A, Table Review, and timelines

The following are proposed directions, without fixed release dates. Community feedback will determine priorities.

- [ ] Publish signed Windows installers as GitHub Releases
- [ ] Add interface localization, starting with English, and localized AI prompts
- [ ] Make the legislation database modular, with installable packs for different jurisdictions
- [ ] Support jurisdiction-specific citation rules, stemming, and spell-checking dictionaries
- [ ] Improve support for local models without API keys, and offer offline OCR
- [ ] Analyze long documents in full during Table Review
- [ ] Add encrypted storage for API keys using the operating system's credential store
- [ ] Add matters, deadlines, and tasks
- [ ] Test and package builds for macOS and Linux

## Contributing

Legal is at a stage where early contributors can have a substantial impact. You don't need to be a developer to help: precise feedback on real legal workflows is just as valuable.

**Good starting points.** The following are suggested first contributions; please check existing issues before starting:

- Improve the README, add screenshots with fictional data, or refine a translation.
- Document the JSON format used to import legislation.
- Add sample documents and tests for DOCX import/export edge cases.
- Review keyboard navigation, focus states, and contrast in both themes.
- Identify hard-coded interface strings that should move into a localization layer.

**How to propose a change:**

1. Search the [issues](https://github.com/swg98f8wts-oss/legal/issues) to see whether someone is already working on it. For anything larger than a small fix, open an issue first to discuss the approach.
2. Fork the repository and create a branch.
3. Make your change and run the [checks](#run-checks). Add or update tests where appropriate.
4. Open a pull request describing what changed and why, with screenshots for interface changes.

When reporting a bug, include your Windows version, the steps to reproduce it, and what you expected. **Remove all confidential client information** from issues, logs, and screenshots.

## Privacy and disclaimer

**Privacy.** Legal is local-first: workspace data is stored in the application's local data directory. When you configure a remote AI provider, relevant prompts, document excerpts, and — for OCR — page images are sent to that provider and handled under its terms. Enabling web search sends search queries to DuckDuckGo, and synchronizing legal sources contacts the configured online sources. The local database and stored API keys are not currently encrypted by the application, so protect your device and backups accordingly.

**Disclaimer.** Legal is an assistive tool. It does not provide legal advice and does not replace a qualified lawyer. AI output can be incomplete, outdated, or incorrect. Verify every citation, extracted value, calculation, and draft against the current official sources before relying on it. You remain responsible for your professional obligations, including client confidentiality.

Legal is an independent project and is not affiliated with or endorsed by Harvey.

## License

This project is licensed under the **MIT License**. See [LICENSE](./LICENSE) for the full text.

## Acknowledgements

Legal builds on the work of the [Tauri](https://tauri.app/), [React](https://react.dev/), [TipTap](https://tiptap.dev/), [SQLite](https://www.sqlite.org/), [Iconoir](https://iconoir.com/), and [PDF.js](https://mozilla.github.io/pdf.js/) communities, and on many other open-source projects listed in the lock files.

---

<div align="center">

If you believe legal professionals deserve open, inspectable AI tools, **consider starring this repository**.<br>
It helps other lawyers and developers find the project, and helps us know which direction to take.

**[Report an issue](https://github.com/swg98f8wts-oss/legal/issues)** · **[Suggest a feature](https://github.com/swg98f8wts-oss/legal/issues/new)**

</div>
