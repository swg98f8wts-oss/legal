# Legal Desktop (v1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Also strictly follow `GEMINI.md` (`anti-timeout-workflow`: max ~120–150 lines per `write_file`, max 1–2 files per turn, update `PROGRESS.md` after every checkpoint).

**Goal:** Build **Legal**, an investor-ready Local-First Windows/macOS desktop LegalTech application on Rust (Tauri v2) matching the Harvey.ai monochrome design system, uniting AI Chat, offline RF codes + `pravo.gov.ru` sync, Word-compatible `.docx` drafting with `Ctrl+Click` citation peek, court practice search, minimalist client CRM, auto-headers, and exact 259-ФЗ state duty & 395-ГК calculators.

**Architecture:** Tauri v2 Rust backend owns SQLite WAL + FTS5 (Russian Snowball stemming via `rust-stemmers`), `.docx` OOXML export/import (`docx-rs`, `zip`, `quick-xml`), text `.pdf` extraction, citation parsing, integer-kopeck calculators, `pravo.gov.ru` & REST `PracticeProvider` clients, and a unified `Agent Tool Bus` invoked identically by UI IPC commands, an offline deterministic Local Agent, and an OpenAI-compatible SSE LLM client. The React 19 + TypeScript + Tailwind v4 + shadcn/ui + TipTap v2 UI runs inside WebView2/WKWebView.

**Tech Stack:** Rust 2021+, Tauri v2, `rusqlite` (bundled + FTS5), `rust-stemmers`, `docx-rs`, `zip`, `quick-xml`, `pdf-extract`, `reqwest` (rustls), `tokio`, `regex`, React 19, TypeScript strict, Vite 6, Tailwind CSS v4, Radix/shadcn/ui, `iconoir-react`, `@tiptap/react`, `zustand`, `@tanstack/react-virtual`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-legal-desktop-design.md`

## Global Constraints
- **Design tokens (exact Harvey.ai):** Light `#FAFAF9` / `#F2F1F0` / `#FFFFFF` / `#0F0E0D` / `#33312C` / `#8F8B85` / `#CCCAC6`; Dark `#0F0E0D` / `#191816` / `#22201D` / `#FAFAF9` / `#CCCAC6` / `#8F8B85` / `#33312C`; muted terracotta `#9E3B33` / `#D9776C` only for repealed/error status; zero chromatic brand accents.
- **Typography & Geometry:** Offline bundled `Source Serif 4` (display) + `Golos Text` (UI), weights strictly `400` and `500` in UI (bold `700` allowed only inside editable legal documents); `4px` spacing grid; radii `0px` / `4px` / `8px` (`9999px` pills only); `1px` hairline borders; motion `cubic-bezier(0.7, 0, 0.3, 1)` (`180–260ms`, `prefers-reduced-motion` respected).
- **Icons & Copy:** Exclusively `iconoir-react` (`strokeWidth={1.5}`). Zero AI-slop text, zero explanatory sub-paragraphs, zero dot-separated filler.
- **Rust & Reliability:** Zero `unwrap()` / `expect()` in production Rust code (`Result<T, AppError>`); SQLite `WAL` + `busy_timeout(5000)`; debounced 1.5s autosave; modular files ≤ 150 lines.
- **Platform:** Targets Windows 10/11 (4–8 GB RAM, `< 25 MB` `downloadBootstrapper` installer + optional CI `offline-bundle`) with native macOS dev parity.

## Review Focus
1. **Scanned/corrupt uploaded files (`[+ Файл]`):** Uploading an image-only `.pdf` or corrupt `.docx` must return a clear Russian `AppError` («Файл не содержит текстового слоя (скан) — OCR не поддерживается в v1») without panicking or blocking UI. *(Pinned in Task 6)*
2. **State duty 259-ФЗ boundaries & ЗоЗПП overflow safety:** Zero/negative amounts rejected; `1 000 000 ₽` ЗоЗПП = `0 ₽`; `1 500 000 ₽` ЗоЗПП taxes `500 000 ₽` excess; `5 000 000 ₽` СОЮ = `59 000 ₽`; `> 100 000 000 ₽` СОЮ capped at `900 000 ₽` without `i64` overflow. *(Pinned in Task 5)*
3. **Offline/error network resilience (`pravo.gov.ru`, LLM, Practice API):** `10s` connect / `20s` read timeouts and HTTP 401/429/5xx surface concise inline status while preserving local DB and chat history. *(Pinned in Tasks 6 & 7)*
4. **Concurrent autosave + AI `update_document` safety:** SQLite `WAL` + `busy_timeout(5000)` + mandatory `document_versions` snapshot (`ai_before_edit`) before AI writes prevent lock errors and allow 1-click undo. *(Pinned in Task 7)*
5. **Ambiguous/multi-article RF citations & compact-seed honesty:** `ст. 125, 126 АПК РФ` resolves each article independently; articles absent from compact seed return `not_in_compact_db` (never falsely `repealed`); repealed articles show `repealed`. *(Pinned in Task 4)*

