use rusqlite::{params, Transaction};

use crate::core::{stem_russian, AppError};

struct SeedCase {
    id: &'static str,
    case_number: &'static str,
    court_name: &'static str,
    court_level: &'static str,
    decision_date: &'static str,
    category: &'static str,
    title: &'static str,
    summary: &'static str,
    legal_position: &'static str,
    cited_articles: &'static [&'static str],
}

const CASES: &[SeedCase] = &[
    SeedCase {
        id: "plenum-vs-7-2016",
        case_number: "Постановление Пленума ВС РФ № 7",
        court_name: "Верховный Суд Российской Федерации",
        court_level: "supreme",
        decision_date: "2016-03-24",
        category: "civil",
        title: "О применении судами некоторых положений ГК РФ об ответственности за нарушение обязательств",
        summary: "Разъяснены правила расчета процентов по ст. 395 ГК РФ по периодам действия ключевой ставки ЦБ РФ и критерии снижения неустойки по ст. 333 ГК РФ.",
        legal_position: "Бремя доказывания явной несоразмерности неустойки (ст. 333 ГК РФ) лежит на ответчике; проценты по ст. 395 ГК РФ начисляются по день фактического исполнения обязательства.",
        cited_articles: &["GK_RF:395", "GK_RF:333", "GK_RF:330", "GK_RF:15"],
    },
    SeedCase {
        id: "plenum-vs-25-2015",
        case_number: "Постановление Пленума ВС РФ № 25",
        court_name: "Верховный Суд Российской Федерации",
        court_level: "supreme",
        decision_date: "2015-06-23",
        category: "civil",
        title: "О применении судами некоторых положений раздела I части первой ГК РФ",
        summary: "Сформулированы стандарты доказывания размера убытков по ст. 15 ГК РФ, добросовестности сторон и недействительности сделок.",
        legal_position: "Размер подлежащих возмещению убытков должен быть установлен с разумной степенью достоверности; суд не вправе отказать в иске лишь потому, что точный размер убытков невозможно установить.",
        cited_articles: &["GK_RF:15", "GK_RF:309"],
    },
    SeedCase {
        id: "plenum-vs-17-2012",
        case_number: "Постановление Пленума ВС РФ № 17",
        court_name: "Верховный Суд Российской Федерации",
        court_level: "supreme",
        decision_date: "2012-06-28",
        category: "consumer",
        title: "О рассмотрении судами гражданских дел по спорам о защите прав потребителей",
        summary: "Определен порядок взыскания штрафа 50% по п. 6 ст. 13 ЗоЗПП, неустойки по ст. 23 и ст. 28 ЗоЗПП, а также компенсации морального вреда.",
        legal_position: "Штраф 50% по п. 6 ст. 13 ЗоЗПП взыскивается судом независимо от того, заявлялось ли такое требование потребителем; при просрочке возврата денег по ст. 22 взыскивается неустойка 1% в день.",
        cited_articles: &["ZOZPP:13", "ZOZPP:15", "ZOZPP:18", "ZOZPP:22", "ZOZPP:23", "ZOZPP:28"],
    },
    SeedCase {
        id: "plenum-vs-43-2015",
        case_number: "Постановление Пленума ВС РФ № 43",
        court_name: "Верховный Суд Российской Федерации",
        court_level: "supreme",
        decision_date: "2015-09-29",
        category: "civil",
        title: "О некоторых вопросах, связанных с применением норм ГК РФ об исковой давности",
        summary: "Уточнены правила исчисления трехлетнего и десятилетнего сроков исковой давности по ст. 196 ГК РФ и перерыва течения срока.",
        legal_position: "Исковая давность применяется судом только по заявлению стороны в споре, сделанному до вынесения решения; обращение с обязательной претензией приостанавливает течение срока.",
        cited_articles: &["GK_RF:196", "APK_RF:4"],
    },
    SeedCase {
        id: "plenum-vs-2-2004",
        case_number: "Постановление Пленума ВС РФ № 2",
        court_name: "Верховный Суд Российской Федерации",
        court_level: "supreme",
        decision_date: "2004-03-17",
        category: "labor",
        title: "О применении судами Российской Федерации Трудового кодекса РФ",
        summary: "Закреплены гарантии работников при увольнении по ст. 81 ТК РФ, правила расчета при увольнении и восстановления сроков по ст. 392 ТК РФ.",
        legal_position: "Обязанность доказать наличие законного основания увольнения и соблюдение установленного порядка возлагается на работодателя; задержка расчета влечет компенсацию по ст. 236 ТК РФ.",
        cited_articles: &["TK_RF:21", "TK_RF:22", "TK_RF:81", "TK_RF:140", "TK_RF:236", "TK_RF:392"],
    },
    SeedCase {
        id: "plenum-vs-54-2016",
        case_number: "Постановление Пленума ВС РФ № 54",
        court_name: "Верховный Суд Российской Федерации",
        court_level: "supreme",
        decision_date: "2016-11-22",
        category: "civil",
        title: "О некоторых вопросах применения общих положений ГК РФ об обязательствах и их исполнении",
        summary: "Раскрыты правила надлежащего исполнения (ст. 309 ГК РФ) и пределы одностороннего отказа от предпринимательских обязательств (ст. 310 ГК РФ).",
        legal_position: "Право на односторонний отказ от исполнения обязательства (ст. 310, 782 ГК РФ) должно осуществляться добросовестно и разумно, с учетом законных интересов контрагента.",
        cited_articles: &["GK_RF:309", "GK_RF:310", "GK_RF:450", "GK_RF:782"],
    },
    SeedCase {
        id: "plenum-vs-12-2020",
        case_number: "Постановление Пленума ВС РФ № 12",
        court_name: "Верховный Суд Российской Федерации",
        court_level: "supreme",
        decision_date: "2020-06-30",
        category: "arbitration",
        title: "О применении АПК РФ при рассмотрении дел в арбитражном суде апелляционной инстанции",
        summary: "Определены процессуальные требования к проверке законности решений по ст. 170 АПК РФ и распределению судебных расходов по ст. 110 АПК РФ.",
        legal_position: "Нарушение норм материального или процессуального права, повлекшее принятие неправильного решения, является безусловным основанием для пересмотра судебного акта.",
        cited_articles: &["APK_RF:4", "APK_RF:110", "APK_RF:125", "APK_RF:170"],
    },
    SeedCase {
        id: "as-mo-a40-395-2025",
        case_number: "Постановление АС МО по делу № А40-118420/2024",
        court_name: "Арбитражный суд Московского округа",
        court_level: "cassation",
        decision_date: "2025-02-14",
        category: "arbitration",
        title: "Взыскание задолженности и процентов по ст. 395 ГК РФ по договору оказания услуг",
        summary: "Кассация подтвердила взыскание основного долга, процентов по ключевой ставке ЦБ РФ и судебных расходов при просрочке оплаты оказанных услуг.",
        legal_position: "Подписание актов оказанных услуг без замечаний подтверждает факт исполнения по ст. 779 ГК РФ; просрочка оплаты влечет начисление процентов по ст. 395 ГК РФ за каждый период действия ключевой ставки.",
        cited_articles: &["GK_RF:309", "GK_RF:395", "GK_RF:779", "APK_RF:110"],
    },
];

pub(crate) fn seed(tx: &Transaction<'_>) -> Result<(), AppError> {
    for c in CASES {
        let cited_json = serde_json::to_string(c.cited_articles)?;
        let stemmed = stem_russian(&format!(
            "{} {} {} {}",
            c.case_number, c.title, c.summary, c.legal_position
        ));
        tx.execute(
            "INSERT OR IGNORE INTO court_cases
             (id, case_number, court_name, court_level, decision_date, category, title, summary, legal_position, full_text, cited_articles_json, source, stemmed_text)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'seed', ?12)",
            params![
                c.id,
                c.case_number,
                c.court_name,
                c.court_level,
                c.decision_date,
                c.category,
                c.title,
                c.summary,
                c.legal_position,
                format!("{}\n\nПравовая позиция: {}", c.summary, c.legal_position),
                cited_json,
                stemmed,
            ],
        )?;
    }
    Ok(())
}
