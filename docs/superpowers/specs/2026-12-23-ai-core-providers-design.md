# Legal — Единое ИИ-ядро, мультипровайдерность и гибридный веб-поиск

**Ветка:** `feat/ai-core-providers`  
**Платформа:** Tauri v2 (Rust) + React 19 / TypeScript (Windows 10/11 основной таргет, 4–8 ГБ ОЗУ, без сторонних рантаймов)  
**Затрагиваемые модули:** Главный ИИ-чат, Панель Агента в редакторе документов, ИИ-Архив (Чат, Review Table, Хронология, Черновик, Vision OCR), Настройки ИИ и Веб-поиска.

---

## 1. Цель, границы и ограничения

### Зачем пересобираем
Текущая реализация ИИ в приложении хрупка и раздроблена: агентский цикл и HTTP-вызовы продублированы в 5 местах (`openai_sse.rs`, `gemini_native.rs`, `vault/chat.rs`, `vault/analysis_llm.rs`, `vault/ocr.rs`), последние два жёстко привязаны к OpenAI `/chat/completions`. Из 4 тумблеров источников в чате 3 не фильтруют инструменты на бэкенде, а `web_search` опирается на один HTML-скрапер `html.duckduckgo.com` без проверки HTTP-статуса и молча возвращает пустой массив при блокировке.

Цель рефакторинга — заменить эту хрупкую конструкцию единым модульным ИИ-ядром в Rust, чтобы юрист мог подключить **любой** нужный API (OpenAI, Anthropic, Сбер GigaChat включая новые версии/GigaChat 4, Google Gemini, DeepSeek, OpenRouter, Ollama и др.) и получить надёжного рабочего помощника во всём приложении.

### Цели
1. **Единый слой провайдеров:** один адаптерный интерфейс покрывает все ИИ-сценарии (чат, редактор, ИИ-Архив, Review Table, Хронология, черновик из архива, Vision OCR и проверку соединения).
2. **Честная работа всех 4 тумблеров источников:** «Кодексы РФ», «Судебная практика», «Файлы доверителя» и «Интернет» реально управляют набором инструментов, контекстом и поведением как API-моделей, так и локального режима.
3. **Надёжный гибридный веб-поиск:** работает «из коробки» без ключей (многоисточниковая цепочка + официальный `pravo.gov.ru` API + чтение найденных страниц `fetch_webpage` с честной обработкой ошибок), и усиливается опциональным ключом Search API (Tavily / Serper / Brave / Yandex Search).
4. **Полноценные инструменты юриста и Deep Research:** добавление `fetch_webpage`, `search_pravo_live`, `check_citations`, `search_vaults` и многошагового режима «Глубокое исследование».
5. **Сохранение рабочего создания/редактирования документов:** текущие `create_document`, `update_document` и `DocAiPanel` не ломаются, а дополняются стримингом, кнопкой «Стоп», увеличенным контекстом документа и кнопкой «Отменить» по `rollback_version_id`.

### Не-цели (Non-Goals)
- Собственный облачный сервер-прокси или хранение ключей пользователей в облаке.
- Обход капч, Cloudflare Turnstile или антибот-проверок любых поисковых систем и судебных порталов.
- Переписывание редактора TipTap A4 или схемы существующих инструментов `create_document` / `update_document`.

### Анти-цели (критерии провала)
- Подключение Anthropic или Сбер GigaChat работает в главном чате, но падает в «ИИ-Архиве» или OCR.
- Поломка обратной совместимости настроек SQLite (потеря введённого ранее ключа или URL) или слом создания/правки документов.
- Зависание генерации без возможности отмены или «молчаливый успех» `web_search` с пустым списком при HTTP 202/403.
- Нарушение инвариантов проекта: `unwrap()` в продакшн-коде Rust, отход от монохромных токенов Harvey.ai, весов шрифта `400`/`500` или иконок `iconoir-react`.

---

## 2. Рассмотренные подходы и выбор

