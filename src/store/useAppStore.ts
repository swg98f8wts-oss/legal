import { create } from "zustand";
import { ipc } from "@/lib/ipc";
import type { ChatThreadRecord, DocumentRecord, LawPeekRef, VaultPeekRef, VaultSubView } from "@/types/legal";

export type AppRoute =
  | "chat"
  | "vault"
  | "documents"
  | "editor"
  | "laws"
  | "practice"
  | "clients"
  | "settings";

export interface NavEntry {
  route: AppRoute;
  activeDocId: string | null;
  activeThreadId: string | null;
  activeClientId: string | null;
  activeVaultId: string | null;
  practiceArticleFilter: string | null;
}

const INITIAL_NAV: NavEntry = {
  route: "chat",
  activeDocId: null,
  activeThreadId: null,
  activeClientId: null,
  activeVaultId: null,
  practiceArticleFilter: null,
};

function sameEntry(a: NavEntry, b: NavEntry): boolean {
  return (
    a.route === b.route &&
    a.activeDocId === b.activeDocId &&
    a.activeThreadId === b.activeThreadId &&
    a.activeClientId === b.activeClientId &&
    a.activeVaultId === b.activeVaultId &&
    a.practiceArticleFilter === b.practiceArticleFilter
  );
}

function pushNav(state: AppState, next: Partial<NavEntry>): Partial<AppState> {
  const entry: NavEntry = {
    route: next.route ?? state.activeRoute,
    activeDocId: next.activeDocId !== undefined ? next.activeDocId : state.activeDocId,
    activeThreadId: next.activeThreadId !== undefined ? next.activeThreadId : state.activeThreadId,
    activeClientId: next.activeClientId !== undefined ? next.activeClientId : state.activeClientId,
    activeVaultId: next.activeVaultId !== undefined ? next.activeVaultId : state.activeVaultId,
    practiceArticleFilter:
      next.practiceArticleFilter !== undefined ? next.practiceArticleFilter : state.practiceArticleFilter,
  };
  const current = state.navHistory[state.navIndex];
  const base = {
    activeRoute: entry.route,
    activeDocId: entry.activeDocId,
    activeThreadId: entry.activeThreadId,
    activeClientId: entry.activeClientId,
    activeVaultId: entry.activeVaultId,
    practiceArticleFilter: entry.practiceArticleFilter,
  };
  if (current && sameEntry(current, entry)) return base;
  const trimmed = state.navHistory.slice(0, state.navIndex + 1).slice(-39);
  const navHistory = [...trimmed, entry];
  return { ...base, navHistory, navIndex: navHistory.length - 1 };
}

export interface AppState {
  activeRoute: AppRoute;
  navHistory: NavEntry[];
  navIndex: number;
  sidebarCollapsed: boolean;
  activeDocId: string | null;
  activeThreadId: string | null;
  activeClientId: string | null;
  activeVaultId: string | null;
  vaultSubView: VaultSubView;
  activeVaultAnalysisId: string | null;
  activeVaultThreadId: string | null;
  lawPeek: LawPeekRef | null;
  vaultPeek: VaultPeekRef | null;
  practiceArticleFilter: string | null;
  pendingChatPrompt: string | null;
  editorInsertText: ((text: string) => void) | null;
  commandPaletteOpen: boolean;
  recentThreads: ChatThreadRecord[];
  recentDocs: DocumentRecord[];
  corpusVersion: number;
  practiceVersion: number;

  setRoute: (route: AppRoute) => void;
  goBack: () => void;
  goForward: () => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  openDocument: (docId: string) => void;
  openThread: (threadId: string | null) => void;
  openClient: (clientId: string | null) => void;
  openVault: (vaultId: string | null) => void;
  setVaultSubView: (view: VaultSubView, ids?: { analysisId?: string | null; threadId?: string | null }) => void;
  openLawPeek: (ref: LawPeekRef) => void;
  closeLawPeek: () => void;
  openVaultPeek: (ref: VaultPeekRef) => void;
  closeVaultPeek: () => void;
  openPracticeForArticle: (articleQuery: string) => void;
  setPracticeArticleFilter: (articleQuery: string | null) => void;
  openChatWithPrompt: (prompt: string) => void;
  consumePendingChatPrompt: () => string | null;
  setEditorInsertText: (fn: ((text: string) => void) | null) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  bumpCorpusVersion: () => void;
  bumpPracticeVersion: () => void;
  deleteThread: (threadId: string) => Promise<void>;
  refreshRecents: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  activeRoute: "chat",
  navHistory: [INITIAL_NAV],
  navIndex: 0,
  sidebarCollapsed: false,
  activeDocId: null,
  activeThreadId: null,
  activeClientId: null,
  activeVaultId: null,
  vaultSubView: "files",
  activeVaultAnalysisId: null,
  activeVaultThreadId: null,
  lawPeek: null,
  vaultPeek: null,
  practiceArticleFilter: null,
  pendingChatPrompt: null,
  editorInsertText: null,
  commandPaletteOpen: false,
  recentThreads: [],
  recentDocs: [],
  corpusVersion: 0,
  practiceVersion: 0,

