import { useState } from "react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { applyTheme, getStoredTheme, type ThemeMode } from "@/lib/theme";

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: "light", label: "Светлая" },
  { value: "dark", label: "Тёмная" },
  { value: "system", label: "Системная" },
];

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const [query, setQuery] = useState("");

  function handleThemeChange(mode: ThemeMode) {
    setTheme(mode);
    applyTheme(mode);
  }

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="flex h-12 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4">
        <BrandLogo size={22} showWordmark />
        <div className="flex items-center gap-1">
          {THEME_OPTIONS.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant={theme === option.value ? "primary" : "ghost"}
              onClick={() => handleThemeChange(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[680px] flex-1 flex-col items-center justify-center gap-6 px-6">
        <h1 className="text-[36px] leading-[1.15] font-normal text-[var(--text-primary)]">
          Legal
        </h1>
        <div className="flex w-full items-center gap-2">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Спросите или поручите задачу..."
            aria-label="Запрос"
          />
          <Button variant="primary">Отправить</Button>
        </div>
      </main>
    </div>
  );
}
