# ИИ-Архив (Harvey Vault) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить в Legal раздел «ИИ-Архив» (иконка `Suitcase`) в минималистичной эстетике Harvey Vault с постраничным/поабзацным чанкингом и FTS5 в Rust, Vision OCR сканов через подключённый API, строго обоснованным чатом, Review Table, процессуальной хронологией и правой панелью «Оригинал документа» с подсветкой цитаты.

**Architecture:** Локальные таблицы SQLite (`vaults`, `vault_folders`, `vault_files`, `vault_chunks`, `vault_chunks_fts`, `vault_analyses`) + миграция `chat_threads(vault_id, vault_file_ids_json)`. В Rust (`src-tauri/src/core/vault/`) реализованы чанкинг, FTS5-поиск с русским стеммером, Vision OCR, адаптивный контекст (прямой до 25K знаков / строгий 3-инструментный агент свыше 25K) и короткие ID цитат (`[S1]` → `[[vault:file_id:chunk_id|label]]`). Фронтенд (`src/features/vault/`) воспроизводит воздушную таблицу файлов Harvey с меню `+ Создать ∨` и открывает `VaultSourcePeekPanel` справа по клику на любую цитату.

**Tech Stack:** Tauri v2, Rust (`rusqlite` FTS5, `lopdf`, `docx-rs`, `rust-stemmers`, `base64`, `reqwest`), React 19, TypeScript, Tailwind v4, Zustand, `iconoir-react` (`Suitcase` и др.), `pdfjs-dist` (локальный Vite worker без CDN), Vitest.

