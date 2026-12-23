import type { ReviewColumnInput, VaultDocCategory } from "@/types/legal";

export interface CategoryMeta {
  id: VaultDocCategory;
  label: string;
  dotClass: string;
}

export const VAULT_CATEGORIES: CategoryMeta[] = [
  { id: "court_decision", label: "Судебное решение", dotClass: "bg-red-700/75 dark:bg-red-400/80" },
  { id: "case_material", label: "Материалы дела", dotClass: "bg-stone-500 dark:bg-stone-400" },
  { id: "procedural", label: "Процессуальный документ", dotClass: "bg-amber-700/75 dark:bg-amber-400/80" },
  { id: "correspondence", label: "Переписка", dotClass: "bg-sky-700/70 dark:bg-sky-400/80" },
  { id: "expert_opinion", label: "Заключение эксперта", dotClass: "bg-emerald-700/75 dark:bg-emerald-400/80" },
  { id: "contract", label: "Договор", dotClass: "bg-orange-700/75 dark:bg-orange-400/80" },
];

export function getCategoryMeta(id: string): CategoryMeta {
  return VAULT_CATEGORIES.find((c) => c.id === id) ?? VAULT_CATEGORIES[1];
}

export interface ReviewPreset {
  id: string;
  label: string;
  description: string;
  columns: ReviewColumnInput[];
}

export const REVIEW_TABLE_PRESETS: ReviewPreset[] = [
  {
    id: "court_decisions",
    label: "Судебные решения",
    description: "Суд, номер дела, ключевой вывод, применённые нормы и результат спора",
    columns: [
      { id: "case_ref", name: "Суд и дело", prompt: "Наименование суда, номер дела и дата судебного акта" },
      { id: "holding", name: "Ключевой вывод суда", prompt: "Главный правовой вывод суда по существу спора" },
      { id: "norms", name: "Применённые нормы", prompt: "Статьи законов, кодексов и Постановлений Пленума ВС РФ" },
      { id: "outcome", name: "Итог / сумма", prompt: "Резолютивная часть: удовлетворено или отказано, взысканные суммы" },
    ],
  },
  {
    id: "contracts",
    label: "Проверка договоров",
    description: "Стороны, предмет, цена, ответственность и риски",
    columns: [
      { id: "parties", name: "Стороны и дата", prompt: "Стороны договора, номер и дата заключения" },
      { id: "price", name: "Цена и сроки", prompt: "Сумма договора, порядок оплаты и сроки исполнения" },
      { id: "liability", name: "Ответственность", prompt: "Неустойка, штрафы, ограничения ответственности, подсудность" },
      { id: "risks", name: "Риски и расхождения", prompt: "Невыгодные условия, пробелы или противоречия для проверки юристом" },
    ],
  },
  {
    id: "evidence",
    label: "Оценка доказательств",
    description: "Ключевые факты, даты, слабые места и вопросы для проверки",
    columns: [
      { id: "facts", name: "Подтверждаемые факты", prompt: "Какие юридически значимые обстоятельства подтверждает документ" },
      { id: "dates", name: "Ключевые даты", prompt: "Основные даты, сроки, периоды в документе" },
      { id: "gaps", name: "Слабые места / риски", prompt: "Противоречия, отсутствие подписей/печатей или процессуальные риски" },
    ],
  },
];

export function formatBytesRu(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function formatFileCountRu(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} файл`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} файла`;
  return `${count} файлов`;
}

export function formatShortDateRu(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
  } catch {
    return iso.slice(0, 10);
  }
}
