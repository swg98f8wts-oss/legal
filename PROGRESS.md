# Трекер прогресса — Legal (атомарные чекпоинты)

> Отмечайте `[x]` сразу после каждого подпункта (до ~120–150 строк за один `write_file`, макс. 1–2 файла за ход).

## Этап 0: Подготовка, спецификация и план
- [x] **0.1** Настройка защиты от таймаутов (`GEMINI.md`, `PROGRESS.md`, `.agents/hooks/stop-auto-recover.py`, `.agents/hooks.json`, `.gitignore`)
- [x] **0.2** Утверждение дизайн-спецификации (`docs/superpowers/specs/2026-12-21-legal-desktop-design.md`)
- [x] **0.3** Детальный план реализации (`docs/superpowers/plans/2026-12-21-legal-desktop-v1.md`)

## Этапы реализации (v1)
- [x] **Task 1** Каркас Tauri v2 + React/TS + Tailwind v4 + токены Harvey.ai + логотип/иконки + CI Windows
- [x] **Task 2** Rust Core: `AppError`, `rust-stemmers` (Russian), SQLite WAL + FTS5 схема и миграции
- [x] **Task 3** Rust Core: офлайн-сид 12 кодексов РФ, практика, ставки ЦБ, 4 шаблона, демо-клиенты + `scripts/build-law-db.py`
- [x] **Task 4** Rust Core: парсер ссылок РФ (`core/citations.rs`) и честный Citation Checker (3 статуса)
- [x] **Task 5** Rust Core: калькуляторы госпошлины (259-ФЗ 333.19/333.21 + ЗоЗПП) и неустойки / ст. 395 ГК РФ
- [x] **Task 6** Rust Core: экспорт `.docx` (`docx-rs`), импорт `.docx`/`.txt`/`.md`/`.pdf`, `pravo.gov.ru` и `PracticeProvider`
- [x] **Task 7** Rust Core: `Agent Tool Bus`, Local Demo Agent, OpenAI SSE + `document_versions` + Tauri IPC
- [x] **Task 8** UI Shell: типизированный IPC, Zustand, сворачиваемый сайдбар (`Ctrl+B`), темы, палитра `Ctrl+K`
- [x] **Task 9** UI: главный экран ИИ-чата (Harvey-стиль, вложения, `ToolCallTrace`, `GeneratedDocCard`, отмена правки ИИ)
- [x] **Task 10** UI: реестр документов/шаблонов, редактор TipTap A4, `Ctrl+Click` Law Peek + «Практика», калькуляторы, автошапки
- [x] **Task 11** UI: справочник законов (`pravo.gov.ru`), судебная практика, простая CRM, настройки
- [x] **Task 12** Сквозная проверка, аудит инвариантов, сборка и `walkthrough.md`

## Редизайн и доработки v0.2 (после теста на Windows)
- [x] **R1** Squircle-иконка Windows/Setup, обрезанный логотип, фикс `pravo.gov.ru`, системные шрифты (`fontdb`), зум и тема окна
- [x] **R2** Полная офлайн-база всех 12 кодексов РФ с официального `pravo.gov.ru/proxy/ips/` (сжатый корпус)
- [x] **R3** Анимации Harvey/Apple, масштаб UI (110% по умолчанию, 85–140%), тосты и глобальная навигация Назад/Вперёд (`← →`)
- [x] **R4** Сайдбар (`ChatBubbleEmpty`, скрытие логотипа в свёрнутом виде) и главный чат (иконки на всех кнопках + «Глубокое исследование» `Atom`)
- [x] **R5** Панель редактора в стиле современного Word, системные шрифты ПК, белый лист A4 в тёмной теме, статусная строка и `Ctrl+F/H`
- [x] **R6** Интерактивные переменные `{{...}}` по всему документу и встроенная панель «ИИ по документу» в редакторе
- [x] **R7** Быстрый старт в «Документах», читабельность и практика в «Законах», новые пункты в «Настройках»
- [x] **R8** Полная проверка (Rust, Vitest, TS, build, аудит инвариантов)
- [x] **R9** Пуш в GitHub и сборка нового `.exe` под Windows

## Улучшения v0.3 (Судебная практика, удаление чатов, Shadcn AI Elements чат)
- [x] **P1** Сборка полного офлайн-корпуса судебной практики РФ (Пленумы ВС РФ + Постановления КС РФ)
- [x] **P2** Фоновая загрузка практики в Rust + кнопка живой синхронизации КС РФ с `pravo.gov.ru`
- [x] **P3** Удаление чатов с ИИ в сайдбаре и шапке диалога
- [x] **P4** Карточки вложений в стиле `21st.dev` + нативный Tauri Drag & Drop файлов
- [x] **P5** Редизайн чата в стиле Shadcn AI Elements (разгруженный input bar, цветные стартовые иконки, `ReasoningTrace`, пузыри и действия)
- [x] **P6** Тесты, аудит, релиз `v0.3.0` и сборка Windows `.exe`

## Улучшения v0.4 (Полноценный Word-редактор, орфография, Агент-редактор, модалки удаления)
- [x] **W1** Подтверждение удаления (чаты/документы/доверители), переименование в «Агент», чистый «Быстрый старт»
- [x] **W2** Работающий `Tab`, настройка абзаца, выпадающее меню интервалов Word и «Многоуровневый список»
- [x] **W3** Модалки «Поля» и «Дата и время», зум `Ctrl+колёсико`, чистая печать без `"Legal"` и даты
- [x] **W4** Постраничная разбивка A4 (переход на 2+ страницы) и колонтитулы с нумерацией по двойному клику
- [x] **W5** Офлайн-проверка русской орфографии (`nspell` + `dictionary-ru`) с подсказками исправления
- [x] **W6** Прямое агентское редактирование документа из панели «Агент» с откатом в 1 клик
- [x] **W7** Тесты, аудит инвариантов, релиз `v0.4.0` и сборка Windows `.exe`

