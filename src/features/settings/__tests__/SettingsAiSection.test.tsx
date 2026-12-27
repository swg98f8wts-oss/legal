import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiConfig } from "@/types/legal";

const mocks = vi.hoisted(() => ({
  testAiConnection: vi.fn(),
  testWebSearch: vi.fn(),
}));

vi.mock("@/lib/ipc", () => ({
  ipc: {
    testAiConnection: mocks.testAiConnection,
    testWebSearch: mocks.testWebSearch,
  },
}));

import { SettingsAiSection } from "@/features/settings/SettingsAiSection";

function Harness({ initial }: { initial: AiConfig }) {
  const [ai, setAi] = useState<AiConfig>(initial);
  return <SettingsAiSection ai={ai} saving={false} onChange={setAi} onSave={() => {}} />;
}

describe("SettingsAiSection (Multi-Provider & Hybrid Web Search)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.testAiConnection.mockResolvedValue("Подключение успешно проверено");
    mocks.testWebSearch.mockResolvedValue({ provider_used: "yandex", items: [{ title: "ЦБ", url: "https://cbr.ru", snippet: "16%" }] });
  });

  afterEach(() => cleanup());

  it("preserves per-provider API keys in saved_profiles when switching between OpenAI, Anthropic, GigaChat and back", () => {
    render(
      <Harness
        initial={{
          mode: "openai",
          provider: "openai_compat",
          base_url: "https://api.openai.com/v1",
          api_key: "sk-openai",
          model: "gpt-4o",
        }}
      />,
    );

    const providerSelect = screen.getByLabelText("Провайдер ИИ") as HTMLSelectElement;
    expect((screen.getByLabelText("API-ключ ИИ") as HTMLInputElement).value).toBe("sk-openai");

    fireEvent.change(providerSelect, { target: { value: "anthropic" } });
    const keyInput = screen.getByLabelText("API-ключ ИИ") as HTMLInputElement;
    expect(keyInput.value).toBe("");
    fireEvent.change(keyInput, { target: { value: "sk-ant" } });

    fireEvent.change(providerSelect, { target: { value: "gigachat" } });
    expect(screen.getByLabelText("Тариф / Scope GigaChat")).toBeTruthy();
    expect(screen.getByLabelText(/Отключить проверку TLS/i)).toBeTruthy();

    fireEvent.change(providerSelect, { target: { value: "openai" } });
    expect((screen.getByLabelText("API-ключ ИИ") as HTMLInputElement).value).toBe("sk-openai");

    fireEvent.change(providerSelect, { target: { value: "anthropic" } });
    expect((screen.getByLabelText("API-ключ ИИ") as HTMLInputElement).value).toBe("sk-ant");
  });

  it("renders Yandex Folder ID and invokes ipc.testWebSearch when testing web search", async () => {
    render(
      <Harness
        initial={{
          mode: "openai",
          provider: "openai_compat",
          base_url: "https://api.openai.com/v1",
          api_key: "sk-1",
          model: "gpt-4o",
        }}
      />,
    );

    const webSelect = screen.getByLabelText("Поисковый сервис") as HTMLSelectElement;
    fireEvent.change(webSelect, { target: { value: "yandex" } });

    const keyInput = screen.getByLabelText("API-ключ поиска");
    const folderInput = screen.getByLabelText("Folder ID (Яндекс Облако)");
    fireEvent.change(keyInput, { target: { value: "ya-secret" } });
    fireEvent.change(folderInput, { target: { value: "b1g-folder" } });

    fireEvent.click(screen.getByRole("button", { name: "Проверить поиск" }));
    await waitFor(() => expect(mocks.testWebSearch).toHaveBeenCalledTimes(1));
    expect(mocks.testWebSearch.mock.calls[0][0]).toMatchObject({
      mode: "yandex",
      api_key: "ya-secret",
      yandex_folder_id: "b1g-folder",
    });
  });

  it("does not clobber OpenAI defaults when switching custom -> local_demo -> openai (P1-5)", () => {
    render(
      <Harness
        initial={{
          mode: "local_demo",
          provider: "local_demo",
          base_url: "",
          api_key: "",
          model: "",
        }}
      />,
    );

    const providerSelect = screen.getByLabelText("Провайдер ИИ") as HTMLSelectElement;
    fireEvent.change(providerSelect, { target: { value: "custom" } });
    expect((screen.getByLabelText("Base URL ИИ") as HTMLInputElement).value).toBe("");

    fireEvent.change(providerSelect, { target: { value: "local_demo" } });
    fireEvent.change(providerSelect, { target: { value: "openai" } });

    expect((screen.getByLabelText("Base URL ИИ") as HTMLInputElement).value).toBe("https://api.openai.com/v1");
    expect((screen.getByLabelText("Модель") as HTMLInputElement).value).toBe("gpt-4o");
  });
});
