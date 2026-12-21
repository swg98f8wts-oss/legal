import { create } from "zustand";
import { ipc } from "@/lib/ipc";
import type { ChatThreadRecord, DocumentRecord, LawPeekRef } from "@/types/legal";

export type AppRoute =
  | "chat"
  | "documents"
  | "editor"
  | "laws"
  | "practice"
  | "clients"
  | "settings";

export interface AppState {
  activeRoute: AppRoute;
  sidebarCollapsed: boolean;
  activeDocId: string | null;
  activeThreadId: string | null;
  activeClientId: string | null;
  lawPeek: LawPeekRef | null;
  editorInsertText: ((text: string) => void) | null;
  commandPaletteOpen: boolean;
  recentThreads: ChatThreadRecord[];
  recentDocs: DocumentRecord[];

  setRoute: (route: AppRoute) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  openDocument: (docId: string) => void;
  openThread: (threadId: string | null) => void;
  openClient: (clientId: string) => void;
  openLawPeek: (ref: LawPeekRef) => void;
  closeLawPeek: () => void;
  setEditorInsertText: (fn: ((text: string) => void) | null) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  refreshRecents: () => Promise<void>;
}

export const useAppStore = create<AppState>((set) => ({
  activeRoute: "chat",
  sidebarCollapsed: false,
  activeDocId: null,
  activeThreadId: null,
  activeClientId: null,
  lawPeek: null,
  editorInsertText: null,
  commandPaletteOpen: false,
  recentThreads: [],
  recentDocs: [],

  setRoute: (route) => set({ activeRoute: route }),

  toggleSidebar: () =>
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

  openDocument: (docId) =>
    set({ activeDocId: docId, activeRoute: "editor" }),

  openThread: (threadId) =>
    set({ activeThreadId: threadId, activeRoute: "chat" }),

  openClient: (clientId) =>
    set({ activeClientId: clientId, activeRoute: "clients" }),

  openLawPeek: (ref) => set({ lawPeek: ref }),

  closeLawPeek: () => set({ lawPeek: null }),

  setEditorInsertText: (fn) => set({ editorInsertText: fn }),

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),

  refreshRecents: async () => {
    try {
      const [threads, docs] = await Promise.all([
        ipc.listChatThreads(null),
        ipc.listDocuments(null, null),
      ]);
      set({
        recentThreads: threads.slice(0, 6),
        recentDocs: docs.slice(0, 6),
      });
    } catch {
      // Non-fatal in browser preview or before DB init
    }
  },
}));