## Исправления и улучшения v0.5 (Gemini API, web_search, Shadcn Reasoning/InlineCitation, диктовка, splash, практика)
- [x] **V1** Фикс Google Gemini (`thought_signature`, `items` в схемах, `reasoning` стрим) + инструмент `web_search`
- [x] **V2** Фикс `Ctrl+K` (`статья 15 ГК РФ`), полноценная практика (полный текст Пленумов без дублей + иконка `ChatBubbleEmpty`)
- [x] **V3** Фикс белого текста в редакторе на белом листе и исчезающего пунктира ссылок + live-обновление после OpenAI/Gemini правки
- [x] **V4** Shadcn `Reasoning` (shimmer + живой текст рассуждений), Shadcn `InlineCitation` (пилюли источников + hover-карточка), тумблер «Интернет»
- [x] **V5** Брендовый сплэш-скрин на запуске (перо + Legal без белого экрана) и голосовая диктовка рядом с кнопкой отправки
- [x] **V6** Тесты, аудит инвариантов, релиз `v0.5.0` и сборка Windows `.exe`

## Исправления v0.5.1 (Механика страниц A4 и идеальная печать)
- [x] **F1** Движок блочной пагинации A4 (`pageLayout.ts`), узел разрыва страницы `Ctrl+Enter` и фикс `Tab`/отступов
- [x] **F2** Обновление `A4PageSurface.tsx` (запрет ввода в зазоре между страницами, активная страница `X из Y`) и `editor-a4.css`
- [x] **F3** Изолированный модуль печати `printDocument.ts` (без сжатия, без двойных полей, с колонтитулами на всех страницах) + интеграция
- [x] **F4** Тесты, аудит инвариантов, релиз `v0.5.1` и сборка Windows `.exe`


## Релиз v0.6.0 — «ИИ-Архив» (Harvey Vault + NotebookLM)
- [x] **A1** Схема SQLite (`vaults`, `vault_folders`, `vault_files`, `vault_chunks`, `vault_chunks_fts`, `vault_analyses`) и миграция `chat_threads`
- [x] **A2** Хранилище файлов, постраничный/поабзацный чанкер, автокатегории и FTS5-поиск (`src-tauri/src/core/vault/`)
- [x] **A3** Vision OCR-движок (`ocr.rs`) и резолвер коротких цитат `[S1]` → `[[vault:...]]` (`citations.rs`)
- [x] **A4** Чат по архиву, Review Table, Хронология, Черновик документа и IPC-команды Tauri + `Ctrl+K`
- [x] **A5** Типы TypeScript, IPC-мост, Sidebar «ИИ-Архив» (`Suitcase`), `vaultPeek` и пилюли цитат в `CitationText`
- [x] **A6** Ядро интерфейса Harvey Vault (`VaultListView`, `VaultWorkspaceView`, `VaultFilesTable`, `VaultModals`, `pdfOcrClient`)
- [x] **A7** Полноэкранные режимы анализа (`VaultChatView`, `VaultReviewTableView`, `VaultTimelineView`, `VaultResultsList`) и правая панель `VaultSourcePeekPanel`
- [x] **A8** Тесты Vitest, аудит инвариантов (`AUDIT_ISSUES: 0`), релиз `v0.6.0` и сборка Windows `.exe`


## Релиз v0.7.0 — Единое ИИ-ядро, мультипровайдерность и гибридный веб-поиск (ветка `feat/ai-core-providers`)
- [x] **M1** Канонический IR (`types.rs`), расширенный `AiConfig` с миграцией v0.6.x, `CancellationRegistry` и сохранение `reasoning` в SQLite
- [x] **M2** Общий HTTP/retry-слой и OpenAI-совместимый адаптер (`openai_compat.rs`)
- [x] **M3** Нативный адаптер Anthropic Messages SSE (`anthropic.rs`, `tool_use`, `thinking` + `signature`, Vision)
- [x] **M4** Нативный потоковый адаптер Google Gemini SSE (`gemini.rs`, `thoughtSignature`, Vision)
- [x] **M5** Нативный адаптер Сбер GigaChat (`gigachat.rs`, OAuth2 + `RqUID` + кэш/рефреш 401, `functions`/`tools`, TLS Минцифры, Vision `/files`)
- [x] **M6** `ToolPolicy` (4 тумблера), гибридный веб-поиск (встроенная цепочка без тихих 202 + Tavily/Serper/Brave/Yandex), безопасный `fetch_webpage`, `search_pravo_live`, `check_citations` и изолированный `search_vaults`
- [x] **M7** Единый `AgentOrchestrator`, протокол Deep Research (14 раундов), отмена стрима и перевод Vault/OCR на новое ядро
- [x] **M8** Пресеты 9 провайдеров в Настройках (`saved_profiles`), поля GigaChat и блок гибридного веб-поиска с проверкой
- [x] **M9** Главный чат: сквозная работа и сохранение 4 тумблеров, кнопка «Стоп», баннер ошибок, `[[vault:...]]` пилюли и таблицы Markdown
- [x] **M10** `DocAiPanel` (живой стриминг по `request_id`, «Стоп», тумблер «Сеть», «Отменить» по `rollback_version_id`) и `VaultChatView` («Стоп» + сохранённый `reasoning`)
- [x] **M11** Полная верификация (`cargo check --all-targets`, `cargo test`, `pnpm build`, `pnpm test`, аудит инвариантов 0 нарушений) и финальное ревью ветки