| Подход | Суть | Компромисс | Решение |
|---|---|---|---|
| **1. Единое Rust-ядро провайдеров + общий оркестратор** | Общий канонический IR, нативные адаптеры (OpenAI-compat, Anthropic, Gemini SSE, Сбер GigaChat OAuth2, Local Demo) и один оркестратор для Чата, Редактора, Архива и OCR | Наибольший объём рефакторинга (~15–20 модулей), но 0 лишних рантаймов, <25 МБ инсталлятор, 80–150 МБ ОЗУ и полная согласованность по всему приложению | **Выбран пользователем** |
| 2. Рефакторинг только главного чата | Новые провайдеры и тумблеры только в `commands/chat.rs`, без перевода `core/vault/*` | Быстрее на ~30%, но при подключении Anthropic/GigaChat ломается «ИИ-Архив» и Vision OCR | Отклонён |
| 3. Встроенный JS/Python AI-шлюз (Vercel AI SDK / LiteLLM sidecar) | Вынести протоколы провайдеров в отдельный Node/Python-процесс | Раздувает Windows-инсталлятор и ОЗУ на 4–8 ГБ ноутбуках, замедляет холодный старт, всё равно требует доработки GigaChat | Отклонён |

---

## 3. Архитектура единого ИИ-ядра (`src-tauri/src/core/ai/`)

### 3.1 Канонический формат (`types.rs`)
Весь внутренний обмен между оркестратором, инструментами и адаптерами идёт через провайдеро-независимые типы:
- `ProviderKind`: `local_demo` | `openai_compat` | `anthropic` | `gemini` | `gigachat`.
  - **Обратная совместимость:** при десериализации старых настроек `mode == "openai"` автоматически маппится в `gemini` (если `base_url` содержит `generativelanguage.googleapis.com`), `anthropic` (если `api.anthropic.com`), `gigachat` (если `giga.chat` / `sberbank.ru`), иначе `openai_compat`.
- `CanonicalMessage`: `{ role: System | User | Assistant | Tool, parts: Vec<CanonicalPart> }`.
- `CanonicalPart`:
  - `Text(String)`
  - `Thinking { text: String, signature: Option<String> }` — сохраняет криптографическую `signature` Anthropic и `thought` части Gemini.
  - `ImageBase64 { mime: String, data: String }` — единый формат для Vision OCR.
  - `ToolCall { id: String, name: String, arguments: Value, provider_meta: Option<Value> }` — хранит `thoughtSignature` Gemini / `extra_content` без потерь.
  - `ToolResult { call_id: String, name: String, content: String, is_error: bool }`.
- `ToolSpec`: `{ name, description, parameters: Value }` (JSON Schema; каждый адаптер сам нормализует детали под свой API).
- `ProviderRequest` и `ProviderResponse`: единые структуры запроса/ответа для потокового (`stream_round`) и одношагового (`complete_once`) режима.

### 3.2 Расширение `AiConfig` и профили провайдеров (`config.rs`)
Все новые поля имеют `#[serde(default)]` для бесшовной миграции сохранённой SQLite-таблицы `settings`:
- `mode`: `"local_demo"` | `"openai"` (поддерживается для совместимости; истинный источник — `provider`).
- `provider`: `ProviderKind`.
- `base_url`, `api_key`, `model`.
- `gigachat_scope`: `"GIGACHAT_API_PERS"` (по умолчанию) | `"GIGACHAT_API_B2B"` | `"GIGACHAT_API_CORP"`.
- `gigachat_oauth_url`: `"https://ngw.devices.sberbank.ru:9443/api/v2/oauth"` (по умолчанию, редактируемо).
- `allow_insecure_tls`: `bool` (по умолчанию `false`) — явная опция для корпоративных прокси и машин Windows без установленного корневого сертификата Минцифры РФ. Дополнительно в `Cargo.toml` включается `reqwest` с `rustls-tls-native-roots`, чтобы системное хранилище сертификатов Windows (куда обычно ставится сертификат Минцифры) доверялось автоматически.
- `web_search`: `WebSearchConfig { mode: "builtin" | "tavily" | "serper" | "brave" | "yandex", api_key: String, yandex_folder_id: String, fallback_to_builtin: bool }` *(решение архитектора: убрана коллизия `auto` + отдельный ключ; `fallback_to_builtin = true` по умолчанию, чтобы при пустом ключе или сбое внешнего API в рабочем чате срабатывал резервный встроенный поиск, а в `test_web_search` проверялся ровно выбранный режим)*.
- `saved_profiles`: `HashMap<String, SavedProviderProfile>` — хранит последние `base_url`, `api_key`, `model` и опции для каждого выбранного пресета провайдера, чтобы переключение между OpenAI, Anthropic, GigaChat и Gemini не затирало введённые ключи.

