# Unified AI Core, Multi-Provider Adapters & Hybrid Web Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Legal's fragmented 5-way duplicated AI implementation with a single modular Rust AI Core (`ProviderAdapter` + `AgentOrchestrator`), native OpenAI-compat / Anthropic / Gemini SSE / Sber GigaChat OAuth2 adapters, hybrid web search + webpage reader, enforced 4-toggle `ToolPolicy`, real Deep Research, cancellation (Stop), and full UI/Settings wiring while preserving existing document creation & editing.

**Architecture:** All AI calls (Main Chat, Editor `DocAiPanel`, Vault Chat, Review Table, Timeline, Vault Draft, Vision OCR) route through one canonical IR (`CanonicalMessage`, `CanonicalPart`, `ToolSpec`) and four native streaming provider adapters in `src-tauri/src/core/ai/providers/`. One `AgentOrchestrator` handles multi-round tool loops, `ToolPolicy` enforcement, Deep Research budget, and `CancellationRegistry`, while `core/tools` gains hybrid web search, `fetch_webpage`, `search_pravo_live`, `check_citations`, and client-scoped `search_vaults`.

**Tech Stack:** Tauri v2, Rust 2021 (`reqwest` with `rustls-tls` + `rustls-tls-native-roots` + `multipart`, `tokio`, `rusqlite` SQLite WAL + FTS5, `serde_json`, `regex`, `base64`), React 19, TypeScript strict, Tailwind CSS v4, `iconoir-react`, Vitest.

**Spec:** [docs/superpowers/specs/2026-12-23-ai-core-providers-design.md](../specs/2026-12-23-ai-core-providers-design.md)

## Global Constraints

- **Anti-Timeout & Modularity (`GEMINI.md`):** Target 80–150 lines per module; never write >150 lines in a single `write_file` call; max 1–2 files per turn; zero `// TODO` or stubs.
- **Rust Reliability:** Zero `unwrap()` or `expect()` in production Rust code (`src-tauri/src/` outside `#[cfg(test)]`); return `Result<T, AppError>` everywhere.
- **Harvey.ai Design System:** Strict warm monochrome tokens (`#FAFAF9`, `#0F0E0D`, `#F2F1F0`, `#CCCAC6`, `#8F8B85`, `#33312C`), UI font weights strictly `400` and `500`, radii `0/4/8px`, icons exclusively from `iconoir-react` (`strokeWidth={1.5}`).
- **Windows Lightweight Target:** Pure Rust HTTP/SSE (no Node/Python sidecars), preserving <25 MB installer and 80–150 MB RAM.
- **Backward Compatibility:** Existing SQLite `settings` JSON (`mode: "openai" | "local_demo"`) and existing `create_document` / `update_document` / `DocAiPanel` flows must keep working without breaking.
- **Branch:** All work and commits happen on branch `feat/ai-core-providers`.

## Review Focus

1. **Legacy v0.6.3 `settings` JSON upgrade:** Existing DB rows lacking `provider`, `web_search`, `saved_profiles`, or `gigachat_scope` must deserialize cleanly and infer `Gemini` / `Anthropic` / `GigaChat` / `OpenAiCompat` from `mode` + `base_url` without losing the saved API key → pinned in **Task 1**.
2. **GigaChat `function_call.arguments` object-vs-string & expired OAuth 401 refresh:** GigaChat may return `arguments` as a JSON object instead of a string and expire a cached token early; adapter must handle both formats and refresh the OAuth token once on HTTP 401 → pinned in **Task 5**.
3. **DuckDuckGo HTTP 202 anti-bot page & `fetch_webpage` SSRF:** `web_search` must treat HTTP `!= 200` and `anomaly-modal`/captcha HTML as failure (never silent empty success) and fall back; `fetch_webpage` must block `localhost`, loopback, link-local (`169.254.*`), and RFC1918 private IPs → pinned in **Task 6**.
4. **Intermediate preamble text before tool calls:** Round-1 text emitted alongside a tool call must not glue onto Round-2's final answer or cause abrupt jumps on `Done` (emits `ResetDelta` / routes to `Reasoning`) → pinned in **Task 7 & Task 9**.
5. **Disabled source toggles & mid-stream cancellation:** Disabled tools must be stripped from schemas AND rejected at execution if hallucinated by the LLM; cancelling via `cancel_chat_stream` must abort in-flight HTTP/tool loops cleanly without persisting corrupted partial messages → pinned in **Task 6, Task 7 & Task 9**.

---

## Task 1: Canonical AI Types, Extended `AiConfig`, Cancellation & SQLite `reasoning` Migration