**Spec:** [docs/superpowers/specs/2026-12-23-ai-archive-vault-design.md](file:///Users/vitaliy/Downloads/Legal/docs/superpowers/specs/2026-12-23-ai-archive-vault-design.md)

## Global Constraints

- Дизайн-система Harvey.ai: токены `#FAFAF9`, `#0F0E0D`, `#F2F1F0`, `#CCCAC6`, `#8F8B85`, `#33312C`; веса шрифтов UI строго `400` и `500` (никаких `font-semibold`/`font-bold` в UI); скругления `0/4/8px`; ноль средних точек `·` во всём UI и Rust-текстах.
- Иконки: исключительно `iconoir-react` (`strokeWidth={1.5}`), иконка раздела в sidebar строго `Suitcase`, название строго «ИИ-Архив».
- Надёжность Rust: ноль `.unwrap()` / `.expect()` в продакшн-коде (только `Result<T, AppError>`).
- Протокол `GEMINI.md`: каждый новый файл/модуль ≤ 150 строк, 1–2 небольших файла за шаг, никаких `// TODO` и заглушек.
- Подтверждение удаления архивов и файлов через существующий `confirmDialog` с красной кнопкой «Удалить».
- Все офлайн-ресурсы (`pdfjs-dist` worker) собираются локально в Vite без внешних CDN.

## Review Focus

1. **PDF-скан без текстового слоя:** при импорте не должен падать ошибкой, обязан сохраняться с `ocr_status = 'needs_ocr'`, `page_count > 0` и позволять запустить OCR позже (покрыто в Task 2 + Task 3).
2. **Изоляция архивов и области чекбоксов:** `search_vault_chunks` и чат по архиву никогда не должны возвращать чанки из другого архива или неотмеченных файлов, а треды архива (`vault_id IS NOT NULL`) не должны попадать в общий список чатов sidebar (покрыто в Task 1 + Task 2 + Task 4).
3. **Защита от битых/опечатанных цитат LLM:** короткие маркеры `[S1]` и `[[S1|Метка]]` должны детерминированно преобразовываться в `[[vault:file_id:chunk_id|Метка]]`, а неизвестные номера `[S99]` — оставаться обычным текстом без падения UI (покрыто в Task 3 + Task 5).
4. **Чистка физических файлов на диске при каскадном удалении:** удаление файла или всего архива обязано удалять соответствующие файлы из `vault_files/<vault_id>/` без ошибок, даже если файл уже удалён вручную (покрыто в Task 2).
5. **Офлайн-режим (`local_demo`) и невалидный JSON от LLM в Review Table / Хронологии:** при отсутствии API-ключа чат/таблица/хронология должны давать рабочий локальный результат по FTS5/эвристике, а при обрезанном или обёрнутом в ```json ответе LLM парсер обязан аккуратно извлекать JSON без падения батча (покрыто в Task 4).

---

### Task 1: SQLite-схема «ИИ-Архива», `vault_chunks_fts` и безопасная миграция `chat_threads`

**Files:**
- Modify: `src-tauri/src/db/schema.rs`
- Modify: `src-tauri/src/db/schema_fts.rs`
- Modify: `src-tauri/src/db/mod.rs`
- Modify: `src-tauri/src/core/ai/history.rs`
- Test: `src-tauri/src/db/tests.rs`

**Interfaces:**
- Produces: SQLite tables `vaults`, `vault_folders`, `vault_files`, `vault_chunks`, `vault_chunks_fts` (triggers `ai`/`ad`/`au`), `vault_analyses`, columns `chat_threads.vault_id` & `chat_threads.vault_file_ids_json`.
- Updates: `list_chat_threads(db, client_id)` returns only `vault_id IS NULL`; new helper `list_vault_threads(db, vault_id)` returns threads for a vault.

- [ ] **Step 1: Write failing Rust DB migration & isolation tests in `src-tauri/src/db/tests.rs`**

Add `test_vault_schema_fts_and_thread_isolation`: opens in-memory `Database`, verifies all 5 vault tables + `vault_chunks_fts` exist, verifies `run_migrations()` is idempotent on repeat call, inserts a vault + file + chunk and checks FTS5 trigger finds it, inserts a main thread (`vault_id = NULL`) and a vault thread (`vault_id = 'v1'`) and asserts `list_chat_threads` returns only the main thread while `list_vault_threads` returns only `'v1'`.

- [ ] **Step 2: Run test to verify failure**

Run: `export PATH="$HOME/.cargo/bin:$PATH" && cargo test --manifest-path src-tauri/Cargo.toml test_vault_schema_fts_and_thread_isolation`
Expected: FAIL (missing tables / `list_vault_threads`).

- [ ] **Step 3: Add Vault SQL schema, FTS5 triggers, safe `ALTER TABLE` helper, and `list_vault_threads`**

- Append `vaults`, `vault_folders`, `vault_files`, `vault_chunks`, `vault_analyses` + indexes to `CORE_TABLES_SQL` in `src-tauri/src/db/schema.rs`.
- Append `vault_chunks_fts` + `vault_chunks_ai/ad/au` triggers to `FTS_SCHEMA_SQL` in `src-tauri/src/db/schema_fts.rs`.
- In `src-tauri/src/db/mod.rs::run_migrations`, inspect `PRAGMA table_info(chat_threads)` and add `vault_id TEXT REFERENCES vaults(id) ON DELETE CASCADE` and `vault_file_ids_json TEXT NOT NULL DEFAULT '[]'` if absent.
- In `src-tauri/src/core/ai/history.rs`, filter `list_chat_threads` with `vault_id IS NULL` and add `list_vault_threads(db: &Database, vault_id: &str)` + `create_vault_thread(db: &Database, vault_id: &str, title: &str, file_ids: &[String])`.

- [ ] **Step 4: Run Rust tests and verify PASS**

Run: `export PATH="$HOME/.cargo/bin:$PATH" && cargo test --manifest-path src-tauri/Cargo.toml`
Expected: ALL PASS.

---

### Task 2: Хранилище файлов, постраничный/поабзацный чанкер, автокатегории и FTS5-поиск

**Files:**
- Create: `src-tauri/src/core/vault/mod.rs`
- Create: `src-tauri/src/core/vault/types.rs`
- Create: `src-tauri/src/core/vault/chunker.rs`
- Create: `src-tauri/src/core/vault/storage.rs`
- Create: `src-tauri/src/core/vault/tests.rs`
- Modify: `src-tauri/src/core/mod.rs`

**Interfaces:**
- Consumes: `Database`, `stem_russian`, `parse_docx_to_tiptap`, `extract_plain_text_from_tiptap`, `AppError`.
- Produces:
  - Types: `VaultRecord`, `VaultFolderRecord`, `VaultFileRecord`, `VaultChunkRecord`, `VaultFileDetail`, `VaultSearchHit`, `VaultAnalysisRecord`.
  - `chunker::extract_file_chunks(path: &Path) -> Result<ExtractedVaultFile, AppError>` (detects scanned PDF → `needs_ocr`, images → `needs_ocr`, text PDF → page chunks, docx/txt/md → paragraph chunks ~1200 chars, auto `doc_category`).
  - `chunker::chunk_plain_text(text: &str, page_number: Option<i64>) -> Vec<DraftChunk>`.
  - `storage::list_vaults`, `upsert_vault`, `delete_vault` (cleans disk dir), `create_vault_folder`, `delete_vault_folder`, `import_vault_file`, `attach_legal_doc_to_vault`, `update_vault_file_meta` (`doc_category`, `folder_id`, `needs_review`, `review_note`), `delete_vault_file` (cleans disk file), `list_vault_contents`, `get_vault_file_detail`, `search_vault_chunks(db, vault_id, query, file_ids, limit)`.

- [ ] **Step 1: Write failing Rust tests in `src-tauri/src/core/vault/tests.rs`**

Cover:
1. `test_chunker_auto_category_and_paragraph_splits` (verifies `court_decision` / `expert_opinion` / `contract`, `location_label` = `"абз. ..."`, and ~1200-char splitting).
2. `test_scanned_pdf_and_image_marked_needs_ocr` (creates minimal empty-text PDF + `.png` bytes in temp dir → verifies `ocr_status == "needs_ocr"`, zero error).
3. `test_vault_fts_isolation_and_disk_cleanup` (two vaults, searches scoped by `vault_id` and subset `file_ids`, verifies zero cross-vault leaks, deletes file & vault and confirms physical disk files removed).

- [ ] **Step 2: Implement `types.rs`, `chunker.rs`, `storage.rs`, `mod.rs` (each ≤ 150 lines) and register `pub mod vault;` in `src-tauri/src/core/mod.rs`**

- [ ] **Step 3: Run Rust vault unit tests**

Run: `export PATH="$HOME/.cargo/bin:$PATH" && cargo test --manifest-path src-tauri/Cargo.toml core::vault`
Expected: ALL PASS.

---

### Task 3: Vision OCR-движок и резолвер коротких ссылок `[S1]` → `[[vault:...]]`

**Files:**
- Modify: `src-tauri/Cargo.toml` (add `base64 = "0.22"`)
- Create: `src-tauri/src/core/vault/citations.rs`
- Create: `src-tauri/src/core/vault/ocr.rs`
- Modify: `src-tauri/src/core/vault/tests.rs`

**Interfaces:**
- Consumes: `AiConfig`, `Database`, `chunker::chunk_plain_text`, `VaultChunkRecord`.
- Produces:
  - `citations::SourceRef { short_id: String, file_id: String, chunk_id: String, filename: String, location_label: String }`.
  - `citations::resolve_short_citations(text: &str, refs: &[SourceRef]) -> String` (maps `[[S1|Label]]` and `[S1]` → `[[vault:file_id:chunk_id|Label]]`, leaves unknown `[S99]` intact).
  - `ocr::OcrPageInput { page_number: i64, image_base64: String, mime: String }`.
  - `ocr::save_ocr_pages_to_db(db, file_id, page_texts: &[(i64, String)]) -> Result<VaultFileRecord, AppError>`.
  - `ocr::run_vision_ocr<F>(db, cfg, file_id, pages: Vec<OcrPageInput>, on_progress: F) -> Result<VaultFileRecord, AppError>` (for image files with empty `pages`, reads file from disk and encodes base64; requires non-`local_demo` API key).

- [ ] **Step 1: Write failing tests in `src-tauri/src/core/vault/tests.rs`**

Cover `test_resolve_short_citations_replaces_known_and_keeps_unknown` and `test_save_ocr_pages_updates_chunks_fts_and_status_done`.

- [ ] **Step 2: Implement `citations.rs` and `ocr.rs`, add `base64 = "0.22"` to `Cargo.toml`**

- [ ] **Step 3: Run Rust vault tests**

Run: `export PATH="$HOME/.cargo/bin:$PATH" && cargo test --manifest-path src-tauri/Cargo.toml core::vault`
Expected: ALL PASS.


---

### Task 4: Чат по архиву, Review Table, Хронология, Черновик документа и IPC-команды Tauri

**Files:**
- Create: `src-tauri/src/core/vault/chat.rs`
- Create: `src-tauri/src/core/vault/analysis.rs`
- Create: `src-tauri/src/core/vault/draft.rs`
- Create: `src-tauri/src/commands/vault.rs`
- Modify: `src-tauri/src/commands/mod.rs`
- Modify: `src-tauri/src/commands/chat.rs` (include `vaults` in `global_search`)
- Modify: `src-tauri/src/lib.rs` (register vault Tauri commands)
- Modify: `src-tauri/src/core/vault/tests.rs`

**Interfaces:**
- Consumes: `storage`, `citations`, `ocr`, `ai::openai_sse`, `ai::sse_parser`, `ai::history`, `commands::documents`.
- Produces (Tauri IPC commands):
  - `list_vaults`, `upsert_vault`, `delete_vault`
  - `list_vault_contents(vault_id)`, `create_vault_folder`, `delete_vault_folder`
  - `import_vault_files(vault_id, folder_id, paths)`, `attach_doc_to_vault(vault_id, folder_id, doc_id)`, `update_vault_file_meta`, `delete_vault_file`
  - `get_vault_file_detail(file_id)`, `read_vault_file_bytes(file_id)`, `ocr_vault_file_pages(file_id, pages)`
  - `list_vault_threads(vault_id)`, `send_vault_chat_message(vault_id, thread_id, file_ids, content)` (emits `vault:chat_stream` events)
  - `list_vault_analyses(vault_id)`, `run_vault_review_table(vault_id, analysis_id, title, file_ids, columns)` (emits `vault:analysis_progress`), `update_vault_analysis_payload(analysis_id, payload_json)`, `delete_vault_analysis(analysis_id)`
  - `run_vault_timeline(vault_id, title, file_ids)`
  - `draft_document_from_vault(vault_id, file_ids, doc_type, title, instruction)` → returns created `DocumentRecord`

- [ ] **Step 1: Write failing Rust tests in `src-tauri/src/core/vault/tests.rs`**

Cover:
1. `test_local_vault_chat_strictly_grounded_with_citations` (offline `local_demo` FTS5 search returns `[[vault:file_id:chunk_id|...]]` only from selected `file_ids` and says "В выбранных материалах архива сведений не найдено" for absent topics).
2. `test_review_table_json_extraction_fenced_and_offline_fallback` (tests parsing LLM JSON wrapped in ```json fences + resolving `source_ref: "S1"` + offline heuristic generation).
3. `test_timeline_extraction_and_chronological_sort` (extracts dates and sorts chronologically with valid `file_id`/`chunk_id`).

