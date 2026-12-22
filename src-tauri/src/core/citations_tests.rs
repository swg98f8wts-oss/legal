use crate::core::citations::{
    check_citations, parse_citations, CitationRef, CitationStatus,
};
use crate::db::seed::seed_if_empty;
use crate::db::Database;

fn assert_slice_matches_raw(text: &str, c: &CitationRef) {
    assert_eq!(&text[c.start..c.end], c.raw);
    let char_slice: String = text
        .chars()
        .skip(c.char_start)
        .take(c.char_end - c.char_start)
        .collect();
    assert_eq!(char_slice, c.raw);
}

#[test]
fn test_parse_canonical_and_clause_citations() {
    let text1 = "на основании п. 2 ст. 395 ГК РФ и ч. 1 ст. 131 ГПК РФ";
    let refs1 = parse_citations(text1);
    assert_eq!(refs1.len(), 2, "expected 2 citations, got: {refs1:?}");

    assert_eq!(refs1[0].code_id, "GK_RF");
    assert_eq!(refs1[0].article_num, "395");
    assert_eq!(refs1[0].clause_num.as_deref(), Some("2"));
    assert_eq!(refs1[0].subclause_num, None);
    assert_slice_matches_raw(text1, &refs1[0]);

    assert_eq!(refs1[1].code_id, "GPK_RF");
    assert_eq!(refs1[1].article_num, "131");
    assert_eq!(refs1[1].clause_num.as_deref(), Some("1"));
    assert_eq!(refs1[1].subclause_num, None);
    assert_slice_matches_raw(text1, &refs1[1]);

    let text2 = "Госпошлина по пп. 1 п. 1 ст. 333.19 НК РФ.";
    let refs2 = parse_citations(text2);
    assert_eq!(refs2.len(), 1, "expected 1 citation, got: {refs2:?}");
    assert_eq!(refs2[0].code_id, "NK_RF");
    assert_eq!(refs2[0].article_num, "333.19");
    assert_eq!(refs2[0].clause_num.as_deref(), Some("1"));
    assert_eq!(refs2[0].subclause_num.as_deref(), Some("1"));
    assert_slice_matches_raw(text2, &refs2[0]);

    let text3 = "Требование по ст. 18 Закона о защите прав потребителей и ч. 2 ст. 45 Конституции РФ.";
    let refs3 = parse_citations(text3);
    assert_eq!(refs3.len(), 2, "expected 2 citations, got: {refs3:?}");

    assert_eq!(refs3[0].code_id, "ZOZPP");
    assert_eq!(refs3[0].article_num, "18");
    assert_eq!(refs3[0].clause_num, None);
    assert_eq!(refs3[0].subclause_num, None);
    assert_slice_matches_raw(text3, &refs3[0]);

    assert_eq!(refs3[1].code_id, "CONSTITUTION");
    assert_eq!(refs3[1].article_num, "45");
    assert_eq!(refs3[1].clause_num.as_deref(), Some("2"));
    assert_eq!(refs3[1].subclause_num, None);
    assert_slice_matches_raw(text3, &refs3[1]);
}

#[test]
fn test_parse_multi_article_list() {
    let text = "Исковое заявление должно соответствовать ст. 125, 126 АПК РФ.";
    let refs = parse_citations(text);
    assert_eq!(refs.len(), 2, "expected 2 citations, got: {refs:?}");

    assert_eq!(refs[0].code_id, "APK_RF");
    assert_eq!(refs[0].article_num, "125");
    assert_eq!(refs[0].clause_num, None);
    assert_slice_matches_raw(text, &refs[0]);

    assert_eq!(refs[1].code_id, "APK_RF");
    assert_eq!(refs[1].article_num, "126");
    assert_eq!(refs[1].clause_num, None);
    assert_slice_matches_raw(text, &refs[1]);
}

#[test]
fn test_check_citations_distinguishes_three_statuses() {
    let db = Database::open_in_memory().expect("in-memory db should open");
    seed_if_empty(&db).expect("seed should succeed");

    let text = "Ссылаемся на ст. 395 ГК РФ, утратившую силу ст. 139 ГК РФ и несуществующую ст. 9999 ГК РФ.";
    let checked = check_citations(&db, text).expect("check_citations should succeed");
    assert_eq!(checked.len(), 3, "expected 3 checked citations, got: {checked:?}");

    assert_eq!(checked[0].citation.code_id, "GK_RF");
    assert_eq!(checked[0].citation.article_num, "395");
    assert_eq!(checked[0].status, CitationStatus::Active);
    assert_eq!(checked[0].article_id.as_deref(), Some("GK_RF:395"));
    assert!(checked[0].article_title.is_some());

    assert_eq!(checked[1].citation.code_id, "GK_RF");
    assert_eq!(checked[1].citation.article_num, "139");
    assert_eq!(checked[1].status, CitationStatus::Repealed);
    assert_eq!(checked[1].article_id.as_deref(), Some("GK_RF:139"));

    assert_eq!(checked[2].citation.code_id, "GK_RF");
    assert_eq!(checked[2].citation.article_num, "9999");
    assert_eq!(checked[2].status, CitationStatus::NotInCompactDb);
    assert_ne!(checked[2].status, CitationStatus::Repealed);
    assert_eq!(checked[2].article_id, None);
    assert_eq!(checked[2].article_title, None);
}

#[test]
fn test_parse_additional_aliases_and_boundary_guards() {
    let text = "текст. 12 ГК РФ не ссылка; ст. 173 УК РФ, ст. 18 ЗоЗПП, ч. 1 ст. 12.8 КоАП РФ и ст. 125 и 126 АПК РФ.";
    let refs = parse_citations(text);
    assert_eq!(refs.len(), 5, "expected 5 citations, got: {refs:?}");
    assert_eq!((refs[0].code_id.as_str(), refs[0].article_num.as_str()), ("UK_RF", "173"));
    assert_eq!((refs[1].code_id.as_str(), refs[1].article_num.as_str()), ("ZOZPP", "18"));
    assert_eq!((refs[2].code_id.as_str(), refs[2].article_num.as_str()), ("KOAP_RF", "12.8"));
    assert_eq!(refs[2].clause_num.as_deref(), Some("1"));
    assert_eq!((refs[3].code_id.as_str(), refs[3].article_num.as_str()), ("APK_RF", "125"));
    assert_eq!((refs[4].code_id.as_str(), refs[4].article_num.as_str()), ("APK_RF", "126"));
    for c in &refs {
        assert_slice_matches_raw(text, c);
    }

    let nom_text = "Статья 395 ГК РФ регулирует ответственность за неисполнение денежного обязательства.";
    let nom_refs = parse_citations(nom_text);
    assert_eq!(nom_refs.len(), 1, "expected 1 nominative citation, got: {nom_refs:?}");
    assert_eq!((nom_refs[0].code_id.as_str(), nom_refs[0].article_num.as_str()), ("GK_RF", "395"));
    assert_slice_matches_raw(nom_text, &nom_refs[0]);
}