**Files:**
- Modify: `src-tauri/Cargo.toml` (add `rustls-tls-native-roots`, `multipart` to `reqwest`)
- Modify: `src-tauri/src/core/error.rs` (add `AppError::Cancelled(String)`)
- Modify: `src-tauri/src/db/mod.rs` (add idempotent `ensure_chat_message_reasoning_column`)
- Create: `src-tauri/src/core/ai/config.rs` (`ProviderKind`, `WebSearchProvider`, `WebSearchConfig`, `SavedProviderProfile`, `AiConfig` with `resolve_provider()` & `is_api_enabled()`)
- Create: `src-tauri/src/core/ai/types.rs` (`CanonicalRole`, `CanonicalPart`, `CanonicalMessage`, `ToolSpec`, `ProviderRequest`, `ProviderResponse`, `ProviderStreamEvent`)
- Create: `src-tauri/src/core/ai/cancel.rs` (`CancellationRegistry`, `CancelGuard`, `CancelRx`)
- Modify: `src-tauri/src/core/ai/history.rs` (add `reasoning: String` field to `ChatMessageRecord`, persist & load it)
- Modify: `src-tauri/src/core/ai/mod.rs` (re-export new modules; extend `ChatContext` with `use_codes`, `use_practice`, `use_files`, `use_web` [alias `allow_web_search`], `request_id`; extend `StreamEventPayload` with `request_id: Option<String>` and `ResetDelta` variant; add `reasoning: String` to `AssistantTurn`)
- Modify: `src-tauri/src/commands/mod.rs` & `src-tauri/src/lib.rs` (add `cancel: CancellationRegistry` to `AppState`)
- Test: `src-tauri/src/core/ai/tests_config.rs`

**Interfaces:**
- Produces:
  - `AppError::Cancelled(String)`
  - `ProviderKind::{LocalDemo, OpenAiCompat, Anthropic, Gemini, GigaChat}`
  - `WebSearchConfig { mode: WebSearchProvider, api_key: String, yandex_folder_id: String, fallback_to_builtin: bool }`
  - `AiConfig::resolve_provider(&self) -> ProviderKind`
  - `AiConfig::is_api_enabled(&self) -> bool`
  - `CanonicalMessage`, `CanonicalPart`, `ToolSpec`, `ProviderRequest`, `ProviderResponse`, `ProviderStreamEvent`
  - `CancellationRegistry::{register(&self, id: &str) -> (CancelGuard, CancelRx), cancel(&self, id: &str) -> bool}`
  - `save_chat_message_with_reasoning(db, thread_id, role, content, reasoning, tool_calls, linked_doc_id)`

- [ ] **Step 1: Write failing tests in `src-tauri/src/core/ai/tests_config.rs`**
  - `test_legacy_ai_config_deserialization_and_provider_inference`: parses `{ "mode": "openai", "base_url": "https://generativelanguage.googleapis.com/v1beta/openai", "api_key": "k", "model": "gemini-2.5-flash" }` → `resolve_provider() == ProviderKind::Gemini`; parses Anthropic/GigaChat/OpenAI URLs; parses `mode: "local_demo"` → `LocalDemo`; verifies `web_search.fallback_to_builtin == true` default.
  - `test_chat_context_backward_compat_defaults`: `{ "allow_web_search": true }` sets `use_web == true`, `use_codes == true`, `use_practice == true`, `use_files == true`; explicit `{ "use_codes": false, "use_web": false }` respected.
  - `test_reasoning_persisted_in_sqlite`: `save_chat_message_with_reasoning` saves non-empty `reasoning` and `load_thread_messages` returns it.
  - `test_cancellation_registry_triggers_and_cleans_up`: registering `req-1`, calling `cancel("req-1")` returns `true` and sets `rx` to `true`; dropping `CancelGuard` removes entry so subsequent `cancel("req-1")` returns `false`.
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml tests_config` and verify it fails**
- [ ] **Step 3: Implement `Cargo.toml`, `error.rs`, `db/mod.rs`, `config.rs`, `types.rs`, `cancel.rs`, `history.rs`, `ai/mod.rs`, `commands/mod.rs`, `lib.rs`** (each new file <=140 lines)
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml`** — Expected: all existing + 4 new tests PASS.
- [ ] **Step 5: Commit** (`feat(ai): canonical IR types, extended AiConfig migration, cancellation & reasoning persistence`).

---

## Task 2: Shared Provider HTTP/Retry Layer & `openai_compat` Adapter

**Files:**
- Create: `src-tauri/src/core/ai/providers/http.rs` (`build_provider_http_client`, `map_provider_http_error`, `is_permanent_zero_quota`, `parse_retry_after_secs`, `sleep_or_cancel`)
- Create: `src-tauri/src/core/ai/providers/openai_compat.rs` (`stream_round`, `complete_once`, `test_connection` over `CanonicalMessage` / `ToolSpec`)
- Create: `src-tauri/src/core/ai/providers/mod.rs` (dispatch enum/functions: `stream_provider_round`, `complete_provider_once`, `test_provider_connection`)
- Test: `src-tauri/src/core/ai/tests_providers.rs`

