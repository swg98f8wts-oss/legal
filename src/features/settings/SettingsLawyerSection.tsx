import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SettingsGroup, SettingsRow, SettingsSwitch } from "@/features/settings/SettingsRow";
import { useEditorPrefsStore } from "@/store/useEditorPrefsStore";
import type { LawyerProfile } from "@/types/legal";

interface SettingsLawyerSectionProps {
  lawyer: LawyerProfile;
  saving: boolean;
  onChange: (next: LawyerProfile) => void;
  onSave: () => void;
}

export function SettingsLawyerSection({ lawyer, saving, onChange, onSave }: SettingsLawyerSectionProps) {
  const { greetByName, setGreetByName } = useEditorPrefsStore();
  const initials = (lawyer.full_name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("")) || "Ю";

  return (
    <div className="flex flex-col gap-7">
      <SettingsGroup
        title="Профиль юриста"
        description="Данные автоматически подставляются в шапку и подписи документов"
        action={
          <Button size="sm" variant="primary" disabled={saving} onClick={onSave}>
            Сохранить реквизиты
          </Button>
        }
      >
        <SettingsRow label="Аватар профиля" description="Отображается по инициалам из вашего ФИО">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent-toggle)] text-[13px] font-medium text-[var(--btn-primary-fg)]">
            {initials}
          </div>
        </SettingsRow>

        <SettingsRow label="ФИО / наименование" description="Полное имя юриста или адвоката">
          <div className="w-full sm:w-[280px]">
            <Input
              aria-label="ФИО юриста"
              value={lawyer.full_name}
              onChange={(e) => onChange({ ...lawyer, full_name: e.target.value })}
              placeholder="Иванов Сергей Петрович"
            />
          </div>
        </SettingsRow>

        <SettingsRow label="Статус / должность" description="Указывается в строке представителя">
          <div className="w-full sm:w-[280px]">
            <Input
              aria-label="Статус юриста"
              value={lawyer.status}
              onChange={(e) => onChange({ ...lawyer, status: e.target.value })}
              placeholder="Адвокат / Юрист"
            />
          </div>
        </SettingsRow>

        <SettingsRow label="Адвокатское бюро / фирма">
          <div className="w-full sm:w-[280px]">
            <Input
              aria-label="Бюро или фирма"
              value={lawyer.firm_name}
              onChange={(e) => onChange({ ...lawyer, firm_name: e.target.value })}
              placeholder="АБ «Право»"
            />
          </div>
        </SettingsRow>

        <SettingsRow label="Приветствовать по имени" description="Показывать персональное обращение на главном экране чата">
          <SettingsSwitch
            checked={greetByName}
            onChange={setGreetByName}
            ariaLabel="Приветствовать по имени"
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="Контакты для корреспонденции" description="Используются в реквизитах исков и претензий">
        <SettingsRow label="Телефон">
          <div className="w-full sm:w-[280px]">
            <Input
              aria-label="Телефон юриста"
              value={lawyer.phone}
              onChange={(e) => onChange({ ...lawyer, phone: e.target.value })}
              placeholder="+7 (999) 000-00-00"
            />
          </div>
        </SettingsRow>

        <SettingsRow label="Email">
          <div className="w-full sm:w-[280px]">
            <Input
              aria-label="Email юриста"
              type="email"
              value={lawyer.email}
              onChange={(e) => onChange({ ...lawyer, email: e.target.value })}
              placeholder="lawyer@example.ru"
            />
          </div>
        </SettingsRow>

        <SettingsRow label="Адрес для корреспонденции">
          <div className="w-full sm:w-[280px]">
            <Input
              aria-label="Адрес юриста"
              value={lawyer.address}
              onChange={(e) => onChange({ ...lawyer, address: e.target.value })}
              placeholder="г. Москва, ул. ..."
            />
          </div>
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
}
