import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { LawyerProfile } from "@/types/legal";

interface SettingsLawyerSectionProps {
  lawyer: LawyerProfile;
  saving: boolean;
  onChange: (next: LawyerProfile) => void;
  onSave: () => void;
}

export function SettingsLawyerSection({ lawyer, saving, onChange, onSave }: SettingsLawyerSectionProps) {
  return (
    <section className="flex flex-col gap-4 pb-6">
      <h2 className="text-[18px] font-normal text-[var(--text-primary)]">Реквизиты юриста / бюро</h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
          <span>ФИО / наименование</span>
          <Input
            aria-label="ФИО юриста"
            value={lawyer.full_name}
            onChange={(e) => onChange({ ...lawyer, full_name: e.target.value })}
            placeholder="Иванов Сергей Петрович"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
          <span>Статус</span>
          <Input
            aria-label="Статус юриста"
            value={lawyer.status}
            onChange={(e) => onChange({ ...lawyer, status: e.target.value })}
            placeholder="Адвокат / Юрист"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
          <span>Адвокатское бюро / фирма</span>
          <Input
            aria-label="Бюро или фирма"
            value={lawyer.firm_name}
            onChange={(e) => onChange({ ...lawyer, firm_name: e.target.value })}
            placeholder="АБ «Право»"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
          <span>Телефон</span>
          <Input
            aria-label="Телефон юриста"
            value={lawyer.phone}
            onChange={(e) => onChange({ ...lawyer, phone: e.target.value })}
            placeholder="+7 (999) 000-00-00"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
          <span>Email</span>
          <Input
            aria-label="Email юриста"
            value={lawyer.email}
            onChange={(e) => onChange({ ...lawyer, email: e.target.value })}
            placeholder="lawyer@example.ru"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-[var(--text-muted)]">
          <span>Адрес для корреспонденции</span>
          <Input
            aria-label="Адрес юриста"
            value={lawyer.address}
            onChange={(e) => onChange({ ...lawyer, address: e.target.value })}
            placeholder="г. Москва, ул. ..."
          />
        </label>
      </div>

      <div className="pt-1">
        <Button size="sm" variant="primary" disabled={saving} onClick={onSave}>
          Сохранить реквизиты
        </Button>
      </div>
    </section>
  );
}