**Interfaces:**
- Consumes: `AiConfig`, `ProviderRequest`, `ProviderResponse`, `ProviderStreamEvent`, `CancelRx`, `SseAccumulator` (from `sse_parser.rs`)
- Produces:
  - `providers::stream_provider_round(cfg, req, cancel_rx, emit) -> Result<ProviderResponse, AppError>`
  - `providers::complete_provider_once(cfg, req, cancel_rx) -> Result<ProviderResponse, AppError>`
  - `providers::test_provider_connection(cfg) -> Result<String, AppError>`

- [ ] **Step 1: Write failing tests in `src-tauri/src/core/ai/tests_providers.rs`**
  - `test_openai_compat_sse_text_think_and_parallel_tools`: mock `TcpListener` streams `<think>` + `reasoning_content` + 2 parallel tool calls without `index` + `extra_content`; asserts `ProviderResponse.parts` has `Thinking`, `Text`, and 2 `ToolCall`s with preserved `provider_meta`.
  - `test_openai_compat_400_non_stream_fallback_and_429_retry`: first request returns 429 (`Retry-After: 1`), second returns 400 on `stream: true`, fallback `stream: false` returns JSON answer → succeeds.
  - `test_openai_compat_vision_and_test_connection_fallback`: verifies `ImageBase64` serializes to `image_url` data URI, and `test_provider_connection` succeeds on `/models` 200 AND falls back cleanly when `/models` returns 404.
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml tests_providers` — verify fail**
- [ ] **Step 3: Implement `providers/http.rs`, `providers/openai_compat.rs`, `providers/mod.rs`**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml tests_providers` — Expected: PASS**
- [ ] **Step 5: Commit** (`feat(ai): shared provider HTTP/retry core and OpenAI-compatible adapter`).

---

## Task 3: Native Anthropic Messages Adapter (`anthropic.rs`)

**Files:**
- Create: `src-tauri/src/core/ai/providers/anthropic.rs` (`stream_round`, `complete_once`, `test_connection`, `is_thinking_capable_claude`)
- Create: `src-tauri/src/core/ai/providers/anthropic_sse.rs` (streaming SSE state machine for `content_block_start`, `content_block_delta` [`text_delta`, `thinking_delta`, `signature_delta`, `input_json_delta`], `content_block_stop`)
- Modify: `src-tauri/src/core/ai/providers/mod.rs` (route `ProviderKind::Anthropic`)
- Test: append to `src-tauri/src/core/ai/tests_providers.rs`

**Interfaces:**
- Consumes: `http.rs`, `ProviderRequest` (incl. `enable_thinking: bool`), `CanonicalMessage`, `CanonicalPart`, `ToolSpec`
- Produces: `anthropic::{stream_round, complete_once, test_connection}` wired into `providers::*`

- [ ] **Step 1: Write failing tests in `tests_providers.rs`**
  - `test_anthropic_sse_thinking_signature_and_tool_use`: mock `TcpListener` asserts headers `x-api-key: sk-ant-test` and `anthropic-version: 2023-06-01`, `tools[].input_schema`, streams `thinking` + `signature_delta` + `tool_use` with chunked `input_json_delta` → asserts `Thinking { text, signature: Some("sig-1") }` and parsed `ToolCall`.
  - `test_anthropic_next_turn_preserves_thinking_signature_and_tool_result`: builds follow-up request containing previous `Thinking(sig)` + `ToolCall` + `ToolResult` → asserts outgoing JSON preserves `thinking` block with `"signature"` and maps `ToolResult` into `role: "user"` `content[].type == "tool_result"`.
  - `test_anthropic_deep_research_thinking_and_400_fallback`: when `enable_thinking: true` on `claude-sonnet-4-20250514`, sends `"thinking": {"type":"enabled","budget_tokens":4096}` without `"temperature"`; when server returns HTTP 400 rejecting `thinking`, retries once without `thinking` and succeeds.
  - `test_anthropic_vision_and_test_connection`: verifies `ImageBase64` maps to `{"type":"image","source":{"type":"base64",...}}` and `test_provider_connection` hits `GET /models` with `x-api-key` + `anthropic-version`.
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml test_anthropic` — verify fail**
- [ ] **Step 3: Implement `anthropic_sse.rs`, `anthropic.rs`, wire in `providers/mod.rs`**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml test_anthropic` — Expected: PASS**
- [ ] **Step 5: Commit** (`feat(ai): native Anthropic Messages SSE adapter with tool_use, thinking and vision`).