### 3.3 Адаптеры провайдеров (`src-tauri/src/core/ai/providers/`)
Каждый адаптер реализует общий интерфейс (`stream_round`, `complete_once`, `test_connection`), общие ретраи при HTTP 429 (с учётом `Retry-After` и немедленного отказа при `insufficient_quota` / `limit: 0`) и поддержку `CancellationToken`:

1. **`openai_compat.rs` (OpenAI, DeepSeek, OpenRouter, Groq, Ollama, LM Studio, YandexGPT-compat, Custom):**
   - `POST {base_url}/chat/completions`, `Authorization: Bearer <api_key>` (если ключ не пуст — позволяет локальный Ollama без ключа).
   - SSE-парсер (`SseAccumulator`): UTF-8 буфер по `\n`, выделение `<think>`/`<thought>` и `reasoning_content`/`reasoning`, параллельные `tool_calls` без `index`, авто-фолбэк на `stream: false` при HTTP 400.
   - Vision: `image_url` с `data:{mime};base64,...`.
   - `test_connection`: `GET {base_url}/models` (при HTTP 404/405 у нестандартных шлюзов — короткий пробный запрос с `max_tokens: 1`).

2. **`anthropic.rs` (Anthropic Claude — нативный Messages API):**
   - `POST {base_url}/messages` (по умолчанию `https://api.anthropic.com/v1`), обязательные заголовки `x-api-key`, `anthropic-version: 2023-06-01`, `content-type: application/json`.
   - Конвертация `ToolSpec` → `{ name, description, input_schema }`, `ToolCall` → `tool_use`, `ToolResult` → сообщение `role: "user"` с блоками `tool_result`.
   - Нативный SSE-парсер событий `content_block_start` (`text` / `thinking` / `tool_use`), `content_block_delta` (`text_delta` / `thinking_delta` / `signature_delta` / `input_json_delta`), `content_block_stop`, `message_delta`, `message_stop`. Сохраняет `thinking` + `signature` при продолжении раундов инструментов.
   - **Extended Thinking *(решение архитектора)*:** активно включается (`thinking: { type: "enabled", budget_tokens: 4096 }`, `max_tokens: 12288`, без `temperature`) только в режиме `deep_research: true` для thinking-моделей Claude (`claude-3-7-*`, `claude-*-4-*`, `claude-4*`) с автоматическим повтором без `thinking` при HTTP 400 от прокси/старых моделей; в обычном чате и `complete_once` (OCR / Review Table / Timeline) не отправляется, но блоки `thinking` пассивно парсятся и сохраняются при получении.
   - Vision: `{ type: "image", source: { type: "base64", media_type, data } }`.
   - `test_connection`: `GET {base_url}/models` с заголовками `x-api-key` + `anthropic-version`.

3. **`gemini.rs` (Google Gemini — нативный потоковый SSE):**
   - `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse` (или кастомный `base_url` при необходимости), заголовок `x-goog-api-key`.
   - Настоящий потоковый вывод токенов и мыслей (`thought: true`) по мере генерации, сохранение `thoughtSignature` и `functionCall` частей дословно в истории раундов.
   - Конвертация `ToolSpec` → `functionDeclarations` (UPPERCASE типы, без пустых `required: []`, с обязательным `items` у массивов).
   - Vision: `{ inlineData: { mimeType, data } }`.
   - `test_connection`: `GET .../v1beta/models` с заголовком `x-goog-api-key`.