---

### Task 1: Project Scaffold, Toolchains & Harvey Design System Foundation

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx`
- Create: `src/styles/harvey-tokens.css`, `src/index.css`, `src/components/ui/BrandLogo.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Input.tsx`
- Create: `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/build.rs`, `src-tauri/src/main.rs`, `src-tauri/src/lib.rs`
- Create: `.github/workflows/build-windows.yml`
- Test: `src/styles/__tests__/theme.test.ts`

**Interfaces:**
- Produces: Tauri v2 workspace, CSS custom properties (`--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--bg-hover`, `--text-primary`, `--text-secondary`, `--text-muted`, `--border-hairline`, `--btn-primary-bg`, `--btn-primary-fg`, `--highlight-clause`, `--status-danger`), `<BrandLogo size? showWordmark? />`, `<Button variant="primary"|"secondary"|"ghost" />`, `<Input />`.

- [ ] **Step 1: Verify Rust toolchain (`rustup` / `rustc` / `cargo`); install via `rustup` if absent on dev machine**
  Run: `rustc --version && cargo --version`
  Expected: Rust 1.78+ and Cargo available.
- [ ] **Step 2: Scaffold Vite + React 19 + TypeScript + Tailwind v4 + Tauri v2 configs and install npm deps (`@tauri-apps/api`, `@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-opener`, `iconoir-react`, `zustand`, `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-table`, `@tiptap/extension-text-align`, `@tiptap/extension-underline`, `@tanstack/react-virtual`, `@fontsource-variable/source-serif-4`, `@fontsource/golos-text`, `vitest`, `@testing-library/react`)**
- [ ] **Step 3: Copy logo PNG to `src/assets/logo.png`, generate Tauri icons (`pnpm tauri icon`), and create `src/styles/harvey-tokens.css` with exact Light/Dark/System tokens & `BrandLogo.tsx`, `Button.tsx`, `Input.tsx`**
- [ ] **Step 4: Write failing unit test `src/styles/__tests__/theme.test.ts` verifying `applyTheme("light" | "dark" | "system")` sets `data-theme` attribute on `document.documentElement`, then implement `src/lib/theme.ts` and verify pass**
  Run: `pnpm vitest run src/styles/__tests__/theme.test.ts`
  Expected: PASS
- [ ] **Step 5: Add `.github/workflows/build-windows.yml` (`windows-latest`, `downloadBootstrapper` default + optional `offline-bundle` matrix job) and verify full scaffold build**
  Run: `pnpm tsc --noEmit && pnpm build && cargo check --manifest-path src-tauri/Cargo.toml`
  Expected: Exit 0, zero TS/Rust errors.
- [ ] **Step 6: Update `PROGRESS.md` and commit (`feat: scaffold tauri v2 app and harvey design tokens`)**

---

### Task 2: Rust Core — Error Model, Russian Stemmer & SQLite WAL + FTS5 Schema

**Files:**
- Create: `src-tauri/src/core/mod.rs`, `src-tauri/src/core/error.rs`, `src-tauri/src/core/stemmer.rs`
- Create: `src-tauri/src/db/mod.rs`, `src-tauri/src/db/schema.rs`
- Test: `src-tauri/src/db/tests.rs`

**Interfaces:**
- Produces: `AppError` (serializable enum: `Db`, `NotFound`, `Validation`, `Io`, `Network`, `PdfNoTextLayer`, `Internal`), `stem_russian(text: &str) -> String`, `Database::open(path: &Path) -> Result<Database, AppError>`, `Database::open_in_memory() -> Result<Database, AppError>`.

- [ ] **Step 1: Write failing Rust tests in `src-tauri/src/db/tests.rs`**
  - `test_stem_russian_declensions`: `stem_russian("неустойки") == stem_russian("неустойку")` and `stem_russian("взыскание задолженности")` produces space-separated normalized stems.
  - `test_open_creates_all_tables_and_wal`: opens temp-file DB, asserts `PRAGMA journal_mode` is `"wal"`, asserts all 14 core + FTS5 tables exist (`codes`, `articles`, `articles_fts`, `pravo_publications`, `court_cases`, `clients`, `client_files`, `templates`, `documents`, `document_versions`, `chat_threads`, `chat_messages`, `key_rates`, `settings`), and asserts re-running migrations is idempotent.
  - `test_fts5_russian_morphological_match`: inserts article containing «взыскание неустойки», queries `MATCH` with `stem_russian("неустойка")` → returns inserted row.
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml db::tests` to confirm failure**
- [ ] **Step 3: Implement `AppError`, `stem_russian` (via `rust_stemmers::Stemmer::create(Algorithm::Russian)`), `schema.rs` (all tables + triggers/indexes), and `Database` (`rusqlite` with `WAL` and `busy_timeout(5000)`)**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml` and verify PASS**
- [ ] **Step 5: Update `PROGRESS.md` and commit (`feat(core): add sqlite wal fts5 schema and russian stemmer`)**

---

### Task 3: Rust Core — Offline RF Corpus Seed (12 Codes, Court Practice, Key Rates, Templates) & `ips.pravo.gov.ru` Builder Script

**Files:**
- Create: `src-tauri/src/db/seed/mod.rs`, `src-tauri/src/db/seed/codes_civil.rs`, `src-tauri/src/db/seed/codes_proc.rs`, `src-tauri/src/db/seed/codes_other.rs`
- Create: `src-tauri/src/db/seed/practice.rs`, `src-tauri/src/db/seed/templates.rs`, `src-tauri/src/db/seed/rates_and_demo.rs`
- Create: `scripts/build-law-db.py`
- Test: `src-tauri/src/db/seed/tests.rs`

**Interfaces:**
- Consumes: `Database`, `stem_russian`
- Produces: `seed_if_empty(db: &Database) -> Result<(), AppError>`, `ArticleClause { num: String, kind: String, text: String, subclauses: Vec<ArticleSubclause> }`.

- [ ] **Step 1: Write failing tests in `src-tauri/src/db/seed/tests.rs`**
  - `test_seed_populates_all_12_rf_codes`: verifies all 12 `short_code` entries (`GK_RF`, `APK_RF`, `GPK_RF`, `KAS_RF`, `TK_RF`, `NK_RF`, `UK_RF`, `KOAP_RF`, `SK_RF`, `ZHK_RF`, `ZOZPP`, `CONSTITUTION`) exist, `ст. 395 ГК РФ` has structured `clauses_json` with clauses `1`..`6`, and at least one historically repealed article exists with `status = 'repealed'`.
  - `test_seed_populates_practice_templates_rates_demo_clients`: asserts curated Supreme Court Plenums/cases exist, 4 built-in templates (`contract` ×2, `claim`, `pretension`) exist with `{{client.name}}` & `{{state_duty}}` variables, CB RF `key_rates` populated (2023–2026), and 2 demo CRM clients exist.
  - `test_seed_is_idempotent`: calling `seed_if_empty` twice does not duplicate rows.
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml seed::tests` to confirm failure**
- [ ] **Step 3: Implement modular seed files (each ≤ 140 lines) with legally accurate RF code articles, Supreme Court Plenum positions, CB RF key rates, 4 GOST-structured templates, and `scripts/build-law-db.py` (fetching/parsing `ips.pravo.gov.ru` RTF/HTML into the same SQLite schema)**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml` and `python3 -m py_compile scripts/build-law-db.py` — verify PASS**
- [ ] **Step 5: Update `PROGRESS.md` and commit (`feat(seed): bundle 12 rf codes practice templates and ips builder script`)**

---

### Task 4: Rust Core — RF Legal Citation Parser & Honest Citation Checker

**Files:**
- Create: `src-tauri/src/core/citations.rs`
- Test: `src-tauri/src/core/citations_tests.rs`

**Interfaces:**
- Consumes: `Database`
- Produces: `CitationRef { raw: String, start: usize, end: usize, code_id: String, article_num: String, clause_num: Option<String>, subclause_num: Option<String> }`, `CitationStatus { Active, Repealed, NotInCompactDb }`, `parse_citations(text: &str) -> Vec<CitationRef>`, `check_citations(db: &Database, text: &str) -> Result<Vec<CheckedCitation>, AppError>`.

- [ ] **Step 1: Write failing tests in `src-tauri/src/core/citations_tests.rs`**
  - `test_parse_canonical_and_clause_citations`: parses `"на основании п. 2 ст. 395 ГК РФ и ч. 1 ст. 131 ГПК РФ"` and `"пп. 1 п. 1 ст. 333.19 НК РФ"` and `"ст. 18 Закона о защите прав потребителей"` and `"ч. 2 ст. 45 Конституции РФ"` with exact `code_id`, `article_num`, `clause_num`, `subclause_num`.
  - `test_parse_multi_article_list` *(Review Focus #5)*: parses `"ст. 125, 126 АПК РФ"` into two distinct `CitationRef`s (`APK_RF`/`125` and `APK_RF`/`126`).
  - `test_check_citations_distinguishes_three_statuses` *(Review Focus #5)*: asserts seeded active article → `Active`, seeded repealed article → `Repealed`, `"ст. 9999 ГК РФ"` → `NotInCompactDb` (never `Repealed`).
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml citations` to confirm failure**
- [ ] **Step 3: Implement `src-tauri/src/core/citations.rs` using compiled `OnceLock<Regex>` and normalized RF code alias map**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml citations` and verify PASS**
- [ ] **Step 5: Update `PROGRESS.md` and commit (`feat(core): add rf legal citation parser and status checker`)**

---

### Task 5: Rust Core — State Duty Calculator (259-ФЗ ст. 333.19/333.21 + ЗоЗПП) & Penalty Calculator (ст. 395 ГК РФ + Неустойка)

**Files:**
- Create: `src-tauri/src/core/calculators/mod.rs`, `src-tauri/src/core/calculators/state_duty.rs`, `src-tauri/src/core/calculators/penalty.rs`
- Test: `src-tauri/src/core/calculators/tests.rs`

**Interfaces:**
- Consumes: `Database` (`key_rates` table), `AppError`
- Produces: `calculate_state_duty(req: StateDutyRequest) -> Result<StateDutyResult, AppError>` (all amounts in `i64` kopecks + `formula_text: String`, `legal_basis: String`), `calculate_penalty(db: &Database, req: PenaltyRequest) -> Result<PenaltyResult, AppError>` (`mode: "gk395" | "daily_percent" | "key_rate_fraction" | "zozpp_1pct" | "zozpp_3pct"`, returning period rows + `total_kopecks`).

- [ ] **Step 1: Write failing tests in `src-tauri/src/core/calculators/tests.rs`**
  - `test_soyu_property_259fz_all_brackets` *(Review Focus #2)*: asserts exact kopeck outputs for `50_000 ₽ → 4_000 ₽`, `200_000 ₽ → 7_000 ₽`, `400_000 ₽ → 12_500 ₽`, `800_000 ₽ → 21_000 ₽`, `2_000_000 ₽ → 35_000 ₽`, `5_000_000 ₽ → 59_000 ₽`, `10_000_000 ₽ → 87_000 ₽`, `30_000_000 ₽ → 154_000 ₽`, `60_000_000 ₽ → 234_000 ₽`, `1_000_000_000 ₽ → 900_000 ₽` (cap, no overflow).
  - `test_arbitrazh_property_259fz_brackets`: asserts `50_000 ₽ → 10_000 ₽`, `500_000 ₽ → 30_000 ₽`, `5_000_000 ₽ → 175_000 ₽`, `10_000_000 ₽ → 325_000 ₽`, `3_000_000_000 ₽ → 10_000_000 ₽` (cap).
  - `test_zozpp_exemption_and_validation` *(Review Focus #2)*: asserts `is_consumer_zozpp=true` on `1_000_000 ₽ → 0 ₽`; on `1_500_000 ₽` taxes only `500_000 ₽` excess (`15_000 ₽`); negative/zero property claim returns `AppError::Validation`.
  - `test_non_property_orders_appeals_bankruptcy`: asserts fixed 259-ФЗ fees for СОЮ & Арбитраж (individual vs organization) + court order `50%` with minimums (`2_000 ₽` СОЮ, `8_000 ₽` Арбитраж).
  - `test_penalty_gk395_and_contractual`: asserts multi-period CB RF rate split across rate-change boundary (using 365/366 leap-year divisor) + `daily_percent` + `zozpp_1pct` + `zozpp_3pct` + `key_rate_fraction` (`1/300`).
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml calculators` to confirm failure**
- [ ] **Step 3: Implement `state_duty.rs` and `penalty.rs` using checked `i128` intermediate integer arithmetic (zero float rounding bugs, zero overflow)**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml calculators` and verify PASS**
- [ ] **Step 5: Update `PROGRESS.md` and commit (`feat(core): implement 259-fz state duty and gk395 penalty calculators`)**

---

### Task 6: Rust Core — DOCX Export, Multi-Format File Import, `pravo.gov.ru` Sync & `PracticeProvider` Adapter

**Files:**
- Create: `src-tauri/src/core/docx_export.rs`, `src-tauri/src/core/file_import.rs`
- Create: `src-tauri/src/core/pravo_client.rs`, `src-tauri/src/core/practice_provider.rs`
- Test: `src-tauri/src/core/io_tests.rs`

**Interfaces:**
- Consumes: `Database`, `stem_russian`, `AppError`
- Produces: `export_tiptap_to_docx(doc_json: &Value, output_path: &Path) -> Result<(), AppError>`, `import_file_text(path: &Path) -> Result<ImportedFile, AppError>`, `import_docx_to_tiptap(path: &Path) -> Result<Value, AppError>`, `sync_pravo_publications(db: &Database, query: Option<&str>) -> Result<SyncReport, AppError>`, `import_local_law_file(db: &Database, path: &Path) -> Result<ImportLawReport, AppError>`, `trait PracticeProvider` (`LocalPracticeProvider`, `RemoteRestPracticeProvider`).

- [ ] **Step 1: Write failing tests in `src-tauri/src/core/io_tests.rs`**
  - `test_docx_export_cyrillic_fonts_and_table`: exports TipTap JSON (right-aligned header, heading, paragraph, 2×2 table) to temp `.docx`, unzips `word/document.xml`, asserts UTF-8 Cyrillic text, `Times New Roman` in `w:rFonts`, and `w:tbl` with explicit `w:tcW` widths.
  - `test_docx_roundtrip_and_corrupt_file_errors` *(Review Focus #1)*: imports generated `.docx` back to TipTap JSON preserving text/table; corrupt ZIP bytes return `AppError::Validation`; image-only/empty text PDF returns `AppError::PdfNoTextLayer` with Russian message.
  - `test_pravo_json_deserialization_and_timeout_config` *(Review Focus #3)*: deserializes official `publication.pravo.gov.ru/api/Documents` JSON fixture into `pravo_publications` and indexes in FTS5; verifies HTTP client configures `10s` connect / `20s` read timeout.
  - `test_manual_local_law_import_and_remote_practice_contract`: imports structured `.json` act into `codes`/`articles` so `check_citations` finds it; verifies `RemoteRestPracticeProvider` builds `GET {base_url}/cases?q=&article=&level=&limit=` with `Authorization: Bearer` header.
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml io_tests` to confirm failure**
- [ ] **Step 3: Implement `docx_export.rs` (GOST A4 margins 30/15/20/20mm = 1701/850/1134/1134 twips), `file_import.rs` (`.docx`/`.txt`/`.md`/text `.pdf`), `pravo_client.rs`, and `practice_provider.rs`**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml io_tests` and verify PASS**
- [ ] **Step 5: Update `PROGRESS.md` and commit (`feat(core): add docx export, file import, pravo.gov.ru and practice adapter`)**

---

### Task 7: Rust Core — Unified `Agent Tool Bus`, Local Demo Agent, OpenAI SSE Client & Tauri IPC Layer

**Files:**
- Create: `src-tauri/src/core/tools/mod.rs`, `src-tauri/src/core/tools/schemas.rs`, `src-tauri/src/core/tools/executor.rs`
- Create: `src-tauri/src/core/ai/mod.rs`, `src-tauri/src/core/ai/local_agent.rs`, `src-tauri/src/core/ai/openai_sse.rs`
- Create: `src-tauri/src/commands/mod.rs`, `src-tauri/src/commands/laws.rs`, `src-tauri/src/commands/documents.rs`, `src-tauri/src/commands/crm.rs`, `src-tauri/src/commands/chat.rs`, `src-tauri/src/commands/settings.rs`
- Modify: `src-tauri/src/lib.rs` (register Tauri state & all invoke handlers)
- Test: `src-tauri/src/core/tools/tests.rs`

**Interfaces:**
- Consumes: `Database`, `citations`, `calculators`, `docx_export`, `file_import`, `pravo_client`, `practice_provider`
- Produces: `execute_tool(db: &Database, name: &str, args: Value) -> Result<Value, AppError>` for all 10 spec tools, `run_local_agent(db, thread_id, prompt, ctx) -> Result<AssistantTurn, AppError>`, `stream_openai_agent(app, db, cfg, thread_id, prompt, ctx)`, Tauri IPC commands (`search_laws`, `get_article`, `check_document_citations`, `sync_pravo`, `import_local_law`, `search_practice`, `list_clients`, `upsert_client`, `delete_client`, `attach_client_file`, `list_client_files`, `list_documents`, `get_document`, `save_document`, `create_from_template`, `assign_document_client`, `restore_document_version`, `list_templates`, `upsert_template`, `delete_template`, `export_docx`, `import_docx`, `calculate_state_duty`, `calculate_penalty`, `send_chat_message`, `list_chat_threads`, `get_chat_messages`, `global_search`, `get_settings`, `save_settings`, `test_ai_connection`).

- [ ] **Step 1: Write failing tests in `src-tauri/src/core/tools/tests.rs`**
  - `test_tool_bus_create_update_and_version_rollback` *(Review Focus #4)*: creates doc via `create_document`, mutates via `update_document`, asserts `document_versions` recorded `ai_before_edit` snapshot, calls `restore_document_version`, asserts exact original `content_json` restored.
  - `test_local_agent_claim_draft_and_contract_review`: runs Local Demo Agent on *"Подготовь претензию для ООО «Альфа» со ссылкой на ст. 395 ГК РФ"* → asserts real tool traces (`get_client`, `get_article`, `create_document`) and returned `linked_doc_id` opens from DB; runs *"Проверить договор"* with uploaded file → asserts deterministic risk checklist references concrete clauses & RF codes.
  - `test_openai_error_handling_preserves_thread` *(Review Focus #3)*: verifies HTTP 401/429 error maps to typed Russian `AppError::Network` without losing prior thread messages.
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml tools::tests` to confirm failure**
- [ ] **Step 3: Implement `core/tools/`, `core/ai/` (`local_agent.rs` + `openai_sse.rs`), and `commands/` (each file ≤ 140 lines), wire into `src-tauri/src/lib.rs`**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml` and verify all Rust tests PASS**
- [ ] **Step 5: Update `PROGRESS.md` and commit (`feat(core): add agent tool bus, local/openai orchestrators and tauri ipc`)**

---

### Task 8: Frontend Shell — Typed IPC Client, Stores, Collapsible Sidebar & `Ctrl+K` Command Palette

**Files:**
- Create: `src/types/legal.ts`, `src/lib/ipc.ts`
- Create: `src/store/useAppStore.ts`, `src/store/useThemeStore.ts`
- Create: `src/components/layout/AppShell.tsx`, `src/components/layout/Sidebar.tsx`, `src/components/layout/ErrorBoundary.tsx`
- Create: `src/components/command/CommandPalette.tsx`
- Modify: `src/App.tsx`
- Test: `src/components/layout/__tests__/AppShell.test.tsx`

**Interfaces:**
- Consumes: Tauri IPC commands from Task 7, Harvey tokens & UI primitives from Task 1.
- Produces: `ipc.*` typed methods, `useAppStore` (`activeRoute`: `"chat" | "documents" | "editor" | "laws" | "practice" | "clients" | "settings"`, `sidebarCollapsed`, `activeDocId`, `lawPeek`, `commandPaletteOpen`), `useThemeStore` (`theme`, `reducedMotion`), `<AppShell />`, `<CommandPalette />`.

- [ ] **Step 1: Write failing test `src/components/layout/__tests__/AppShell.test.tsx`**
  - Asserts default route is `"chat"` (AI Assistant Home).
  - Clicking sidebar collapse button or pressing `Ctrl+B` toggles `sidebarCollapsed` (`240px` ↔ `56px`).
  - Pressing `Ctrl+K` opens `<CommandPalette />` and typing queries `ipc.globalSearch`.
  - Verifies zero non-Iconoir icon libraries imported anywhere in `src/`.
- [ ] **Step 2: Run `pnpm vitest run src/components/layout/__tests__/AppShell.test.tsx` to confirm failure**
- [ ] **Step 3: Implement `src/types/legal.ts`, `src/lib/ipc.ts`, stores, `Sidebar.tsx` (Iconoir `SidebarCollapse`/`SidebarExpand`, `BrandLogo`, 5 sections + recents + Settings), `ErrorBoundary.tsx`, `CommandPalette.tsx`, and wire `App.tsx`**
- [ ] **Step 4: Run `pnpm tsc --noEmit && pnpm vitest run` and verify PASS**
- [ ] **Step 5: Update `PROGRESS.md` and commit (`feat(ui): build harvey app shell, collapsible sidebar and ctrl+k palette`)**

---

### Task 9: Frontend — AI Assistant Home Screen (Harvey Chat Experience)

**Files:**
- Create: `src/features/chat/ChatView.tsx`, `src/features/chat/ChatEmptyState.tsx`, `src/features/chat/ChatComposer.tsx`
- Create: `src/features/chat/ChatMessageList.tsx`, `src/features/chat/ToolCallTrace.tsx`, `src/features/chat/GeneratedDocCard.tsx`
- Create: `src/features/chat/CitationText.tsx`
- Test: `src/features/chat/__tests__/ChatView.test.tsx`

**Interfaces:**
- Consumes: `ipc.sendChatMessage`, `ipc.listChatThreads`, `ipc.getChatMessages`, `ipc.attachClientFile`, `ipc.restoreDocumentVersion`, `useAppStore.openDocument`, `useAppStore.openLawPeek`.
- Produces: `<ChatView />` rendered on default `"chat"` route, `<CitationText text onOpenCitation />`.

- [ ] **Step 1: Write failing test `src/features/chat/__tests__/ChatView.test.tsx`**
  - Empty state renders centered `Source Serif 4` greeting, composer with `[+ Файл]`, client picker, source toggles, and 4 exact CTA chips (*«Составить претензию»*, *«Подготовить иск»*, *«Проверить договор»*, *«Подобрать практику»*) with zero extra explanatory paragraphs.
  - Sending a prompt displays editorial (non-bubble) response, collapsible `ToolCallTrace`, clickable inline `ст. 395 ГК РФ` calling `openLawPeek`, and `GeneratedDocCard` whose **«Открыть в редакторе»** button calls `openDocument(docId)`.
  - Clicking **«Отменить правку ИИ»** invokes `ipc.restoreDocumentVersion`.
- [ ] **Step 2: Run `pnpm vitest run src/features/chat/__tests__/ChatView.test.tsx` to confirm failure**
- [ ] **Step 3: Implement modular chat components (each ≤ 140 lines) using Harvey tokens and Iconoir icons strictly**
- [ ] **Step 4: Run `pnpm tsc --noEmit && pnpm vitest run` and verify PASS**
- [ ] **Step 5: Update `PROGRESS.md` and commit (`feat(ui): build harvey ai assistant home screen and tool cards`)**

---

### Task 10: Frontend — Document Hub, TipTap A4 Editor, `Ctrl+Click` Citation Peek, Calculators & Auto-Headers

**Files:**
- Create: `src/features/documents/DocumentsHub.tsx`, `src/features/documents/TemplateModal.tsx`
- Create: `src/features/editor/DocumentEditor.tsx`, `src/features/editor/EditorToolbar.tsx`, `src/features/editor/SlashClausesMenu.tsx`
- Create: `src/features/editor/extensions/LegalCitationExtension.ts`, `src/features/editor/CalculatorPopover.tsx`, `src/features/editor/AutoHeaderHelper.ts`
- Create: `src/components/law-peek/LawPeekPanel.tsx`
- Test: `src/features/editor/__tests__/EditorAndPeek.test.tsx`

**Interfaces:**
- Consumes: `ipc.listDocuments`, `ipc.getDocument`, `ipc.saveDocument`, `ipc.createFromTemplate`, `ipc.assignDocumentClient`, `ipc.exportDocx`, `ipc.importDocx`, `ipc.getArticle`, `ipc.searchPractice`, `ipc.checkDocumentCitations`, `ipc.calculateStateDuty`, `ipc.calculatePenalty`.
- Produces: `<DocumentsHub />`, `<DocumentEditor />`, `<LawPeekPanel />` (shared slide-over panel usable from both Editor and Chat).

- [ ] **Step 1: Write failing test `src/features/editor/__tests__/EditorAndPeek.test.tsx`**
  - `LegalCitationExtension` decorates `"п. 2 ст. 395 ГК РФ"` and `Ctrl+Click` calls `openLawPeek({ codeId: "GK_RF", articleNum: "395", clauseNum: "2" })`.
  - `<LawPeekPanel />` highlights clause `2` with `data-highlighted="true"`, exposes **«Вставить цитату»** and **«Практика»** tab filtered to that article.
  - `<CalculatorPopover />` calculates 259-ФЗ duty and **«Вставить в шапку»** updates `Цена иска` / `Госпошлина` in header block.
  - Switching client + role (*Истец / Ответчик / Заявитель / Заказчик / Исполнитель*) triggers **«Обновить шапку»** and replaces `{{client.*}}` tokens cleanly; Citation Check badge renders 3 distinct statuses (`Действует` / `Утратила силу` / `Нет в компактной базе`).
- [ ] **Step 2: Run `pnpm vitest run src/features/editor/__tests__/EditorAndPeek.test.tsx` to confirm failure**
- [ ] **Step 3: Implement `DocumentsHub.tsx`, `TemplateModal.tsx`, `DocumentEditor.tsx` (1.5s debounced autosave, continuous A4 canvas, `@page` print CSS), `LegalCitationExtension.ts`, `LawPeekPanel.tsx`, `SlashClausesMenu.tsx`, `CalculatorPopover.tsx`, `AutoHeaderHelper.ts` (each ≤ 140 lines)**
- [ ] **Step 4: Run `pnpm tsc --noEmit && pnpm vitest run` and verify PASS**
- [ ] **Step 5: Update `PROGRESS.md` and commit (`feat(ui): build tiptap a4 editor, ctrl+click law peek, calculators and templates`)**

---

### Task 11: Frontend — Laws Browser (`pravo.gov.ru`), Court Practice Split-View, Minimalist CRM & Settings

**Files:**
- Create: `src/features/laws/LawsView.tsx`, `src/features/laws/PravoSyncTab.tsx`
- Create: `src/features/practice/PracticeView.tsx`, `src/features/practice/CaseDetailPanel.tsx`
- Create: `src/features/crm/ClientsView.tsx`, `src/features/crm/ClientProfile.tsx`, `src/features/crm/ClientFormModal.tsx`
- Create: `src/features/settings/SettingsView.tsx`
- Test: `src/features/crm/__tests__/CrmAndSettings.test.tsx`

**Interfaces:**
- Consumes: `ipc.searchLaws`, `ipc.getArticle`, `ipc.syncPravo`, `ipc.importLocalLaw`, `ipc.searchPractice`, `ipc.listClients`, `ipc.upsertClient`, `ipc.listClientFiles`, `ipc.attachClientFile`, `ipc.getSettings`, `ipc.saveSettings`, `ipc.testAiConnection`.
- Produces: `<LawsView />`, `<PracticeView />`, `<ClientsView />`, `<SettingsView />` wired into `App.tsx`.

- [ ] **Step 1: Write failing test `src/features/crm/__tests__/CrmAndSettings.test.tsx`**
  - Creating/editing a client displays their linked documents, uploaded files, and chats on `<ClientProfile />`, and clicking **«Создать документ»** launches template picker pre-bound to that client.
  - `<SettingsView />` switches theme (`light` / `dark` / `system`), toggles `reducedMotion`, configures OpenAI Base URL/Key/Model and `PracticeProvider` URL/Key, and saves lawyer/firm header requisites.
- [ ] **Step 2: Run `pnpm vitest run src/features/crm/__tests__/CrmAndSettings.test.tsx` to confirm failure**
- [ ] **Step 3: Implement `LawsView.tsx` (virtualized list via `@tanstack/react-virtual`, 12 codes tree + `PravoSyncTab.tsx` + manual act import), `PracticeView.tsx` (filters + right split panel with «Вставить ссылку в документ» / «Спросить у ИИ»), `ClientsView.tsx` / `ClientProfile.tsx`, and `SettingsView.tsx` (4 clean sections)**
- [ ] **Step 4: Run `pnpm tsc --noEmit && pnpm vitest run` and verify PASS**
- [ ] **Step 5: Update `PROGRESS.md` and commit (`feat(ui): build laws browser, court practice, client crm and settings`)**

---

### Task 12: End-to-End Integration, Visual QA & Build Verification

**Files:**
- Modify: `PROGRESS.md`
- Verify: entire workspace (`src/`, `src-tauri/`, `.github/workflows/build-windows.yml`)

- [ ] **Step 1: Run complete automated verification suite**
  Run: `cargo test --manifest-path src-tauri/Cargo.toml && pnpm tsc --noEmit && pnpm vitest run && pnpm build`
  Expected: All Rust unit tests, TS strict checks, Vitest UI tests, and Vite production bundle PASS with 0 errors.
- [ ] **Step 2: Audit strict invariants**
  - Verify zero `unwrap()` / `expect()` in non-test Rust files (`rg '\.(unwrap|expect)\(' src-tauri/src --glob '!*test*'`).
  - Verify zero non-Iconoir icon packages in `package.json` / `src/`.
  - Verify zero UI font-weights > 500 in `src/styles/` & UI components.
- [ ] **Step 3: Run Tauri desktop build & live end-to-end investor walkthrough**
  - Launch app (`pnpm tauri dev` or `pnpm tauri build`), verify: default AI Chat screen → create claim for demo client → open in Editor → `Ctrl+Click` on `п. 1 ст. 395 ГК РФ` → verify right panel highlight & «Практика» tab → calculate 259-ФЗ state duty & insert into header → export `.docx` & verify Cyrillic XML → toggle Light / Dark / System themes → collapse/expand sidebar (`Ctrl+B`) → open `Ctrl+K` palette.
- [ ] **Step 4: Mark all checkpoints `[x]` in `PROGRESS.md`, create `walkthrough.md` artifact with evidence, and commit (`chore: verify v1 build and complete walkthrough`)**
