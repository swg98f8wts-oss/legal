import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listClients: vi.fn(), upsertClient: vi.fn(), deleteClient: vi.fn(),
  listDocuments: vi.fn(), listClientFiles: vi.fn(), attachClientFile: vi.fn(), deleteClientFile: vi.fn(),
  listChatThreads: vi.fn(), listTemplates: vi.fn(), createFromTemplate: vi.fn(),
  getSettings: vi.fn(), saveSettings: vi.fn(), testAiConnection: vi.fn(),
  listCodes: vi.fn(), syncPravo: vi.fn(), dialogOpen: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: mocks.dialogOpen }));
vi.mock("@/lib/ipc", () => ({ ipc: mocks }));

import { ClientsView } from "@/features/crm/ClientsView";
import { SettingsView } from "@/features/settings/SettingsView";
import { useAppStore } from "@/store/useAppStore";
import { useThemeStore } from "@/store/useThemeStore";

const CLIENT_ALFA = {
  id: "c-alfa", kind: "legal_entity", name: "ООО «Альфа-Логистика»", short_name: "ООО «Альфа»",
  inn: "7707451290", ogrn: "1217700345612", kpp: "770701001", address: "г. Москва, ул. Тверская, 1",
  phone: "+7 (495) 100-20-30", email: "info@alfa.ru", contact_person: "Соколов Д.В.",
  matter_summary: "Взыскание долга по поставке", created_at: "2026-01-10", updated_at: "2026-01-10",
};

const BASE_SETTINGS = {
  theme: "light", reduced_motion: false,
  ai: { mode: "local_demo", base_url: "https://api.openai.com/v1", api_key: "", model: "gpt-4o-mini" },
  lawyer: { full_name: "Петров И.И.", status: "Адвокат", firm_name: "АБ «Право»", phone: "+7 999 000-00-00", email: "p@law.ru", address: "Москва" },
  practice_provider: { mode: "local_sqlite", base_url: "", bearer_token: "" },
};