4. **`gigachat.rs` (Сбер GigaChat — включая GigaChat 2 Pro/Max и будущий GigaChat 4):**
   - **OAuth2-менеджер токенов:** кэширует `access_token` в `Mutex<Option<CachedGigaToken>>` по ключу `(oauth_url, scope, auth_key_hash)`, обновляет за 60 сек до `expires_at`. Запрос: `POST {gigachat_oauth_url}`, заголовки `Authorization: Basic <auth_key>`, `RqUID: <uuid_v4>`, `Content-Type: application/x-www-form-urlencoded`, тело `scope={gigachat_scope}`. Если пользователь явно очистил `gigachat_oauth_url` (работа через корпоративный прокси с прямым Bearer-токеном) — отправляет `api_key` как Bearer напрямую.
   - **Чат и инструменты:** `POST {base_url}/chat/completions` (по умолчанию `https://api.giga.chat/v1`), SSE `stream: true`. Передаёт пользовательские инструменты через нативный формат GigaChat `functions` + `function_call: "auto"`, корректно принимает в ответе **как** `function_call` (где `arguments` может быть JSON-объектом или JSON-строкой), **так и** стандартный массив `tool_calls` (для совместимости с GigaChat 4 и прокси), возвращая результат в `role: "function"` или `role: "tool"` соответственно.
   - **Vision OCR:** при наличии `ImageBase64` загружает файл через `POST {base_url}/files` (`multipart/form-data`, `purpose=general`) и передаёт `attachments: [file_id]`, а если модель/шлюз не поддерживает изображения — возвращает понятную ошибку на русском.
   - `test_connection`: получает OAuth-токен и запрашивает `GET {base_url}/models`, выводя количество доступных моделей GigaChat.

### 3.4 Единый оркестратор, стриминг и отмена (`orchestrator.rs`, `cancel.rs`)
- **`CancellationRegistry` в `AppState`:** хранит активные `tokio::sync::watch::Sender<bool>` по `request_id`. Команда `cancel_chat_stream(request_id)` мгновенно прерывает сетевой стрим и цикл инструментов без повреждения истории SQLite (при отмене частичный ответ не сохраняется мусорной записью или сохраняется чисто по флагу; по умолчанию при отмене возвращается `AppError::Cancelled` и UI оставляет ввод пользователя).
- **`AgentOrchestrator`:** единый цикл раундов инструментов, который используют:
  1. Главный чат (`send_chat_message`);
  2. Панель редактора (`DocAiPanel` через тот же `send_chat_message` с `active_doc_id` + `document_text`);
  3. Чат ИИ-Архива (`core/vault/chat.rs` — передаёт свой `system_prompt`, 3 изолированных инструмента архива и резолвер `[S1]` → `[[vault:...]]`).
- **Чистое разделение промежуточного текста и финала:** если модель сгенерировала вводный текст *вместе* с вызовом инструмента (например, «Проверю статью 395...»), он уходит в `Reasoning` (или сбрасывается через `StreamEventPayload::ResetDelta` перед финальным раундом), чтобы текст в пузыре ответа не склеивался и не прыгал в момент `Done`.
- **Единые одношаговые хелперы `complete_text` и `complete_vision`:** на них переводятся `vault/analysis_llm.rs` (Review Table, Хронология, Черновик) и `vault/ocr.rs` (Vision OCR). После этого все 5 старых копий HTTP-циклов удаляются.
- **Хранение рассуждений в SQLite:** идемпотентная миграция `ALTER TABLE chat_messages ADD COLUMN reasoning TEXT NOT NULL DEFAULT ''`, чтобы `ReasoningTrace` сохранялся после перезагрузки треда.

---

## 4. Тумблеры источников (`ToolPolicy`) и инструменты юриста

### 4.1 Сквозная передача тумблеров
`ChatContext` (Rust + TS, все новые флаги с `#[serde(default = "default_true")]` для совместимости):
- `use_codes: bool` — управляет `search_laws`, `get_article`, `check_citations`.
- `use_practice: bool` — управляет `search_practice`.
- `use_files: bool` — управляет `search_client_files`, `list_clients`, `get_client`, `list_documents`, `read_document`, `search_vaults` и подмешиванием `attached_file_ids` в контекст.
- `use_web: bool` (с `#[serde(alias = "allow_web_search")]`) — управляет `web_search`, `fetch_webpage`, `search_pravo_live`.
- `deep_research: bool` — активирует многошаговый протокол исследования.
- `request_id: Option<String>` — привязка событий стрима и кнопки «Стоп» к конкретному запросу (исключает пересечение событий главного чата и `DocAiPanel`).