- [ ] **Step 2: Implement `chat.rs`, `analysis.rs`, `draft.rs`, `commands/vault.rs` (each ≤ 150 lines; split helpers if needed)**

- Adaptive context in `chat.rs`: if total chars across scoped chunks ≤ 25 000 → direct prompt with `[S1 | filename, location_label]` + zero external tools; if > 25 000 → strict 3-tool OpenAI/Gemini loop (`list_vault_files`, `search_vault_chunks`, `read_vault_chunk`) preserving `extra_content` (`thought_signature`) via existing `sse_parser.rs`.
- Register all commands in `src-tauri/src/commands/mod.rs` and `src-tauri/src/lib.rs`, plus return matching `vaults` in `commands::chat::global_search`.

- [ ] **Step 3: Run full Rust test suite**

Run: `export PATH="$HOME/.cargo/bin:$PATH" && cargo test --manifest-path src-tauri/Cargo.toml`
Expected: ALL PASS (zero warnings, zero `.unwrap()`/`.expect()` in prod code).

---

### Task 5: Фронтенд-типы, IPC-мост, Навигация Sidebar (`Suitcase`), `vaultPeek` и пилюли цитат архива

**Files:**
- Create: `src/types/vault.ts`
- Modify: `src/types/legal.ts`
- Modify: `src/lib/ipc.ts` (or create `src/lib/vaultIpc.ts` and re-export from `src/lib/ipc.ts` to keep files ≤ 150 lines)
- Modify: `src/store/useAppStore.ts`
- Modify: `src/components/layout/Sidebar.tsx`
- Modify: `src/components/layout/TopNavBar.tsx`
- Modify: `src/components/layout/AppShell.tsx`
- Modify: `src/features/chat/InlineCitationPill.tsx`
- Modify: `src/features/chat/CitationText.tsx`

