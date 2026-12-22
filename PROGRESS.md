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