**Всегда доступные утилиты:** `calculate_state_duty`, `calculate_penalty`, `list_templates`, `create_document`, `update_document`, `assign_document_client` (и `read_document` для `active_doc_id` в редакторе, даже если `use_files == false`).

**Тройная защита (Defense in Depth):**
1. Отключённые инструменты исключаются из `ToolSpec` перед отправкой в LLM.
2. Оркестратор проверяет `ToolPolicy` перед исполнением вызова — галлюцинация отключённого инструмента возвращает явный ответ `{"error": "Источник отключён пользователем"}`.
3. System prompt явно перечисляет включённые и отключённые источники; `local_demo` также строго следует `ToolPolicy` (и умеет выполнять гибридный `web_search`, если `use_web == true`).

### 4.2 Расширенный набор инструментов юриста
К существующим 14 инструментам (с 100% сохранением их имён и схем, включая `create_document` и `update_document`) добавляются:
- `web_search(query, limit)` — обновлённый гибридный веб-поиск (раздел 5).
- `fetch_webpage(url, max_chars)` — безопасное чтение веб-страницы по URL (SSRF-защита: запрет `localhost`, loopback, link-local, RFC1918 IP; лимит тела 2 МБ; таймаут 12 с; очистка `<script>`/`<style>`/`<nav>`/`<footer>` и HTML-сущностей; возврат `{ url, title, text, truncated }` до 12 000 символов).
- `search_pravo_live(query, limit)` — прямой запрос к официальному JSON API `publication.pravo.gov.ru/api/Documents` для свежих ФЗ, указов Президента, постановлений Правительства и КС РФ.
- `check_citations(text)` — проверка ссылок на статьи кодексов РФ из локальной базы (статусы: действующая / утратила силу / не найдена).
- `search_vaults(query, limit)` — поиск по загруженным материалам «ИИ-Архивов» (`vault_chunks_fts`), активен при `use_files == true`. **Изоляция адвокатской тайны *(решение архитектора)*:** если в чате выбран конкретный доверитель (`ctx.client_id`), поиск жёстко ограничивается в Rust архивами этого доверителя (`vaults.client_id = ctx.client_id`), чтобы исключить утечку материалов другого клиента; если доверитель не выбран — ищет по всем архивам. Возвращает готовые метки `[[vault:file_id:chunk_id|Файл, стр. N]]`, а `ChatView`/`ChatMessageList` передают `onOpenVaultSource={openVaultPeek}` в `CitationText`, чтобы ссылки из главного чата открывались в существующей правой панели `VaultSourcePeekPanel`.

---

## 5. Гибридный веб-поиск (`src-tauri/src/core/tools/web_search.rs` + `web_fetch.rs`)

### Приоритет и режимы работы
1. **Внешний Search API (`mode` = `tavily` / `serper` / `brave` / `yandex` и задан `api_key`):**
   - **Tavily:** `POST https://api.tavily.com/search` (`Authorization: Bearer <key>`, `search_depth: "basic"` / `"advanced"` в Deep Research, `max_results`).
   - **Serper:** `POST https://google.serper.dev/search` (`X-API-KEY: <key>`, `gl: "ru"`, `hl: "ru"`).
   - **Brave Search:** `GET https://api.search.brave.com/res/v1/web/search` (`X-Subscription-Token: <key>`, `search_lang: "ru"`).
   - **Yandex Search API v2:** `POST https://searchapi.api.cloud.yandex.net/v2/web/search` (`Authorization: Api-Key <key>`, `folderId: <yandex_folder_id>`, декодирование base64 XML-выдачи в единый список `{ title, url, snippet }`).
   - Если внешний Search API вернул ошибку сети/лимита (или ключ пуст) и включён `fallback_to_builtin` (по умолчанию `true`), система добавляет предупреждение в `warnings` и выполняет встроенную цепочку. В кнопке «Проверить поиск» проверяется строго выбранный провайдер без скрытого фолбэка.
