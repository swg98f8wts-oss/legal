import { useEffect } from "react";
import { CommandPalette } from "@/components/command/CommandPalette";
import { LawPeekPanel } from "@/components/law-peek/LawPeekPanel";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopNavBar } from "@/components/layout/TopNavBar";
import { ConfirmDialogHost } from "@/components/ui/ConfirmDialogHost";
import { ToastHost } from "@/components/ui/ToastHost";
import { ChatView } from "@/features/chat/ChatView";
import { ClientsView } from "@/features/crm/ClientsView";
import { DocumentsHub } from "@/features/documents/DocumentsHub";
import { DocumentEditor } from "@/features/editor/DocumentEditor";
import { LawsView } from "@/features/laws/LawsView";
import { PracticeView } from "@/features/practice/PracticeView";
import { SettingsView } from "@/features/settings/SettingsView";
import { VaultSourcePeekPanel } from "@/features/vault/VaultSourcePeekPanel";
import { VaultView } from "@/features/vault/VaultView";
import { ipc } from "@/lib/ipc";
import { useAppStore } from "@/store/useAppStore";
import { DEFAULT_UI_SCALE, subscribeSystemTheme, useThemeStore } from "@/store/useThemeStore";
import { toast } from "@/store/useToastStore";

export function AppShell() {
  const activeRoute = useAppStore((s) => s.activeRoute);
  const refreshRecents = useAppStore((s) => s.refreshRecents);
  const bumpCorpusVersion = useAppStore((s) => s.bumpCorpusVersion);
  const bumpPracticeVersion = useAppStore((s) => s.bumpPracticeVersion);
  const hydrateFromSettings = useThemeStore((s) => s.hydrateFromSettings);

  useEffect(() => {
    void refreshRecents();
    void ipc
      .getSettings()
      .then((s) => hydrateFromSettings(s.theme, s.reduced_motion, s.ui_scale, s.editor_paper_dark))
      .catch(() => {});
    let unlistenCorpus: (() => void) | null = null;
    let unlistenPractice: (() => void) | null = null;
    if (typeof ipc.onCorpusReady === "function") {
      void ipc.onCorpusReady((loaded) => {
        bumpCorpusVersion();
        toast(`Загружена полная база кодексов РФ (${loaded} ст.)`);
      }).then((fn) => { unlistenCorpus = fn; }).catch(() => {});
    }
    if (typeof ipc.onPracticeReady === "function") {
      void ipc.onPracticeReady((loaded) => {
        bumpPracticeVersion();
        toast(`Загружена база судебной практики (${loaded} актов)`);
      }).then((fn) => { unlistenPractice = fn; }).catch(() => {});
    }
    const unsubTheme = subscribeSystemTheme();
    return () => { unsubTheme(); unlistenCorpus?.(); unlistenPractice?.(); };
  }, [refreshRecents, hydrateFromSettings, bumpCorpusVersion, bumpPracticeVersion]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === "ArrowLeft") { e.preventDefault(); useAppStore.getState().goBack(); return; }
        if (e.key === "ArrowRight") { e.preventDefault(); useAppStore.getState().goForward(); return; }
      }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      const inEditable = e.target instanceof HTMLElement && e.target.isContentEditable;
      if ((key === "b" || e.code === "KeyB") && !inEditable) {
        e.preventDefault();
        useAppStore.getState().toggleSidebar();
      } else if (key === "k" || e.code === "KeyK") {
        e.preventDefault();
        const st = useAppStore.getState();
        st.setCommandPaletteOpen(!st.commandPaletteOpen);
      } else if (key === "=" || key === "+" || e.code === "Equal" || e.code === "NumpadAdd") {
        e.preventDefault();
        const next = useThemeStore.getState().stepUiScale(0.1);
        toast(`Масштаб интерфейса: ${Math.round(next * 100)}%`);
      } else if (key === "-" || e.code === "Minus" || e.code === "NumpadSubtract") {
        e.preventDefault();
        const next = useThemeStore.getState().stepUiScale(-0.1);
        toast(`Масштаб интерфейса: ${Math.round(next * 100)}%`);
      } else if (key === "0" || e.code === "Digit0" || e.code === "Numpad0") {
        e.preventDefault();
        useThemeStore.getState().setUiScale(DEFAULT_UI_SCALE);
        toast(`Масштаб сброшен: ${Math.round(DEFAULT_UI_SCALE * 100)}%`);
      }
    }
    function handleMouseUp(e: MouseEvent) {
      if (e.button === 3) { e.preventDefault(); useAppStore.getState().goBack(); }
      if (e.button === 4) { e.preventDefault(); useAppStore.getState().goForward(); }
    }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  function renderMainView() {
    switch (activeRoute) {
      case "chat": return <ChatView />;
      case "vault": return <VaultView />;
      case "documents": return <DocumentsHub />;
      case "editor": return <DocumentEditor />;
      case "laws": return <LawsView />;
      case "practice": return <PracticeView />;
      case "clients": return <ClientsView />;
      case "settings": return <SettingsView />;
    }
  }

  return (
    <div className="print-flow flex h-full w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar />
      <div className="print-flow flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
        <TopNavBar />
        <main key={activeRoute} className="anim-page-enter print-flow min-h-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)]">
          {renderMainView()}
        </main>
      </div>
      <LawPeekPanel />
      <VaultSourcePeekPanel />
      <CommandPalette />
      <ConfirmDialogHost />
      <ToastHost />
    </div>
  );
}