**Interfaces:**
- Produces:
  - Types in `src/types/vault.ts`: `VaultDocCategory`, `VaultOcrStatus`, `VaultRecord`, `VaultFolderRecord`, `VaultFileRecord`, `VaultChunkRecord`, `VaultFileDetail`, `VaultContents`, `VaultPeekRef`, `ReviewColumn`, `ReviewCell`, `ReviewTablePayload`, `TimelineEvent`, `TimelinePayload`, `VaultAnalysisRecord`, `VaultSubView`.
  - `AppRoute` adds `"vault"`; `useAppStore` adds `activeVaultId`, `vaultSubView`, `activeVaultAnalysisId`, `activeVaultThreadId`, `vaultPeek`, `openVault(id)`, `openVaultSubView(...)`, `openVaultPeek(ref)` (clears `lawPeek`), `closeVaultPeek()`, and `openLawPeek` clears `vaultPeek`.
  - `Sidebar.tsx`: adds `{ route: "vault", label: "ИИ-Архив", Icon: Suitcase }` right after `Агент`.
  - `TopNavBar.tsx`: `vault: "ИИ-Архив"`.
  - `InlineCitationPill.tsx`: supports `kind: "vault"` (`label`, `vaultRef`, `onOpenVault`) with Iconoir `Page` icon + hover card.
  - `CitationText.tsx`: parses `[[vault:<fileId>:<chunkId>|<label>]]` before law/web links and invokes optional `onOpenVaultSource`.

