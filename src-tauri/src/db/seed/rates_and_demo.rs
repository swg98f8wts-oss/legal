use rusqlite::{params, Transaction};

use crate::core::AppError;

const KEY_RATES: &[(&str, f64)] = &[
    ("2023-07-24", 8.5),
    ("2023-08-15", 12.0),
    ("2023-09-18", 13.0),
    ("2023-10-30", 15.0),
    ("2023-12-18", 16.0),
    ("2024-07-29", 18.0),
    ("2024-09-16", 19.0),
    ("2024-10-28", 21.0),
    ("2025-06-09", 20.0),
    ("2025-07-28", 18.0),
];

pub(crate) fn seed(tx: &Transaction<'_>) -> Result<(), AppError> {
    for (effective_from, rate_percent) in KEY_RATES {
        tx.execute(
            "INSERT OR IGNORE INTO key_rates (effective_from, rate_percent) VALUES (?1, ?2)",
            params![effective_from, rate_percent],
        )?;
    }

    let ts = "2026-01-15T09:00:00Z";

    tx.execute(
        "INSERT OR IGNORE INTO clients
         (id, kind, name, short_name, inn, ogrn, kpp, address, phone, email, contact_person, matter_summary, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        params![
            "client-demo-alfa",
            "legal_entity",
            "Общество с ограниченной ответственностью «Альфа-Логистика»",
            "ООО «Альфа-Логистика»",
            "7707451290",
            "1217700345612",
            "770701001",
            "127055, г. Москва, ул. Новослободская, д. 24, стр. 1, помещ. III",
            "+7 (495) 640-18-90",
            "legal@alfa-logistics.example",
            "Соколов Дмитрий Викторович (генеральный директор)",
            "Взыскание задолженности 1 450 000 руб. и процентов по ст. 395 ГК РФ по договору транспортной экспедиции № 42/2025",
            ts,
            ts,
        ],
    )?;

    tx.execute(
        "INSERT OR IGNORE INTO clients
         (id, kind, name, short_name, inn, ogrn, kpp, address, phone, email, contact_person, matter_summary, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        params![
            "client-demo-ivanov",
            "individual",
            "Иванов Алексей Сергеевич",
            "Иванов А.С.",
            "772819450312",
            "",
            "",
            "117342, г. Москва, ул. Профсоюзная, д. 68, корп. 2, кв. 114",
            "+7 (916) 512-34-78",
            "a.ivanov@example.ru",
            "Иванов Алексей Сергеевич",
            "Спор по ЗоЗПП (ст. 18, 22, 23): возврат стоимости технически сложного товара с существенным недостатком, неустойка 1% и штраф 50%",
            ts,
            ts,
        ],
    )?;

    Ok(())
}
