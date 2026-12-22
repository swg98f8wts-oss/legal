import { useEffect } from "react";
import { CommandPalette } from "@/components/command/CommandPalette";
import { LawPeekPanel } from "@/components/law-peek/LawPeekPanel";
import { Sidebar } from "@/components/layout/Sidebar";
import { ChatView } from "@/features/chat/ChatView";
import { ClientsView } from "@/features/crm/ClientsView";
import { DocumentsHub } from "@/features/documents/DocumentsHub";
import { DocumentEditor } from "@/features/editor/DocumentEditor";
import { LawsView } from "@/features/laws/LawsView";
import { PracticeView } from "@/features/practice/PracticeView";
import { SettingsView } from "@/features/settings/SettingsView";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { subscribeSystemTheme, useThemeStore } from "@/store/useThemeStore";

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

  function renderMainView() {
    switch (activeRoute) {
      case "chat":
        return <ChatView />;
      case "documents":
        return <DocumentsHub />;
      case "editor":
        return <DocumentEditor />;
      case "laws":
        return <LawsView />;
      case "practice":
        return <PracticeView />;
      case "clients":
        return <ClientsView />;
      case "settings":
        return <SettingsView />;
    }
  }

  return (
    <div className="print-flow flex h-full w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar />
      <main className="min-w-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)]">
        {renderMainView()}
      </main>
      <LawPeekPanel />
      <CommandPalette />
    </div>
  );
}