---

## Task 4: Native Streaming Google Gemini Adapter (`gemini.rs`)

**Files:**
- Create: `src-tauri/src/core/ai/providers/gemini.rs` (`stream_round`, `complete_once`, `test_connection`, `convert_tools_to_gemini`)
- Modify: `src-tauri/src/core/ai/providers/mod.rs` (route `ProviderKind::Gemini`)
- Test: append to `src-tauri/src/core/ai/tests_providers.rs`

**Interfaces:**
- Consumes: `http.rs`, `ProviderRequest`, `CanonicalMessage`, `CanonicalPart`, `ToolSpec`
- Produces: `gemini::{stream_round, complete_once, test_connection, convert_tools_to_gemini}` wired into `providers::*`

- [ ] **Step 1: Write failing tests in `tests_providers.rs`**
  - `test_gemini_sse_streaming_and_thought_signature_roundtrip`: mock `TcpListener` serves `:streamGenerateContent?alt=sse` with `thought: true` chunk, `functionCall` + `thoughtSignature: "sig_xyz"`, asserts live `ThinkingDelta` emitted, `ToolCall.provider_meta` carries `"thoughtSignature": "sig_xyz"`, and second round echoes `thoughtSignature` verbatim alongside `functionResponse`.
  - `test_gemini_schema_uppercase_vision_inline_data_and_test_connection`: asserts `OBJECT`/`ARRAY` + `items` + omitted empty `required`, `ImageBase64` → `inlineData`, and `test_provider_connection` checks `GET .../v1beta/models` with `x-goog-api-key`.
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml test_gemini_` — verify fail**
- [ ] **Step 3: Implement `providers/gemini.rs`, wire in `providers/mod.rs`**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml test_gemini_` — Expected: PASS**
- [ ] **Step 5: Commit** (`feat(ai): native streaming Gemini SSE adapter with thoughtSignature & vision`).

---

## Task 5: Native Sber GigaChat Adapter (`gigachat.rs` — OAuth2, `functions`/`tools`, TLS, Vision)

**Files:**
- Create: `src-tauri/src/core/ai/providers/gigachat_auth.rs` (OAuth2 token cache keyed by `(oauth_url, scope, auth_hash)`, `RqUID` UUIDv4, 60s expiry margin, `invalidate_token`, direct Bearer bypass when `oauth_url` is empty)
- Create: `src-tauri/src/core/ai/providers/gigachat.rs` (`stream_round`, `complete_once`, `test_connection`, `functions` + `function_call: "auto"`, parses BOTH `function_call` [object or string `arguments`] and `tool_calls` array, maps `ToolResult` to `role: "function"` or `role: "tool"`, `/files` multipart upload for Vision OCR, 401 token invalidation + single retry)
- Modify: `src-tauri/src/core/ai/providers/mod.rs` (route `ProviderKind::GigaChat`)
- Test: create `src-tauri/src/core/ai/tests_gigachat.rs`

**Interfaces:**
- Consumes: `http.rs` (with `allow_insecure_tls`), `AiConfig::{gigachat_scope, gigachat_oauth_url, allow_insecure_tls}`
- Produces: `gigachat::{stream_round, complete_once, test_connection}` wired into `providers::*`

- [ ] **Step 1: Write failing tests in `tests_gigachat.rs`**
  - `test_gigachat_oauth_cache_and_401_refresh`: mock OAuth + API `TcpListener` asserts `Authorization: Basic ...`, `RqUID` header, `scope=GIGACHAT_API_PERS`; caches token across 2 calls; when API returns HTTP 401 on stale token, invalidates cache, fetches fresh token, retries once and succeeds.
  - `test_gigachat_function_call_object_and_string_arguments_plus_tool_calls`: verifies SSE/JSON `function_call` with raw JSON object `arguments: {"query":"395"}` AND JSON string `arguments: "{\"query\":\"395\"}"` AND standard `tool_calls` array (GigaChat 4 / proxy); verifies `ToolResult` encodes as `role: "function"` when originated from `function_call` and `role: "tool"` when from `tool_calls`.
  - `test_gigachat_vision_files_upload_and_test_connection`: verifies `ImageBase64` uploads to `POST /files` and attaches `attachments: [file_id]`, and `test_provider_connection` returns model count from `GET /models`.
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml tests_gigachat` — verify fail**
- [ ] **Step 3: Implement `gigachat_auth.rs`, `gigachat.rs`, wire in `providers/mod.rs`**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml tests_gigachat` — Expected: PASS**
- [ ] **Step 5: Commit** (`feat(ai): native Sber GigaChat OAuth2 adapter with functions/tools, TLS & vision`).

---