2. **Режим «из коробки» без ключей (`mode == "builtin"` или резервный фолбэк):**
   - **Строгая проверка HTTP-статуса и антибот-страниц:** HTTP `!= 200` (включая `202 Accepted` у DuckDuckGo) или HTML с маркерами антибот-заглушки (`anomaly-modal`, `bot`, `captcha`) **никогда** не считается успешным пустым результатом — источник помечается как недоступный и цепочка переходит к следующему.
   - **Многоисточниковая цепочка:**
     1. *Официальные акты РФ:* при правовых запросах (кодексы, ФЗ, постановления, приказы, суды, ЦБ) параллельно опрашивается `publication.pravo.gov.ru/api/Documents` (JSON без капч).
     2. *Открытые поисковые шлюзы:* каскад `DuckDuckGo Lite` (`POST https://lite.duckduckgo.com/lite/` с корректными браузерными заголовками `Accept-Language: ru-RU,ru;q=0.9`) → `DuckDuckGo HTML` → `Wikipedia RU Search JSON API` (`https://ru.wikipedia.org/w/api.php`, гарантированный JSON без блокировок для справочных и институциональных запросов).
   - **Честный формат ответа:** `{ query, provider_used, items: [{ title, url, snippet, source }], warnings: [...] }`. Если все публичные поисковики вернули блокировку/сетевую ошибку и `items` пуст — инструмент возвращает `Err(AppError::Network(...))` (`ok: false` в трейсе) с понятным пояснением и рекомендацией подключить бесплатный ключ Tavily / Brave / Serper / Yandex в «Настройки → Веб-поиск».
3. **Команда проверки поиска:** `test_web_search(config)` в Настройках позволяет пользователю сразу убедиться, что веб-поиск реально возвращает результаты с его машины.

---

## 6. Глубокое исследование (Deep Research) и Редактор документов

### 6.1 Режим «Глубокое исследование» (`deep_research: true`)
- Расширенный бюджет раундов: `MAX_TOOL_ROUNDS = 14` (обычный режим — `8`).
- Специализированный системный протокол Deep Research (строго в рамках включённых тумблеров):
  1. Декомпозиция правовой проблемы и выбор применимых норм (`search_laws`, `get_article`).
  2. Подбор релевантных позиций ВС РФ / КС РФ (`search_practice`).
  3. При включённом «Интернете» — `web_search` + `search_pravo_live` + чтение 1–3 ключевых страниц через `fetch_webpage`.
  4. При включённых «Файлах» — анализ вложений, документов доверителя и архивов (`search_vaults`).
  5. Верификация всех приведённых статей через `check_citations`.
  6. Финальный синтез в формате правового заключения: **Краткий вывод → Нормативная база → Судебная практика → Актуальные источники и риски → Рекомендации**, с кликабельными ссылками на статьи и `[Источник](https://...)`.
- В `CitationText.tsx` добавляется аккуратная отрисовка заголовков `#`, нумерованных списков (`1.`), цитат (`>`), горизонтальных разделителей и Markdown-таблиц в монохромном стиле Harvey.ai.

### 6.2 Панель Агента в редакторе (`DocAiPanel.tsx`)
- **Сохраняем всё рабочее:** `create_document`, `update_document` и `applyAgentEditToEditor` (`doc_edit`) остаются без ломки контракта.
- **Улучшения поверх:**
  - Лимит передаваемого текста открытого документа в `build_context_note` повышается с `4 000` до `24 000` символов (с указанием общего объёма, чтобы модель при длинных документах знала, что может вызвать `read_document`).
  - `DocAiPanel` подключается к `chat:stream` по своему `request_id` (живой стриминг ответа, `ReasoningTrace`, кнопка «Стоп» и компактный тумблер веб-поиска).
  - Если внешний ИИ обновил документ через `update_document` и вернул `rollback_version_id`, в карточке правки отображается кнопка **«Отменить»**, вызывающая `ipc.restoreDocumentVersion(docId, rollback_version_id)` и перезагружающая редактор.

---

## 7. Интерфейс настроек и чата (строго по дизайн-системе Harvey.ai)

