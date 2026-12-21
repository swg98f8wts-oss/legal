import { useEffect } from "react";
import { CommandPalette } from "@/components/command/CommandPalette";
import { LawPeekPanel } from "@/components/law-peek/LawPeekPanel";
import { Sidebar } from "@/components/layout/Sidebar";
import { ChatView } from "@/features/chat/ChatView";
import { DocumentsHub } from "@/features/documents/DocumentsHub";
import { DocumentEditor } from "@/features/editor/DocumentEditor";
import { ipc } from "@/lib/ipc";
import { useAppStore, type AppRoute } from "@/store/useAppStore";
import { subscribeSystemTheme, useThemeStore } from "@/store/useThemeStore";

const ROUTE_TITLES: Record<AppRoute, { heading: string; subtitle: string }> = {
  chat: {
    heading: "Legal",
    subtitle: "Спросите норму права, составьте иск или проверьте договор.",
  },
  documents: {
    heading: "Документы",
    subtitle: "Реестр документов и шаблонов.",
  },
  editor: {
    heading: "Редактор документа",
    subtitle: "Рабочий лист A4.",
  },
  laws: {
    heading: "Законы",
    subtitle: "Справочник кодексов РФ и официальных публикаций.",
  },
  practice: {
    heading: "Судебная практика",
    subtitle: "Позиции судов и поиск по делам.",
  },
  clients: {
    heading: "Доверители",
    subtitle: "Реквизиты, дела и прикреплённые файлы.",
  },
  settings: {
    heading: "Настройки",
    subtitle: "Тема оформления, профиль юриста и подключение ИИ.",
  },
};

function RoutePlaceholder({ route }: { route: AppRoute }) {
  const { heading, subtitle } = ROUTE_TITLES[route];
  return (
    <section className="mx-auto flex h-full w-full max-w-[720px] flex-col items-center justify-center gap-3 px-8 text-center">
      <h1 className="text-[32px] leading-[1.15] font-normal text-[var(--text-primary)]">
        {heading}
      </h1>
      <p className="text-[15px] leading-[1.45] font-normal text-[var(--text-muted)]">
        {subtitle}
      </p>
    </section>
  );
}

export function AppShell() {
  const activeRoute = useAppStore((s) => s.activeRoute);
  const refreshRecents = useAppStore((s) => s.refreshRecents);
  const hydrateFromSettings = useThemeStore((s) => s.hydrateFromSettings);

  useEffect(() => {
    void refreshRecents();
    void ipc
      .getSettings()
      .then((settings) => {
        hydrateFromSettings(settings.theme, settings.reduced_motion);
      })
      .catch(() => {});
    return subscribeSystemTheme();
  }, [refreshRecents, hydrateFromSettings]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === "b" || e.code === "KeyB") {
        e.preventDefault();
        useAppStore.getState().toggleSidebar();
      } else if (key === "k" || e.code === "KeyK") {
        e.preventDefault();
        const state = useAppStore.getState();
        state.setCommandPaletteOpen(!state.commandPaletteOpen);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div className="flex h-full w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar />
      <main className="min-w-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)]">
        {activeRoute === "chat" ? (
          <ChatView />
        ) : activeRoute === "documents" ? (
          <DocumentsHub />
        ) : activeRoute === "editor" ? (
          <DocumentEditor />
        ) : (
          <RoutePlaceholder route={activeRoute} />
        )}
      </main>
      <LawPeekPanel />
      <CommandPalette />
    </div>
  );
}
