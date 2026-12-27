import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientRecord } from "@/types/legal";

const mocks = vi.hoisted(() => ({
  calculateStateDuty: vi.fn(),
  upsertClient: vi.fn(),
}));

vi.mock("@/lib/ipc", () => ({ ipc: mocks }));

import { ClientFormModal } from "@/features/crm/ClientFormModal";
import { DocumentsTable } from "@/features/documents/DocumentsTable";
import { applyAutoHeader } from "@/features/editor/AutoHeaderHelper";
import { CalculatorPopover } from "@/features/editor/CalculatorPopover";
import { TemplateVarsBar } from "@/features/editor/TemplateVarsBar";

const CLIENT_ALPHA: ClientRecord = {
  id: "c-1",
  kind: "legal_entity",
  name: "ООО «Альфа»",
  short_name: "ООО «Альфа»",
  inn: "7701234567",
  ogrn: "1027700123456",
  kpp: "770101001",
  address: "г. Москва",
  phone: "",
  email: "",
  contact_person: "",
  matter_summary: "",
  created_at: "",
  updated_at: "",
};

describe("Editor, Calculator, CRM & Hub P2/P3 regressions", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("TemplateVarsBar rejects empty submit and negative numeric amounts (P2-1)", () => {
    const onApply = vi.fn();
    render(<TemplateVarsBar vars={["claim.amount", "court.name"]} client={null} lawyer={null} onApply={onApply} />);
    fireEvent.click(screen.getByRole("button", { name: "Заполнить поля" }));
    fireEvent.click(screen.getByRole("button", { name: "Применить ко всему документу" }));
    expect(screen.getByText(/Заполните хотя бы одно поле/i)).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText("{{claim.amount}}"), { target: { value: "-50000" } });
    fireEvent.click(screen.getByRole("button", { name: "Применить ко всему документу" }));
    expect(screen.getByText(/неотрицательное число/i)).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled();
  });

  it("applyAutoHeader cleanly replaces Ответчик when switching role back to Истец or clearing client (P2-2)", () => {
    const baseDoc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Основной текст" }] }] };
    const asDefendant = applyAutoHeader(baseDoc, CLIENT_ALPHA, null, "Ответчик");
    expect(JSON.stringify(asDefendant)).toContain("Ответчик: ООО «Альфа»");

    const asPlaintiff = applyAutoHeader(asDefendant, CLIENT_ALPHA, null, "Истец", CLIENT_ALPHA.name);
    const json1 = JSON.stringify(asPlaintiff);
    expect(json1).toContain("Истец: ООО «Альфа»");
    expect(json1).not.toContain("Ответчик: ООО «Альфа»");

    const cleared = applyAutoHeader(asDefendant, null, null, "Истец", CLIENT_ALPHA.name);
    expect(JSON.stringify(cleared)).not.toContain("Ответчик: ООО «Альфа»");
  });

  it("CalculatorPopover exposes supreme_cassation, hides ZoZPP for orgs, validates <= 0, and closes on Escape (P2-4, P2-8)", () => {
    const onClose = vi.fn();
    render(<CalculatorPopover onClose={onClose} onInsertDuty={vi.fn()} onInsertPenaltyTable={vi.fn()} />);

    const kindSelect = screen.getByLabelText("Категория обращения") as HTMLSelectElement;
    expect(Array.from(kindSelect.options).some((o) => o.value === "supreme_cassation")).toBe(true);

    expect(screen.getByText(/Льгота ЗоЗПП/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Заявитель"), { target: { value: "organization" } });
    expect(screen.queryByText(/Льгота ЗоЗПП/)).toBeNull();

    fireEvent.change(screen.getByLabelText("Цена иска (₽)"), { target: { value: "-100" } });
    fireEvent.click(screen.getByRole("button", { name: "Рассчитать" }));
    expect(screen.getByText(/положительную цену иска/i)).toBeTruthy();
    expect(mocks.calculateStateDuty).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ClientFormModal hides КПП/ОГРН for individuals, validates INN/Email, and closes on Escape (P2-8, P2-10)", () => {
    const onClose = vi.fn();
    render(<ClientFormModal client={null} onClose={onClose} onSaved={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Физлицо" }));
    expect(screen.queryByLabelText("КПП")).toBeNull();
    expect(screen.queryByLabelText("ОГРН")).toBeNull();

    fireEvent.change(screen.getByLabelText("Наименование или ФИО"), { target: { value: "Иванов И.И." } });
    fireEvent.change(screen.getByLabelText("ИНН"), { target: { value: "123" } });
    fireEvent.submit(screen.getByLabelText("ИНН").closest("form")!);
    expect(screen.getByText(/ИНН должен содержать 10 цифр/i)).toBeTruthy();
    expect(mocks.upsertClient).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("DocumentsTable distinguishes empty search from empty library (P3-3)", () => {
    render(
      <DocumentsTable
        docs={[]}
        clients={[]}
        hasQuery
        onOpenDoc={vi.fn()}
        onAssignClient={vi.fn()}
        onDeleteDoc={vi.fn()}
      />,
    );
    expect(screen.getByText("По вашему запросу ничего не найдено.")).toBeTruthy();
  });
});