## Task 6: `ToolPolicy`, Hybrid Web Search, Safe `fetch_webpage` & Legal Tool Suite

**Files:**
- Create: `src-tauri/src/core/tools/policy.rs` (`ToolPolicy::from_context(&ChatContext)`, `is_tool_allowed(&self, name: &str) -> bool`, `disabled_reason(&self, name: &str) -> String`)
- Create: `src-tauri/src/core/tools/web_search_apis.rs` (Tavily, Serper, Brave, Yandex Search API v2 + base64 XML parser + `WebSearchItem` / `WebSearchResponse`)
- Rewrite: `src-tauri/src/core/tools/web_search.rs` (hybrid dispatcher `run_hybrid_web_search(cfg: &WebSearchConfig, query: &str, limit: usize, deep: bool, strict_test: bool)` + builtin chain: `pravo.gov.ru` API for legal queries + DDG Lite/HTML with strict HTTP 200 & anti-bot marker check + Wikipedia RU JSON API + `run_search_pravo_live`; keeps backward-compat `run_web_search(query, limit)` wrapper)
- Create: `src-tauri/src/core/tools/web_fetch.rs` (`run_fetch_webpage(url: &str, max_chars: usize)` with URL & SSRF private/loopback IP guard, 2 MB cap, HTML→clean text extractor)
- Modify: `src-tauri/src/core/tools/read_laws.rs` (add `tool_check_citations`)
- Modify: `src-tauri/src/core/tools/read_workspace.rs` (add `tool_search_vaults(db, args, scoped_client_id: Option<&str>)` with strict `vaults.client_id` isolation when client selected, emitting `[[vault:file_id:chunk_id|filename, location]]` cite tokens)
- Modify: `src-tauri/src/core/tools/schemas.rs` (`tool_specs_for_policy(policy: &ToolPolicy) -> Vec<ToolSpec>`, adding `fetch_webpage`, `search_pravo_live`, `check_citations`, `search_vaults`)
- Modify: `src-tauri/src/core/tools/executor.rs` (`execute_tool_with_policy(db, policy, ctx, web_cfg, name, args)` async unified dispatcher enforcing `ToolPolicy`, keeping sync `execute_tool` for direct/legacy callers)
- Modify: `src-tauri/src/core/tools/mod.rs`
- Test: create `src-tauri/src/core/tools/tests_web.rs`

**Interfaces:**
- Consumes: `ChatContext`, `WebSearchConfig`, `pravo_client::parse_pravo_response`, `citations::check_citations`, `vault::storage::search_vault_chunks`
- Produces:
  - `ToolPolicy`, `tool_specs_for_policy(&ToolPolicy) -> Vec<ToolSpec>`
  - `execute_tool_with_policy(db, policy, ctx, web_cfg, name, args) -> Result<Value, AppError>`
  - `run_hybrid_web_search(cfg, query, limit, deep, strict_test) -> Result<Value, AppError>`
  - `run_fetch_webpage(url, max_chars) -> Result<Value, AppError>`

- [ ] **Step 1: Write failing tests in `src-tauri/src/core/tools/tests_web.rs`**
  - `test_ddg_http_202_and_anomaly_html_rejected_not_empty_ok`: verifies `parse_ddg_response(202, ...)` and `parse_ddg_response(200, "...anomaly-modal...")` return `Err`, never `Ok([])`.
  - `test_external_search_api_parsers_tavily_serper_brave_yandex`: verifies JSON/base64-XML parsing for all 4 APIs and `fallback_to_builtin` vs `strict_test: true`.
  - `test_fetch_webpage_ssrf_blocks_private_and_cleans_html`: blocks `http://127.0.0.1/x`, `http://localhost:8080`, `http://169.254.169.254/`, `http://10.0.0.5/`, `file:///etc/passwd`; against local test extractor helper strips `<script>`/`<style>`/`<nav>` and decodes `&laquo;`/`&#39;`.
  - `test_tool_policy_filters_schemas_and_blocks_disabled_calls`: disabling `use_codes`, `use_practice`, `use_files`, `use_web` individually omits exact tools from `tool_specs_for_policy` AND causes `execute_tool_with_policy` to return `AppError::Validation` naming the disabled source.
  - `test_search_vaults_enforces_client_isolation_and_emits_vault_tokens`: creates Vault A (Client 1) and Vault B (Client 2); when `ctx.client_id = Some(Client 1)`, `search_vaults` returns ONLY Vault A hits with `[[vault:...]]`; when `ctx.client_id = None`, returns hits from both.
  - `test_check_citations_tool_returns_statuses`: verifies `check_citations` tool returns Active / NotFound statuses via Tool Bus.
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml tests_web` — verify fail**
- [ ] **Step 3: Implement `policy.rs`, `web_search_apis.rs`, `web_search.rs`, `web_fetch.rs`, `read_laws.rs`, `read_workspace.rs`, `schemas.rs`, `executor.rs`, `tools/mod.rs`**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml tests_web` — Expected: PASS**
- [ ] **Step 5: Commit** (`feat(tools): ToolPolicy, hybrid web search, fetch_webpage, search_pravo_live, check_citations & scoped search_vaults`).

