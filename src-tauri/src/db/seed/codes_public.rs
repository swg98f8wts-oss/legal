use rusqlite::Transaction;

use crate::core::AppError;
use crate::db::seed::{clause_ch, insert_article, insert_code, SeedArticle, SeedCode};

const CODE_UK: SeedCode = SeedCode {
    id: "UK_RF",
    short_code: "UK_RF",
    title: "УК РФ",
    full_title: "Уголовный кодекс Российской Федерации",
    category: "criminal",
    edition_date: "2026-01-01",
};

const CODE_KOAP: SeedCode = SeedCode {
    id: "KOAP_RF",
    short_code: "KOAP_RF",
    title: "КоАП РФ",
    full_title: "Кодекс Российской Федерации об административных правонарушениях",
    category: "administrative",
    edition_date: "2026-01-01",
};

pub(crate) fn seed(tx: &Transaction<'_>) -> Result<(), AppError> {
    insert_code(tx, &CODE_UK)?;
    insert_code(tx, &CODE_KOAP)?;

    let articles = vec![
        SeedArticle {
            code_id: "UK_RF",
            section_title: "Раздел II. Преступление",
            chapter_title: "Глава 3. Понятие преступления и виды преступлений",
            article_num: "14",
            title: "Понятие преступления",
            status: "active",
            clauses: vec![clause_ch("1", "Преступлением признается виновно совершенное общественно опасное деяние, запрещенное УК РФ под угрозой наказания.")],
        },
        SeedArticle {
            code_id: "UK_RF",
            section_title: "Раздел VIII. Преступления в сфере экономики",
            chapter_title: "Глава 21. Преступления против собственности",
            article_num: "159",
            title: "Мошенничество",
            status: "active",
            clauses: vec![clause_ch("1", "Мошенничество — хищение чужого имущества или приобретение права на чужое имущество путем обмана или злоупотребления доверием.")],
        },
        SeedArticle {
            code_id: "UK_RF",
            section_title: "Раздел VIII. Преступления в сфере экономики",
            chapter_title: "Глава 22. Преступления в сфере экономической деятельности",
            article_num: "173",
            title: "Лжепредпринимательство (утратила силу)",
            status: "repealed",
            clauses: vec![clause_ch("1", "Статья утратила силу с 7 апреля 2010 года на основании Федерального закона от 07.04.2010 № 60-ФЗ.")],
        },
        SeedArticle {
            code_id: "KOAP_RF",
            section_title: "Раздел I. Общие положения",
            chapter_title: "Глава 1. Задачи и принципы",
            article_num: "1.5",
            title: "Презумпция невиновности",
            status: "active",
            clauses: vec![clause_ch("1", "Лицо подлежит административной ответственности только за те правонарушения, в отношении которых установлена его вина; неустранимые сомнения толкуются в пользу лица.")],
        },
        SeedArticle {
            code_id: "KOAP_RF",
            section_title: "Раздел I. Общие положения",
            chapter_title: "Глава 4. Назначение административного наказания",
            article_num: "4.5",
            title: "Давность привлечения к административной ответственности",
            status: "active",
            clauses: vec![clause_ch("1", "Постановление по делу об административном правонарушении не может быть вынесено по истечении шестидесяти календарных дней (по делам, рассматриваемым судьей — девяноста календарных дней), если не установлен специальный срок.")],
        },
        SeedArticle {
            code_id: "KOAP_RF",
            section_title: "Раздел II. Особенная часть",
            chapter_title: "Глава 14. Правонарушения в области предпринимательской деятельности",
            article_num: "14.8",
            title: "Нарушение иных прав потребителей",
            status: "active",
            clauses: vec![clause_ch("2", "Включение в договор условий, ущемляющих права потребителя, установленные законодательством о защите прав потребителей, влечет административный штраф.")],
        },
    ];

    for art in &articles {
        insert_article(tx, art)?;
    }
    Ok(())
}
