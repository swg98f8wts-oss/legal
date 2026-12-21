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
- [ ] **Task 5** Rust Core: калькуляторы госпошлины (259-ФЗ 333.19/333.21 + ЗоЗПП) и неустойки / ст. 395 ГК РФ
- [ ] **Task 6** Rust Core: экспорт `.docx` (`docx-rs`), импорт `.docx`/`.txt`/`.md`/`.pdf`, `pravo.gov.ru` и `PracticeProvider`
- [ ] **Task 7** Rust Core: `Agent Tool Bus`, Local Demo Agent, OpenAI SSE + `document_versions` + Tauri IPC
- [ ] **Task 8** UI Shell: типизированный IPC, Zustand, сворачиваемый сайдбар (`Ctrl+B`), темы, палитра `Ctrl+K`
- [ ] **Task 9** UI: главный экран ИИ-чата (Harvey-стиль, вложения, `ToolCallTrace`, `GeneratedDocCard`, отмена правки ИИ)
- [ ] **Task 10** UI: реестр документов/шаблонов, редактор TipTap A4, `Ctrl+Click` Law Peek + «Практика», калькуляторы, автошапки
- [ ] **Task 11** UI: справочник законов (`pravo.gov.ru`), судебная практика, простая CRM, настройки
- [ ] **Task 12** Сквозная проверка, аудит инвариантов, сборка и `walkthrough.md`