---

## Task 7: Unified `AgentOrchestrator`, Deep Research, Local Policy Compliance & Vault/OCR Migration

**Files:**
- Create: `src-tauri/src/core/ai/prompts.rs` (`build_main_system_prompt(&ToolPolicy, deep_research, has_active_doc)`, `FINAL_SYNTHESIS_NUDGE`, `build_context_note` with 24,000-char active doc limit & `ToolPolicy`-filtered attachments)
- Create: `src-tauri/src/core/ai/orchestrator.rs` (`run_agent_chat`, `run_vault_agent_chat`, `complete_text`, `complete_vision` — single loop handling streaming, `ResetDelta` / intermediate preamble→reasoning routing, `ToolPolicy` enforcement, 8/14 rounds for normal/deep research, `CancelRx` abort, synthesis nudge, SQLite save with `reasoning`)
- Modify: `src-tauri/src/core/ai/local_agent.rs` & `local_deep.rs` (`run_local_agent_async` obeying `ToolPolicy` — skipping disabled codes/practice/files and running `run_hybrid_web_search` when `use_web == true`)
- Modify: `src-tauri/src/core/vault/chat.rs`, `analysis_llm.rs`, `ocr.rs` (delegate 100% to `orchestrator::{run_vault_agent_chat, complete_text, complete_vision}` — remove all duplicated HTTP/OpenAI/Gemini loops!)
- Modify: `src-tauri/src/commands/chat.rs`, `src-tauri/src/commands/settings.rs`, `src-tauri/src/commands/vault.rs` (add `#[serde(default)] pub request_id: Option<String>` to `SendVaultChatRequest`), `src-tauri/src/lib.rs` (register `cancel_chat_stream` and `test_web_search` Tauri commands; route `test_ai_connection` through `providers::test_provider_connection`; check `settings.ai.is_api_enabled()` everywhere instead of `mode == "openai"`)
- Remove or reduce to thin compat shims: `src-tauri/src/core/ai/openai_sse.rs`, `src-tauri/src/core/ai/gemini_native.rs` (migrate any remaining legacy tests cleanly)
- Test: create `src-tauri/src/core/ai/tests_orchestrator.rs`

**Interfaces:**
- Consumes: `providers::*`, `ToolPolicy`, `execute_tool_with_policy`, `CancellationRegistry`
- Produces:
  - Tauri commands: `cancel_chat_stream(request_id: String) -> Result<bool, AppError>`, `test_web_search(config: WebSearchConfig, query: Option<String>) -> Result<Value, AppError>`
  - `orchestrator::{run_agent_chat, run_vault_agent_chat, complete_text, complete_vision}`

- [ ] **Step 1: Write failing tests in `src-tauri/src/core/ai/tests_orchestrator.rs`**
  - `test_orchestrator_preamble_before_tool_resets_delta_and_saves_reasoning`: Round 1 streams preamble `"Ищу..."` + tool call; Round 2 streams `"Итоговый ответ."` → asserts `ResetDelta` emitted, `turn.content == "Итоговый ответ."`, `turn.reasoning` saved to SQLite.
  - `test_orchestrator_rejects_hallucinated_disabled_tool_gracefully`: `use_codes: false`, mock LLM calls `search_laws` → tool trace shows `ok: false` with disabled reason, orchestrator continues to final answer without crashing.
  - `test_orchestrator_cancel_aborts_cleanly_without_orphan_thread`: triggers `CancellationRegistry::cancel(req_id)` mid-run → returns `Err(AppError::Cancelled(_))`, zero partial threads/messages created.
  - `test_vault_analysis_and_ocr_work_with_anthropic_adapter`: runs `complete_text` and `complete_vision` against mock Anthropic `TcpListener` → confirms Vault Review Table/OCR no longer hardcode OpenAI `/chat/completions`.
  - `test_local_agent_respects_disabled_sources`: with `use_codes: false, use_practice: false, use_files: false, use_web: false`, `run_local_agent_async` executes 0 disabled tools and politely tells user to enable at least one source.