- [ ] **Step 1: Add `src/types/vault.ts`, `src/lib/vaultIpc.ts`, and update `src/types/legal.ts` + `src/lib/ipc.ts`**

- [ ] **Step 2: Update `useAppStore.ts`, `Sidebar.tsx`, `TopNavBar.tsx`, `InlineCitationPill.tsx`, and `CitationText.tsx`**

- [ ] **Step 3: Run typecheck & existing frontend tests**

Run: `pnpm tsc --noEmit && pnpm vitest run`
Expected: ALL PASS (including `AppShell.test.tsx`).

---

### Task 6: Ядро интерфейса Harvey Vault — Список архивов, таблица файлов, папки, загрузка и PDF Vision OCR

**Files:**
- Modify: `package.json` (install `pdfjs-dist`)
- Create: `src/features/vault/vaultConstants.ts` (categories, Russian labels, muted Harvey dot colors, 3 RF legal Review Table presets)
- Create: `src/features/vault/pdfOcrClient.ts` (offline Vite worker `pdfjs-dist` page renderer → JPEG base64 batches, cap 30 pages/run)
- Create: `src/features/vault/VaultListView.tsx`
- Create: `src/features/vault/VaultFilesTable.tsx`
- Create: `src/features/vault/VaultModals.tsx` (Create/Edit Vault modal, Attach Legal Doc modal, Draft Document from Vault modal)
- Create: `src/features/vault/VaultWorkspaceView.tsx`
- Create: `src/features/vault/VaultView.tsx`

