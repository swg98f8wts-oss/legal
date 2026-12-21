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
  practiceArticleFilter: string | null;
  pendingChatPrompt: string | null;
  editorInsertText: ((text: string) => void) | null;
  commandPaletteOpen: boolean;
  recentThreads: ChatThreadRecord[];
  recentDocs: DocumentRecord[];

  setRoute: (route: AppRoute) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  openDocument: (docId: string) => void;
  openThread: (threadId: string | null) => void;
  openClient: (clientId: string | null) => void;
  openLawPeek: (ref: LawPeekRef) => void;
  closeLawPeek: () => void;
  openPracticeForArticle: (articleQuery: string) => void;
  setPracticeArticleFilter: (articleQuery: string | null) => void;
  openChatWithPrompt: (prompt: string) => void;
  consumePendingChatPrompt: () => string | null;
  setEditorInsertText: (fn: ((text: string) => void) | null) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  refreshRecents: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  activeRoute: "chat",
  sidebarCollapsed: false,
  activeDocId: null,
  activeThreadId: null,
  activeClientId: null,
  lawPeek: null,
  practiceArticleFilter: null,
  pendingChatPrompt: null,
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

  openPracticeForArticle: (articleQuery) =>
    set({ practiceArticleFilter: articleQuery, activeRoute: "practice" }),

  setPracticeArticleFilter: (articleQuery) =>
    set({ practiceArticleFilter: articleQuery }),

  openChatWithPrompt: (prompt) =>
    set({ activeThreadId: null, pendingChatPrompt: prompt, activeRoute: "chat" }),

  consumePendingChatPrompt: () => {
    const val = get().pendingChatPrompt;
    if (val !== null) set({ pendingChatPrompt: null });
    return val;
  },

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