  setRoute: (route) => set((s) => pushNav(s, { route })),

  goBack: () => set((s) => {
    if (s.navIndex <= 0) return s;
    const e = s.navHistory[s.navIndex - 1];
    return { navIndex: s.navIndex - 1, activeRoute: e.route, activeDocId: e.activeDocId, activeThreadId: e.activeThreadId, activeClientId: e.activeClientId, activeVaultId: e.activeVaultId, practiceArticleFilter: e.practiceArticleFilter };
  }),
  goForward: () => set((s) => {
    if (s.navIndex >= s.navHistory.length - 1) return s;
    const e = s.navHistory[s.navIndex + 1];
    return { navIndex: s.navIndex + 1, activeRoute: e.route, activeDocId: e.activeDocId, activeThreadId: e.activeThreadId, activeClientId: e.activeClientId, activeVaultId: e.activeVaultId, practiceArticleFilter: e.practiceArticleFilter };
  }),

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  openDocument: (docId) => set((s) => pushNav(s, { route: "editor", activeDocId: docId })),
  openThread: (threadId) => set((s) => pushNav(s, { route: "chat", activeThreadId: threadId })),
  openClient: (clientId) => set((s) => pushNav(s, { route: "clients", activeClientId: clientId })),
  openVault: (vaultId) =>
    set((s) => ({
      ...pushNav(s, { route: "vault", activeVaultId: vaultId }),
      vaultSubView: "files",
      activeVaultAnalysisId: null,
      activeVaultThreadId: null,
    })),
  setVaultSubView: (view, ids) =>
    set((s) => ({
      vaultSubView: view,
      activeVaultAnalysisId: ids?.analysisId !== undefined ? ids.analysisId : s.activeVaultAnalysisId,
      activeVaultThreadId: ids?.threadId !== undefined ? ids.threadId : s.activeVaultThreadId,
    })),
  openLawPeek: (ref) => set({ lawPeek: ref, vaultPeek: null }),
  closeLawPeek: () => set({ lawPeek: null }),
  openVaultPeek: (ref) => set({ vaultPeek: ref, lawPeek: null }),
  closeVaultPeek: () => set({ vaultPeek: null }),
  openPracticeForArticle: (articleQuery) =>
    set((s) => pushNav(s, { route: "practice", practiceArticleFilter: articleQuery })),
  setPracticeArticleFilter: (articleQuery) => set({ practiceArticleFilter: articleQuery }),
  openChatWithPrompt: (prompt) =>
    set((s) => ({ ...pushNav(s, { route: "chat", activeThreadId: null }), pendingChatPrompt: prompt })),
  consumePendingChatPrompt: () => {
    const val = get().pendingChatPrompt;
    if (val !== null) set({ pendingChatPrompt: null });
    return val;
  },
  setEditorInsertText: (fn) => set({ editorInsertText: fn }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  bumpCorpusVersion: () => set((s) => ({ corpusVersion: s.corpusVersion + 1 })),
  bumpPracticeVersion: () => set((s) => ({ practiceVersion: s.practiceVersion + 1 })),
  deleteThread: async (threadId) => {
    if (typeof ipc.deleteChatThread === "function") {
      await ipc.deleteChatThread(threadId);
    }
    set((s) => ({
      activeThreadId: s.activeThreadId === threadId ? null : s.activeThreadId,
      recentThreads: s.recentThreads.filter((t) => t.id !== threadId),
    }));
    await get().refreshRecents();
  },
  refreshRecents: async () => {
    try {
      const [threads, docs] = await Promise.all([ipc.listChatThreads(null), ipc.listDocuments(null, null)]);
      set({ recentThreads: threads.slice(0, 6), recentDocs: docs.slice(0, 6) });
    } catch {
      // Non-fatal in browser preview
    }
  },
}));