**Interfaces:**
- Consumes: `ipc` vault methods, `useAppStore`, `confirmDialog`, `toast`, `pdfOcrClient::runVaultFileOcr`.
- Produces: Complete Harvey Vault UI matching the reference screenshot:
  - `← ИИ-Архив > Название` breadcrumbs, serif title (`font-serif`), `Suitcase` icon + `N файлов  X.X МБ` (zero middots `·`).
  - Top-right `Загрузить` (disk dialog + attach Legal doc) and primary black `+ Создать ∨` dropdown (`Новый чат по архиву`, `Новая Review Table`, `Процессуальная хронология`, `Создать документ`).
  - Clean full-width `VaultFilesTable` (`[☐] Название | Тип документа | Проверка | Обновлён`), folders, drag-and-drop overlay, filter «Только на проверке», inline category select, `⚑` review toggle, `OCR` button on `needs_ocr` files with progress badge.

- [ ] **Step 1: Install `pdfjs-dist` (`pnpm add pdfjs-dist`) and implement `vaultConstants.ts` + `pdfOcrClient.ts`**

- [ ] **Step 2: Implement `VaultListView.tsx`, `VaultFilesTable.tsx`, `VaultModals.tsx`, `VaultWorkspaceView.tsx`, `VaultView.tsx` (each ≤ 150 lines)**

- [ ] **Step 3: Wire `VaultView` into `AppShell.tsx` and run `pnpm tsc --noEmit && pnpm build`**

Expected: Clean build (verify `pdf.worker` bundles locally with zero CDN references).


---

### Task 7: Чат по архиву, Review Table, Процессуальная хронология, список результатов и панель «Оригинал документа»

**Files:**
- Create: `src/features/vault/VaultSourcePeekPanel.tsx`
- Create: `src/features/vault/VaultResultsList.tsx`
- Create: `src/features/vault/VaultChatView.tsx`
- Create: `src/features/vault/VaultReviewTableView.tsx`
- Create: `src/features/vault/VaultTimelineView.tsx`
- Create: `src/features/vault/vaultExport.ts` (CSV export + TipTap JSON builder for opening Review Table / Timeline as a Legal editor document)
- Modify: `src/features/vault/VaultView.tsx`
- Modify: `src/components/layout/AppShell.tsx` (mount `<VaultSourcePeekPanel />` next to `<LawPeekPanel />`)
- Modify: `src/components/command/CommandPalette.tsx` (show matching Vault spaces in `Ctrl+K`)

**Interfaces:**
- Consumes: `useAppStore.vaultPeek`, `ipc` vault analysis & chat commands, `CitationText`, `InlineCitationPill`, `ReasoningTrace`, `confirmDialog`, `toast`.
- Produces:
  - `VaultSourcePeekPanel`: slide-over right panel (`380px`, matches `LawPeekPanel` geometry), fetches `ipc.getVaultFileDetail(fileId)`, auto-scrolls to `chunkId`, highlights matching `quote` inside chunk text with `--highlight-clause`, 1-click toggle `⚑ На проверку` + editable `review_note` (saved via `ipc.updateVaultFileMeta`), button `Копировать цитату`.
  - `VaultChatView`: grounded chat scoped to `fileIds`, streams `vault:chat_stream` (`delta`, `reasoning`, `tool_call`, `done`), renders `ReasoningTrace` + `CitationText` with `onOpenVaultSource={openVaultPeek}`.
  - `VaultReviewTableView`: full-width sticky-left-column table, 3 RF legal presets (`Судебные решения`, `Проверка договоров`, `Оценка доказательств`), add/remove custom columns, run analysis with live progress (`Обработано X из Y`), click-to-edit cell text, inline clickable citation pill per cell → opens `VaultSourcePeekPanel`, per-row `⚑` flag toggle, export `.csv` + «Открыть в редакторе Legal».
  - `VaultTimelineView`: chronological vertical timeline with dates, event title, doc badge, summary, clickable source citation pill, and «Открыть в редакторе Legal».
  - `VaultResultsList`: clean list of saved chats, Review Tables, and Timelines inside the archive (tab `Результаты анализа`) with open & confirm-delete actions.