### 7.1 `SettingsAiSection.tsx` (+ `aiPresets.ts` + `SettingsWebSearchSection.tsx`)
- Выбор провайдера из чистого списка пресетов (без цветного шума, веса `400`/`500`, скругления `4px`/`8px`, только `iconoir-react`):
  - **Локальный режим (офлайн)**
  - **OpenAI** (`https://api.openai.com/v1`, модели `gpt-4o`, `gpt-4.1`, `o3-mini` + свободный ввод)
  - **Anthropic Claude** (`https://api.anthropic.com/v1`, `claude-sonnet-4-20250514`, `claude-3-7-sonnet-20250219`)
  - **Сбер GigaChat** (`https://api.giga.chat/v1`, `GigaChat-2-Max`, `GigaChat-2-Pro`, `GigaChat`, поле свободного ввода для `GigaChat-4` и др., выбор `Scope`: `PERS` / `B2B` / `CORP`, чекбокс «Отключить проверку TLS (сертификат Минцифры)», сворачиваемое поле OAuth URL)
  - **Google Gemini** (`https://generativelanguage.googleapis.com/v1beta`, `gemini-2.5-pro`, `gemini-2.5-flash`)
  - **DeepSeek** (`https://api.deepseek.com/v1`, `deepseek-chat`, `deepseek-reasoner`)
  - **OpenRouter / Ollama / Другой OpenAI-совместимый API**
- Переключение провайдера подгружает его сохранённый профиль из `saved_profiles`, не затирая ранее введённые ключи других провайдеров.
- Подсекция **«Веб-поиск»**: выбор провайдера (`Встроенный (без ключа)` / `Tavily` / `Serper` / `Brave` / `Yandex Search`), поле ключа (и `Folder ID` для Yandex), чекбокс «Резервный переход на встроенный поиск при ошибке API» и кнопка **«Проверить поиск»**.

### 7.2 Главный чат (`ChatComposer.tsx`, `ChatSourcesPopover.tsx`, `useChatSession.ts`, `ChatView.tsx`)
- Состояние 4 тумблеров (`codes`, `practice`, `files`, `web`) сохраняется в `localStorage` и полностью передаётся в `ChatContext`.
- Во время стриминга кнопка отправки превращается в кнопку **«Стоп»** (`Square` из `iconoir-react`), вызывающую `ipc.cancelChatStream(requestId)`.
- Ошибки ИИ/сети выводятся в отдельном понятном блоке с кнопкой **«Повторить»**, а не смешиваются с ошибками вложения файлов.
- `VaultChatView.tsx` также получает кнопку «Стоп» и отображение сохранённого `reasoning`.

---

## 8. Что остаётся на усмотрение исполнителя и план проверки

**На усмотрение исполнителя (в рамках дизайн-системы и `GEMINI.md`):**
- Точная нарезка файлов на модули по 80–150 строк (например, `providers/http.rs`, `providers/openai_compat.rs`, `providers/anthropic.rs`, `providers/gemini.rs`, `providers/gigachat.rs`, `tools/web_search.rs`, `tools/web_search_apis.rs`, `tools/web_fetch.rs`).
- Точные тексты подсказок плейсхолдеров и списки рекомендуемых моделей-подсказок (`datalist`) в Настройках.
- Детали реализации кэша OAuth-токена GigaChat (глобальный `OnceLock<Mutex<...>>` или поле в `AppState`).

**Обязательная верификация перед завершением:**
1. Юнит- и интеграционные тесты Rust (`cargo test` с локальными mock HTTP-серверами `TcpListener`) для всех 4 API-адаптеров (OpenAI SSE, Anthropic SSE + `tool_use` + `thinking`, Gemini SSE + `thoughtSignature`, GigaChat OAuth2 + `functions`/`function_call` + `tool_calls`), `ToolPolicy` фильтрации по 4 тумблерам, отмены стрима, гибридного `web_search` (статус 202 != успех, Tavily/Serper/Brave/Yandex парсеры, `fetch_webpage` SSRF-защита), и миграции старых `settings` + `chat_messages.reasoning`.
2. Тесты фронтенда (`pnpm test` / Vitest) для `ChatView` (тумблеры источников в IPC payload, кнопка Стоп), `SettingsAiSection` (переключение пресетов без потери ключей, GigaChat поля, веб-поиск), `CitationText` (таблицы/списки).
3. `pnpm build` (`tsc --noEmit && vite build`), `cargo check --all-targets` и аудит инвариантов (0 `unwrap()` в прод-коде, только `iconoir-react`, веса `400`/`500`).
