import type { ComponentType, SVGProps } from "react";
import { Book, PageEdit, Palette, Sparks, User } from "iconoir-react";

export type SettingsTabId = "appearance" | "lawyer" | "ai" | "editor" | "legal_db";

export interface SettingsTabDef {
  id: SettingsTabId;
  label: string;
  group: 1 | 2 | 3;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  keywords: string;
}

export const SETTINGS_TABS: SettingsTabDef[] = [
  {
    id: "appearance",
    label: "Внешний вид",
    group: 1,
    Icon: Palette,
    keywords: "тема светлая тёмная системная цвет палитра акцент граффит клауд сланец шрифт плотность масштаб анимации лист a4",
  },
  {
    id: "lawyer",
    label: "Профиль юриста",
    group: 1,
    Icon: User,
    keywords: "профиль фио имя статус адвокат бюро фирма телефон email адрес реквизиты приветствие аватар",
  },
  {
    id: "ai",
    label: "ИИ и модели",
    group: 2,
    Icon: Sparks,
    keywords: "ии провайдер openai anthropic claude gigachat сбер cloud.ru gemini deepseek openrouter ollama ключ модель base url tls oauth веб-поиск tavily serper brave яндекс",
  },
  {
    id: "editor",
    label: "Редактор документов",
    group: 2,
    Icon: PageEdit,
    keywords: "редактор a4 бумага лист шрифт times new roman поля гост word орфография автосохранение документ",
  },
  {
    id: "legal_db",
    label: "Правовые базы",
    group: 3,
    Icon: Book,
    keywords: "кодексы законы pravo.gov.ru синхронизация судебная практика sqlite rest api база",
  },
];
