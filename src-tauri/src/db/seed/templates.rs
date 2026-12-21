use rusqlite::{params, Transaction};
use serde_json::{json, Value};

use crate::core::AppError;

fn heading(level: u8, text: &str) -> Value {
    json!({
        "type": "heading",
        "attrs": { "level": level },
        "content": [{ "type": "text", "text": text }]
    })
}

fn para(text: &str) -> Value {
    json!({
        "type": "paragraph",
        "content": [{ "type": "text", "text": text }]
    })
}

fn doc(nodes: Vec<Value>) -> Value {
    json!({ "type": "doc", "content": nodes })
}

struct SeedTemplate {
    id: &'static str,
    name: &'static str,
    category: &'static str,
    variables: &'static [&'static str],
    content: Value,
}

pub(crate) fn seed(tx: &Transaction<'_>) -> Result<(), AppError> {
    let ts = "2026-01-15T09:00:00Z";
    let templates = vec![
        SeedTemplate {
            id: "tpl-claim-arbitration",
            name: "Исковое заявление (Арбитражный суд)",
            category: "claim",
            variables: &[
                "court.name", "client.name", "client.inn", "client.ogrn",
                "client.address", "claim.amount", "state_duty", "lawyer.name",
            ],
            content: doc(vec![
                para("В {{court.name}}"),
                para("Истец: {{client.name}} (ИНН {{client.inn}}, ОГРН {{client.ogrn}}, адрес: {{client.address}})"),
                para("Цена иска: {{claim.amount}} руб. Госпошлина: {{state_duty}} руб."),
                heading(1, "ИСКОВОЕ ЗАЯВЛЕНИЕ о взыскании задолженности и процентов по ст. 395 ГК РФ"),
                para("Между Истцом и Ответчиком заключен договор, обязательства по которому Истцом исполнены надлежащим образом в соответствии со ст. 309, 310 ГК РФ. Досудебный претензионный порядок по ч. 5 ст. 4 АПК РФ соблюден."),
                para("На основании ст. 309, 310, 395 ГК РФ, ст. 4, 110, 125, 126 АПК РФ прошу суд взыскать с Ответчика сумму основного долга, проценты за пользование чужими денежными средствами и расходы по уплате государственной пошлины ({{state_duty}} руб.)."),
                para("Представитель Истца: {{lawyer.name}}"),
            ]),
        },
        SeedTemplate {
            id: "tpl-claim-general",
            name: "Исковое заявление (Суд общей юрисдикции)",
            category: "claim",
            variables: &[
                "court.name", "client.name", "client.address",
                "claim.amount", "state_duty", "lawyer.name",
            ],
            content: doc(vec![
                para("В {{court.name}}"),
                para("Истец: {{client.name}}, адрес: {{client.address}}"),
                para("Цена иска: {{claim.amount}} руб. Государственная пошлина: {{state_duty}} руб."),
                heading(1, "ИСКОВОЕ ЗАЯВЛЕНИЕ о защите нарушенных прав"),
                para("Ответчиком нарушены права Истца, что подтверждается приложенными доказательствами. Требования основаны на ст. 15, 309 ГК РФ, ст. 18, 22, 23 ЗоЗПП и ст. 131, 132 ГПК РФ."),
                para("Прошу суд удовлетворить исковые требования в полном объеме, взыскать сумму {{claim.amount}} руб., компенсацию морального вреда и судебные расходы (ст. 98 ГПК РФ)."),
                para("Представитель Истца: {{lawyer.name}}"),
            ]),
        },
        SeedTemplate {
            id: "tpl-pretension",
            name: "Досудебная претензия",
            category: "pretension",
            variables: &[
                "client.name", "client.inn", "client.address",
                "claim.amount", "lawyer.name",
            ],
            content: doc(vec![
                para("От: {{client.name}} (ИНН {{client.inn}}, адрес: {{client.address}})"),
                heading(1, "ДОСУДЕБНАЯ ПРЕТЕНЗИЯ"),
                para("Настоящей претензией уведомляем о нарушении сроков исполнения обязательств по договору. Сумма задолженности составляет {{claim.amount}} руб."),
                para("На основании ст. 309, 310, 395 ГК РФ и ч. 5 ст. 4 АПК РФ предлагаем в течение 30 календарных дней с даты направления настоящей претензии добровольно погасить задолженность. В противном случае мы будем вынуждены обратиться в суд с отнесением судебных расходов на Ваш счет."),
                para("Представитель: {{lawyer.name}}"),
            ]),
        },
        SeedTemplate {
            id: "tpl-contract-services",
            name: "Договор возмездного оказания услуг",
            category: "contract",
            variables: &[
                "client.name", "client.inn", "client.ogrn",
                "client.address", "claim.amount", "lawyer.name",
            ],
            content: doc(vec![
                heading(1, "ДОГОВОР ВОЗМЕЗДНОГО ОКАЗАНИЯ УСЛУГ"),
                para("Заказчик: {{client.name}} (ИНН {{client.inn}}, ОГРН {{client.ogrn}}, адрес: {{client.address}})."),
                para("1. Предмет договора: Исполнитель обязуется по заданию Заказчика оказать услуги в порядке гл. 39 ГК РФ (ст. 779 ГК РФ), а Заказчик — принять и оплатить их."),
                para("2. Цена и расчеты: Стоимость услуг составляет {{claim.amount}} руб. Оплата производится в течение 5 банковских дней с даты подписания акта."),
                para("3. Ответственность: При нарушении сроков оплаты начисляются проценты по ст. 395 ГК РФ. Односторонний отказ регулируется ст. 782 ГК РФ."),
                para("Ответственный юрист: {{lawyer.name}}"),
            ]),
        },
        SeedTemplate {
            id: "tpl-contract-supply",
            name: "Договор поставки",
            category: "contract",
            variables: &[
                "client.name", "client.inn", "client.ogrn",
                "client.address", "claim.amount", "lawyer.name",
            ],
            content: doc(vec![
                heading(1, "ДОГОВОР ПОСТАВКИ"),
                para("Покупатель: {{client.name}} (ИНН {{client.inn}}, ОГРН {{client.ogrn}}, адрес: {{client.address}})."),
                para("1. Предмет договора: Поставщик обязуется передать в собственность Покупателя товар в согласованные спецификацией сроки, а Покупатель — принять и оплатить его (ст. 309, 310 ГК РФ)."),
                para("2. Цена договора: Общая стоимость партии товара составляет {{claim.amount}} руб."),
                para("3. Ответственность и споры: За просрочку поставки или оплаты применяется неустойка (ст. 330 ГК РФ). Обязательный претензионный срок — 30 календарных дней (ч. 5 ст. 4 АПК РФ)."),
                para("Ответственный юрист: {{lawyer.name}}"),
            ]),
        },
    ];

    for tpl in templates {
        let content_json = serde_json::to_string(&tpl.content)?;
        let variables_json = serde_json::to_string(tpl.variables)?;
        tx.execute(
            "INSERT OR IGNORE INTO templates
             (id, name, category, is_builtin, content_json, variables_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, 1, ?4, ?5, ?6, ?7)",
            params![
                tpl.id,
                tpl.name,
                tpl.category,
                content_json,
                variables_json,
                ts,
                ts,
            ],
        )?;
    }

    Ok(())
}