- [ ] **Step 2: Run `cargo test --manifest-path src-tauri/Cargo.toml tests_orchestrator` — verify fail**
- [ ] **Step 3: Implement `prompts.rs`, `orchestrator.rs`, update `local_agent.rs`, `vault/*`, `commands/*`, `lib.rs` and remove duplicated loops**
- [ ] **Step 4: Run `cargo test --manifest-path src-tauri/Cargo.toml`** — Expected: ALL Rust tests PASS.
- [ ] **Step 5: Commit** (`feat(ai): unified AgentOrchestrator, Deep Research, cancellation & Vault/OCR provider migration`).

---

## Task 8: Frontend Types, IPC Bridge, Provider Presets & Settings Web Search UI

**Files:**
- Modify: `src/types/ipc.ts` (`ProviderKind`, `WebSearchProvider`, `WebSearchConfig`, `SavedProviderProfile`, updated `AiConfig`, updated `ChatContext` with `use_codes`/`use_practice`/`use_files`/`use_web`/`request_id`, `StreamEventPayload` with `request_id?` & `reset_delta`, `reasoning?: string` on `ChatMessageRecord` & `AssistantTurn`)
- Modify: `src/lib/ipc.ts` & `src/lib/vaultIpc.ts` (add `cancelChatStream(requestId)`, `testWebSearch(config, query?)`, `request_id` on `sendVaultChatMessage`)
- Create: `src/features/settings/aiPresets.ts` (presets for Local Demo, OpenAI, Anthropic, Sber GigaChat, Google Gemini, DeepSeek, OpenRouter, Ollama, Custom; pure helper `switchAiPreset(current: AiConfig, presetId: string): AiConfig` that saves/restores `saved_profiles` without losing keys)
- Create: `src/features/settings/SettingsWebSearchSection.tsx` (compact Harvey-monochrome subsection: provider select `Встроенный (без ключа)` / `Tavily` / `Serper` / `Brave` / `Yandex Search`, API key input, Yandex `Folder ID`, fallback checkbox, «Проверить поиск» button)
- Modify: `src/features/settings/SettingsAiSection.tsx` & `SettingsView.tsx` (provider preset selector, GigaChat `Scope` + TLS checkbox + collapsible OAuth URL, model suggestions `datalist`, provider-aware «Проверить соединение», embedded `SettingsWebSearchSection`)
- Test: create `src/features/settings/__tests__/SettingsAiSection.test.tsx`

**Interfaces:**
- Consumes: `ipc.testAiConnection`, `ipc.testWebSearch`, `ipc.saveSettings`
- Produces: `AI_PRESETS`, `switchAiPreset`, updated `SettingsAiSection` & `SettingsWebSearchSection`

- [ ] **Step 1: Write failing tests in `src/features/settings/__tests__/SettingsAiSection.test.tsx`**
  - Switches from OpenAI (key `"sk-openai"`) → Anthropic (key `"sk-ant"`) → Sber GigaChat → back to OpenAI and verifies `"sk-openai"` is restored intact via `saved_profiles`.
  - Selecting Sber GigaChat renders `Scope` (`GIGACHAT_API_PERS`/`B2B`/`CORP`) and TLS checkbox.
  - Selecting Yandex Search renders `Folder ID` input; clicking «Проверить поиск» invokes `ipc.testWebSearch`.
- [ ] **Step 2: Run `pnpm test src/features/settings/__tests__/SettingsAiSection.test.tsx` — verify fail**
- [ ] **Step 3: Implement `ipc.ts` types/bridge, `aiPresets.ts`, `SettingsWebSearchSection.tsx`, `SettingsAiSection.tsx`, `SettingsView.tsx`**
- [ ] **Step 4: Run `pnpm test` — Expected: PASS**
- [ ] **Step 5: Commit** (`feat(settings): multi-provider AI presets, GigaChat options and hybrid web search settings`).

---

## Task 9: Main Chat End-to-End Toggles, Stop Button, Error Banner, Vault Pills & Rich Markdown

**Files:**
- Modify: `src/features/chat/useChatSession.ts` (persist `sources` in `localStorage` under `"legal.chat.sources.v1"`; generate `request_id` per turn; pass `use_codes`, `use_practice`, `use_files`, `use_web`, `allow_web_search`, `request_id`; handle `reset_delta` & `request_id`-scoped events; separate `attachError` vs `chatError`; add `handleStop()` calling `ipc.cancelChatStream(requestId)`; hydrate saved `m.reasoning` on load)
- Modify: `src/features/chat/ChatComposer.tsx` (replace Send button with **Стоп** button [`Square` icon from `iconoir-react`] while `isSending`)
- Modify: `src/features/chat/ChatView.tsx` & `ChatMessageList.tsx` (render clear `chatError` banner with «Повторить» button; pass `onOpenVaultSource={openVaultPeek}` down to `CitationText`)
- Modify: `src/features/chat/ReasoningTrace.tsx` (add labels & `iconoir-react` icons for `fetch_webpage`, `search_pravo_live`, `search_vaults`, `check_citations`)
- Modify: `src/features/chat/CitationText.tsx` (support `# ` H1, `1. ` ordered lists, `> ` blockquotes, `---` dividers, and Markdown tables in Harvey monochrome styling)
- Test: extend `src/features/chat/__tests__/ChatView.test.tsx`