describe("Client CRM & Settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listClients.mockResolvedValue([CLIENT_ALFA]);
    mocks.upsertClient.mockImplementation(async (p) => ({ ...CLIENT_ALFA, ...p, id: p.id ?? "c-new" }));
    mocks.listDocuments.mockResolvedValue([
      { id: "d-1", title: "Претензия по поставке", doc_type: "pretension", client_id: "c-alfa", template_id: null, content_json: "{}", plain_text: "", claim_amount_kopecks: null, state_duty_kopecks: null, court_type: null, created_at: "2026-02-01", updated_at: "2026-02-01" },
    ]);
    mocks.listClientFiles.mockResolvedValue([
      { id: "f-1", client_id: "c-alfa", filename: "dogovor.pdf", ext: "pdf", disk_path: "/tmp/dogovor.pdf", extracted_text: "", size_bytes: 2048, created_at: "2026-02-01" },
    ]);
    mocks.listChatThreads.mockResolvedValue([
      { id: "t-1", title: "Анализ договора поставки", client_id: "c-alfa", created_at: "2026-02-01", updated_at: "2026-02-01" },
      { id: "t-other", title: "Чужой чат", client_id: "c-other", created_at: "2026-02-01", updated_at: "2026-02-01" },
    ]);
    mocks.listTemplates.mockResolvedValue([
      { id: "tpl-claim", name: "Исковое заявление", category: "claim", is_builtin: true, content_json: "{}", variables: ["client.name"], created_at: "", updated_at: "" },
    ]);
    mocks.createFromTemplate.mockResolvedValue({ id: "d-created", title: "Исковое заявление", doc_type: "claim", client_id: "c-alfa", template_id: "tpl-claim", content_json: "{}", plain_text: "", claim_amount_kopecks: null, state_duty_kopecks: null, court_type: null, created_at: "", updated_at: "" });
    mocks.getSettings.mockResolvedValue(BASE_SETTINGS);
    mocks.saveSettings.mockImplementation(async (s) => s);
    mocks.testAiConnection.mockResolvedValue("Соединение установлено");
    mocks.listCodes.mockResolvedValue(Array.from({ length: 12 }, (_, i) => ({ id: `C_${i}`, short_code: `К${i}`, title: `Кодекс ${i}`, full_title: "", category: "", edition_date: "", source: "", is_bundled: true, article_count: 10 })));
    useAppStore.setState({ activeRoute: "clients", activeClientId: null, activeDocId: null, activeThreadId: null });
    useThemeStore.setState({ theme: "light", reducedMotion: false });
  });

  afterEach(() => cleanup());

  it("displays client profile with linked documents, files, chats and creates a client-bound document from template", async () => {
    render(<ClientsView />);
    fireEvent.click(await screen.findByText("ООО «Альфа-Логистика»"));

    expect(await screen.findByText("Претензия по поставке")).toBeTruthy();
    expect(screen.getByText("dogovor.pdf")).toBeTruthy();
    expect(screen.getByText("Анализ договора поставки")).toBeTruthy();
    expect(screen.queryByText("Чужой чат")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Создать документ" }));
    fireEvent.click(await screen.findByRole("button", { name: "Исковое заявление" }));

    await waitFor(() => expect(mocks.createFromTemplate).toHaveBeenCalledTimes(1));
    expect(mocks.createFromTemplate).toHaveBeenCalledWith(
      "tpl-claim", null, "c-alfa",
      expect.objectContaining({
        "client.name": "ООО «Альфа-Логистика»", "client.inn": "7707451290",
        "client.ogrn": "1217700345612", "client.address": "г. Москва, ул. Тверская, 1",
        "client.phone": "+7 (495) 100-20-30", "lawyer.name": "Петров И.И.",
      }),
    );
    expect(useAppStore.getState().activeDocId).toBe("d-created");
    expect(useAppStore.getState().activeRoute).toBe("editor");
  });

  it("creates a new client via ClientFormModal", async () => {
    render(<ClientsView />);
    fireEvent.click(await screen.findByRole("button", { name: /Новый доверитель/i }));

    fireEvent.change(screen.getByLabelText("Наименование или ФИО"), { target: { value: "ИП Смирнов А.В." } });
    fireEvent.change(screen.getByLabelText("ИНН"), { target: { value: "771234567890" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() =>
      expect(mocks.upsertClient).toHaveBeenCalledWith(expect.objectContaining({ name: "ИП Смирнов А.В.", inn: "771234567890" })),
    );
  });

  it("switches theme, palette/accent, reducedMotion, configures OpenAI, PracticeProvider, and saves lawyer requisites in Claude-style SettingsView", async () => {
    render(<SettingsView />);
    await waitFor(() => expect(mocks.getSettings).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: "Тёмная" }));
    expect(useThemeStore.getState().theme).toBe("dark");
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ theme: "dark" })));

    fireEvent.click(screen.getByRole("button", { name: "Графит Claude" }));
    expect(useThemeStore.getState().palette).toBe("claude");
    expect(document.documentElement.getAttribute("data-palette")).toBe("claude");

    fireEvent.click(screen.getByRole("button", { name: "Терракота" }));
    expect(useThemeStore.getState().accent).toBe("terracotta");
    expect(document.documentElement.getAttribute("data-accent")).toBe("terracotta");

    fireEvent.click(screen.getByRole("button", { name: "120%" }));
    expect(useThemeStore.getState().uiScale).toBe(1.2);
    fireEvent.click(screen.getByRole("button", { name: "Тёмный лист" }));
    expect(useThemeStore.getState().editorPaperDark).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Белый лист" }));
    expect(useThemeStore.getState().editorPaperDark).toBe(false);

    fireEvent.click(screen.getByRole("switch", { name: "Уменьшить анимации" }));
    expect(useThemeStore.getState().reducedMotion).toBe(true);

    // Switch to AI tab
    fireEvent.click(screen.getByRole("button", { name: "ИИ и модели" }));
    fireEvent.change(screen.getByLabelText("Провайдер ИИ"), { target: { value: "openai" } });
    fireEvent.change(screen.getByLabelText("Base URL ИИ"), { target: { value: "https://llm.local/v1" } });
    fireEvent.change(screen.getByLabelText("API-ключ ИИ"), { target: { value: "sk-test-123" } });
    fireEvent.change(screen.getByLabelText("Модель"), { target: { value: "gpt-4o" } });
    fireEvent.click(screen.getByRole("button", { name: "Проверить соединение" }));
    expect(await screen.findByText("Соединение установлено")).toBeTruthy();

    // Switch to Editor tab
    fireEvent.click(screen.getByRole("button", { name: "Редактор документов" }));
    expect(screen.getByLabelText("Шрифт документа по умолчанию")).toBeTruthy();

    // Search filters directly to Legal DB tab
    fireEvent.change(screen.getByLabelText("Поиск по настройкам"), { target: { value: "pravo" } });
    fireEvent.click(screen.getByRole("button", { name: "Внешний REST API" }));
    fireEvent.change(screen.getByLabelText("URL API практики"), { target: { value: "https://practice.local" } });
    fireEvent.change(screen.getByLabelText("Ключ доступа API практики"), { target: { value: "tok-99" } });

    // Clear search and switch to Lawyer Profile tab
    fireEvent.click(screen.getByRole("button", { name: "Очистить поиск" }));
    fireEvent.click(screen.getByRole("button", { name: "Профиль юриста" }));
    fireEvent.change(screen.getByLabelText("ФИО юриста"), { target: { value: "Сидоров В.П." } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить реквизиты" }));

    await waitFor(() =>
      expect(mocks.saveSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({
          theme: "dark", reduced_motion: true,
          ai: expect.objectContaining({ mode: "openai", base_url: "https://llm.local/v1", api_key: "sk-test-123", model: "gpt-4o" }),
          practice_provider: expect.objectContaining({ mode: "remote_rest", base_url: "https://practice.local", bearer_token: "tok-99" }),
          lawyer: expect.objectContaining({ full_name: "Сидоров В.П." }),
        }),
      ),
    );
  });
});
