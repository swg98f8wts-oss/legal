import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGlobalSearch, mockListThreads, mockListDocuments, mockGetSettings } =
  vi.hoisted(() => ({
    mockGlobalSearch: vi.fn(),
    mockListThreads: vi.fn(),
    mockListDocuments: vi.fn(),
    mockGetSettings: vi.fn(),
  }));

vi.mock("@/lib/ipc", () => ({
  ipc: {
    globalSearch: mockGlobalSearch,
    listChatThreads: mockListThreads,
    listDocuments: mockListDocuments,
    getSettings: mockGetSettings,
  },
}));

import { App } from "@/App";
import { useAppStore } from "@/store/useAppStore";

function collectSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts") && !entry.name.endsWith(".test.tsx")) {
      files.push(full);
    }
  }
  return files;
}

describe("AppShell & CommandPalette", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGlobalSearch.mockResolvedValue([
      {
        entity: "article",
        id: "GK_RF:395",
        title: "Ст. 395 ГК РФ — Ответственность за неисполнение денежного обязательства",
        subtitle: "GK_RF",
        extra: "395",
      },
    ]);
    mockListThreads.mockResolvedValue([]);
    mockListDocuments.mockResolvedValue([]);
    mockGetSettings.mockResolvedValue({
      theme: "light",
      reduced_motion: false,
      ai: { mode: "local_demo", base_url: "", api_key: "", model: "gpt-4o-mini" },
      lawyer: { full_name: "", status: "", firm_name: "", phone: "", email: "", address: "" },
      practice_provider: { mode: "local_sqlite", base_url: "", bearer_token: "" },
    });
    useAppStore.setState({
      activeRoute: "chat",
      sidebarCollapsed: false,
      activeDocId: null,
      activeThreadId: null,
      activeClientId: null,
      lawPeek: null,
      commandPaletteOpen: false,
      recentThreads: [],
      recentDocs: [],
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("defaults to the chat route (AI Assistant Home)", async () => {
    render(<App />);
    await waitFor(() => expect(mockGetSettings).toHaveBeenCalled());
    expect(useAppStore.getState().activeRoute).toBe("chat");
    const navBtn = screen.getByRole("button", { name: "Ассистент" });
    expect(navBtn.getAttribute("aria-current")).toBe("page");
  });

  it("toggles sidebarCollapsed (240px <-> 56px) via button click and Ctrl+B", async () => {
    render(<App />);
    await waitFor(() => expect(mockGetSettings).toHaveBeenCalled());
    const sidebar = screen.getByTestId("app-sidebar");
    expect(sidebar.style.width).toBe("240px");

    const toggleBtn = screen.getByRole("button", { name: "Свернуть боковую панель" });
    expect(screen.getByText("Legal")).toBeTruthy();
    fireEvent.click(toggleBtn);
    expect(useAppStore.getState().sidebarCollapsed).toBe(true);
    expect(sidebar.style.width).toBe("56px");
    expect(screen.queryByText("Legal")).toBeNull();
    expect(screen.getByRole("button", { name: "Развернуть боковую панель" })).toBeTruthy();

    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(useAppStore.getState().sidebarCollapsed).toBe(false);
    expect(sidebar.style.width).toBe("240px");

    fireEvent.click(screen.getByRole("button", { name: "Законы" }));
    expect(useAppStore.getState().activeRoute).toBe("laws");
    fireEvent.click(screen.getByRole("button", { name: "Назад" }));
    expect(useAppStore.getState().activeRoute).toBe("chat");
    fireEvent.click(screen.getByRole("button", { name: "Вперёд" }));
    expect(useAppStore.getState().activeRoute).toBe("laws");
  });

  it("opens CommandPalette on Ctrl+K and queries ipc.globalSearch when typing", async () => {
    render(<App />);
    expect(screen.queryByRole("dialog", { name: "Быстрый поиск" })).toBeNull();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const dialog = await screen.findByRole("dialog", { name: "Быстрый поиск" });
    expect(dialog).toBeTruthy();

    const input = screen.getByPlaceholderText("Поиск по законам, документам, практике и доверителям...");
    fireEvent.change(input, { target: { value: "395" } });

    await waitFor(() => {
      expect(mockGlobalSearch).toHaveBeenCalledWith("395", 6);
    });

    const hit = await screen.findByText(/Ст\. 395 ГК РФ/);
    fireEvent.click(hit);
    expect(useAppStore.getState().commandPaletteOpen).toBe(false);
    expect(useAppStore.getState().lawPeek).toEqual({ codeId: "GK_RF", articleNum: "395" });

    fireEvent.keyDown(window, { key: "л", code: "KeyK", ctrlKey: true });
    expect(await screen.findByRole("dialog", { name: "Быстрый поиск" })).toBeTruthy();
  });

  it("imports zero non-Iconoir icon libraries across src/", () => {
    const srcRoot = path.resolve(process.cwd(), "src");
    const files = collectSourceFiles(srcRoot);
    const forbidden =
      /from\s+["'](lucide-react|@heroicons\/|react-icons|phosphor-react|@phosphor-icons\/|@tabler\/icons|@radix-ui\/react-icons)/;

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `Forbidden icon import in ${file}`).not.toMatch(forbidden);
    }
  });
});