- [ ] **Step 1: Add failing tests in `src/features/chat/__tests__/ChatView.test.tsx`**
  - Toggling off «Кодексы РФ» and «Интернет» sends `use_codes: false, use_practice: true, use_files: true, use_web: false` in `sendChatMessage`, and re-mounting `<ChatView />` preserves the persisted toggle state.
  - While `sendChatMessage` is pending, clicking «Остановить генерацию» calls `ipc.cancelChatStream` with the matching `request_id`.
  - When `sendChatMessage` rejects with a network error, displays a visible error alert with «Повторить» button; `[[vault:f1:c1|Договор, стр. 2]]` pill calls `openVaultPeek`; Markdown table renders `<table>` rows.
- [ ] **Step 2: Run `pnpm test src/features/chat/__tests__/ChatView.test.tsx` — verify fail**
- [ ] **Step 3: Implement updates in `useChatSession.ts`, `ChatComposer.tsx`, `ChatView.tsx`, `ChatMessageList.tsx`, `ReasoningTrace.tsx`, `CitationText.tsx`**
- [ ] **Step 4: Run `pnpm test` — Expected: PASS**
- [ ] **Step 5: Commit** (`feat(chat): enforce all 4 source toggles, Stop button, error banner, vault pills & markdown tables`).

---

## Task 10: `DocAiPanel` Streaming, Stop, Web Toggle, Undo for `rollback_version_id` & `VaultChatView` Stop

**Files:**
- Modify: `src/features/editor/DocAiPanel.tsx` (subscribe to `chat:stream` scoped by `request_id`, render live `ReasoningTrace` + streamed text, add Stop button + compact web-search toggle, keep existing `doc_edit` flow intact AND wire `rollback_version_id` from external `update_document` to «Отменить» calling `ipc.restoreDocumentVersion(docId, rollbackVersionId)` + `onReloadDoc()`)
- Modify: `src/features/vault/VaultChatView.tsx` (pass `request_id`, scope `vault:chat_stream` events, add Stop button calling `ipc.cancelChatStream`, display persisted `m.reasoning`)
- Test: create `src/features/editor/__tests__/DocAiPanel.test.tsx`

- [ ] **Step 1: Write failing tests in `src/features/editor/__tests__/DocAiPanel.test.tsx`**
  - Renders streamed delta & reasoning for matching `request_id` while ignoring unrelated `request_id`.
  - When external AI returns `linked_doc_id === docId` and `rollback_version_id: "ver-42"` without `doc_edit`, calls `onReloadDoc()` and renders «Отменить» button that invokes `ipc.restoreDocumentVersion(docId, "ver-42")` and reloads the editor.
  - Preserves existing local `doc_edit` apply + snapshot Undo flow.
  - Clicking Stop calls `ipc.cancelChatStream(requestId)`.
- [ ] **Step 2: Run `pnpm test src/features/editor/__tests__/DocAiPanel.test.tsx` — verify fail**
- [ ] **Step 3: Implement updates in `DocAiPanel.tsx` and `VaultChatView.tsx`**
- [ ] **Step 4: Run `pnpm test` — Expected: PASS**
- [ ] **Step 5: Commit** (`feat(editor,vault): live streaming, Stop button, and external AI Undo in DocAiPanel & VaultChatView`).

---

## Task 11: End-to-End Verification, Invariant Audit & `PROGRESS.md` Update

**Files:**
- Modify: `PROGRESS.md` (add v0.7.0 AI Core & Multi-Provider section with checked items)

- [ ] **Step 1: Run full Rust suite & strict clippy/check**
  - `cargo test --manifest-path src-tauri/Cargo.toml`
  - `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`
- [ ] **Step 2: Run full Frontend tests & production TypeScript/Vite build**
  - `pnpm test`
  - `pnpm build`
- [ ] **Step 3: Run codebase invariant audit**
  - Verify zero `.unwrap()` / `.expect(` in production Rust files under `src-tauri/src/` (outside test modules).
  - Verify zero non-`iconoir-react` icon imports, zero `font-bold`/`font-semibold` (`>500`) in UI components outside editor paper styles.
  - Verify all existing tests (`ChatView`, `Vault`, `Editor`, `Tools`) pass with 0 regressions.
- [ ] **Step 4: Update `PROGRESS.md` and commit** (`chore: update PROGRESS.md for v0.7.0 unified AI core`).