- [ ] **Step 1: Implement `VaultSourcePeekPanel.tsx` and mount it in `AppShell.tsx`**

- [ ] **Step 2: Implement `vaultExport.ts`, `VaultResultsList.tsx`, `VaultChatView.tsx`, `VaultReviewTableView.tsx`, and `VaultTimelineView.tsx` (each ≤ 150 lines)**

- [ ] **Step 3: Connect sub-views in `VaultView.tsx` and `CommandPalette.tsx`, then run `pnpm tsc --noEmit && pnpm build`**

Expected: Clean TypeScript check and Vite production build.

---

### Task 8: Тесты UI (Vitest), полный аудит инвариантов, релиз `v0.6.0` и Windows CI

**Files:**
- Create: `src/features/vault/__tests__/VaultWorkspace.test.tsx`
- Modify: `package.json` (`0.5.1` → `0.6.0`)
- Modify: `src-tauri/tauri.conf.json` (`0.5.1` → `0.6.0`)
- Modify: `src-tauri/Cargo.toml` (`0.5.1` → `0.6.0`)
- Modify: `PROGRESS.md` (add & check off stages `A1–A8` for `v0.6.0`)
- Modify: `walkthrough.md` (document `v0.6.0` ИИ-Архив release)

**Interfaces:**
- Verifies all UI flows & edge cases from Spec and Review Focus.

- [ ] **Step 1: Write Vitest tests in `src/features/vault/__tests__/VaultWorkspace.test.tsx`**

Test cases:
1. Sidebar displays «ИИ-Архив» with `Suitcase` icon and navigates to `VaultListView` → clicking a vault opens Harvey-style `VaultWorkspaceView` with breadcrumbs, file table, category pill, `OCR` badge on scanned file, and `+ Создать ∨` dropdown (4 actions).
2. Clicking a vault citation pill `[[vault:f-1:c-2|Решение АС, стр. 4]]` rendered by `CitationText` opens `VaultSourcePeekPanel`, highlights the cited chunk (`data-highlighted="true"`), and toggles `⚑ На проверку` via `ipc.updateVaultFileMeta`.
3. `VaultReviewTableView` renders preset columns + cells with source citation pills, supports editing a cell, and exports to editor via `ipc.saveDocument`.
4. Deleting a vault or file opens `confirmDialog` with red «Удалить» button before calling `ipc.deleteVault` / `ipc.deleteVaultFile`.

- [ ] **Step 2: Bump version to `0.6.0` in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`**

- [ ] **Step 3: Run full verification suite & static invariant audit**

Run:
```bash
export PATH="$HOME/.cargo/bin:$PATH"
pnpm tsc --noEmit && pnpm vitest run && pnpm build && cargo test --manifest-path src-tauri/Cargo.toml
```
Plus invariant audit confirming `AUDIT_ISSUES: 0` (zero prod Rust `.unwrap()`/`.expect()`, zero middots `·`, zero UI weights > `500`, exclusively `iconoir-react`).

- [ ] **Step 4: Update `PROGRESS.md` and `walkthrough.md`, commit cleanly on `main`, push to GitHub, and verify Windows CI run starts**
