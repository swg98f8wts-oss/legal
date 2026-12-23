use std::fs;
use std::path::PathBuf;

use crate::core::vault::chunker::{classify_document, extract_file_chunks};
use crate::core::vault::storage::{
    create_vault_folder, delete_vault, delete_vault_file, get_vault_file_detail,
    import_vault_file, list_vault_contents, search_vault_chunks, update_vault_file_meta,
    upsert_vault,
};
use crate::core::vault::types::{UpdateVaultFilePayload, UpsertVaultPayload};
use crate::db::Database;

fn temp_vault_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("legal_vault_{tag}_{}", uuid::Uuid::new_v4()));
    let _ = fs::create_dir_all(&dir);
    dir
}

#[test]
fn test_chunker_auto_category_and_paragraph_splits() {
    assert_eq!(classify_document("Решение АС г. Москвы.pdf", ""), "court_decision");
    assert_eq!(classify_document("Заключение эксперта № 4.docx", ""), "expert_opinion");
    assert_eq!(classify_document("Договор поставки 2026.pdf", ""), "contract");
    assert_eq!(classify_document("Переписка с контрагентом.txt", ""), "correspondence");

    let dir = temp_vault_dir("chunker");
    let file_path = dir.join("Исковое заявление.txt");
    let big_body = (1..=30)
        .map(|i| format!("Пункт {i}. Ответчик нарушил сроки оплаты товара по договору поставки на сумму 500 000 рублей."))
        .collect::<Vec<_>>()
        .join("\n\n");
    fs::write(&file_path, &big_body).expect("write txt");

    let extracted = extract_file_chunks(&file_path).expect("extract txt");
    assert_eq!(extracted.doc_category, "procedural");
    assert_eq!(extracted.ocr_status, "ready");
    assert!(extracted.chunks.len() >= 2, "expected multi-chunk split");
    assert!(extracted.chunks[0].location_label.starts_with("абз."));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_scanned_pdf_and_image_marked_needs_ocr() {
    let dir = temp_vault_dir("ocr_detect");
    let img_path = dir.join("Скан_акта.png");
    fs::write(&img_path, [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]).expect("write png");
    let img_res = extract_file_chunks(&img_path).expect("extract png");
    assert_eq!(img_res.ocr_status, "needs_ocr");
    assert_eq!(img_res.page_count, 1);
    assert!(img_res.chunks.is_empty());

    // Build a minimal valid 1-page PDF with zero text content using lopdf
    use lopdf::dictionary;
    let pdf_path = dir.join("Скан_решения.pdf");
    let mut doc = lopdf::Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let page_id = doc.add_object(dictionary! {
        "Type" => "Page",
        "Parent" => pages_id,
        "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
    });
    doc.objects.insert(pages_id, lopdf::Object::Dictionary(dictionary! {
        "Type" => "Pages",
        "Kids" => vec![page_id.into()],
        "Count" => 1,
    }));
    let catalog_id = doc.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
    doc.trailer.set("Root", catalog_id);
    doc.save(&pdf_path).expect("save blank pdf");

    let pdf_res = extract_file_chunks(&pdf_path).expect("extract scanned pdf");
    assert_eq!(pdf_res.ocr_status, "needs_ocr");
    assert_eq!(pdf_res.page_count, 1);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_vault_fts_isolation_and_disk_cleanup() {
    let db = Database::open_in_memory().expect("db");
    let storage = temp_vault_dir("storage");
    let src = temp_vault_dir("src");

    let v1 = upsert_vault(&db, UpsertVaultPayload { id: None, name: "Дело 1".into(), code: "А40-1".into(), description: "".into(), client_id: None }).expect("v1");
    let v2 = upsert_vault(&db, UpsertVaultPayload { id: None, name: "Дело 2".into(), code: "А40-2".into(), description: "".into(), client_id: None }).expect("v2");
    let folder = create_vault_folder(&db, &v1.id, "Судебные акты").expect("folder");

    let p1 = src.join("Решение_1.txt");
    let p2 = src.join("Отзыв_1.txt");
    let p3 = src.join("Решение_2.txt");
    fs::write(&p1, "Суд отказал во взыскании неустойки по поставке оборудования.").expect("p1");
    fs::write(&p2, "Ответчик заявил о пропуске срока исковой давности.").expect("p2");
    fs::write(&p3, "Секретная неустойка из другого дела.").expect("p3");

    let f1 = import_vault_file(&db, &storage, &v1.id, Some(&folder.id), &p1).expect("f1");
    let f2 = import_vault_file(&db, &storage, &v1.id, None, &p2).expect("f2");
    let _f3 = import_vault_file(&db, &storage, &v2.id, None, &p3).expect("f3");

    // Cross-vault isolation
    let hits_v1 = search_vault_chunks(&db, &v1.id, "неустойка", &[], 10).expect("search v1");
    assert_eq!(hits_v1.len(), 1);
    assert_eq!(hits_v1[0].file_id, f1.id);

    // Selected-files scope isolation
    let hits_f2_only = search_vault_chunks(&db, &v1.id, "неустойка", &[f2.id.clone()], 10).expect("search scoped");
    assert!(hits_f2_only.is_empty());

    // Review flag & detail lookup
    let updated = update_vault_file_meta(&db, UpdateVaultFilePayload {
        file_id: f1.id.clone(),
        doc_category: Some("court_decision".into()),
        folder_id: None,
        needs_review: Some(true),
        review_note: Some("Проверить расчёт".into()),
    }).expect("update meta");
    assert!(updated.needs_review);
    let detail = get_vault_file_detail(&db, &f1.id).expect("detail");
    assert_eq!(detail.chunks.len(), 1);

    let contents = list_vault_contents(&db, &v1.id).expect("contents");
    assert_eq!(contents.vault.needs_review_count, 1);

    // Physical cleanup on file & vault delete
    let f1_disk = PathBuf::from(&f1.disk_path);
    assert!(f1_disk.exists());
    delete_vault_file(&db, &f1.id).expect("delete file");
    assert!(!f1_disk.exists());

    delete_vault(&db, &storage, &v1.id).expect("delete vault");
    assert!(!storage.join(&v1.id).exists());
    let _ = fs::remove_dir_all(&storage);
    let _ = fs::remove_dir_all(&src);
}

#[test]
fn test_resolve_short_citations_replaces_known_and_keeps_unknown() {
    use crate::core::vault::citations::{resolve_short_citations, SourceRef};

    let refs = vec![SourceRef {
        short_id: "S1".into(),
        file_id: "file-abc".into(),
        chunk_id: "chunk-123".into(),
        filename: "Решение АС.pdf".into(),
        location_label: "стр. 4".into(),
    }];
    let raw = "Суд установил пропуск срока [[S1|Решение АС, стр. 4]], а также см. [S1] и неизвестный [S99].";
    let resolved = resolve_short_citations(raw, &refs);
    assert!(resolved.contains("[[vault:file-abc:chunk-123|Решение АС, стр. 4]]"));
    assert!(resolved.contains("[[vault:file-abc:chunk-123|Решение АС.pdf, стр. 4]]"));
    assert!(resolved.contains("[S99]"));
}

#[test]
fn test_save_ocr_pages_updates_chunks_fts_and_status_done() {
    use crate::core::vault::ocr::save_ocr_pages_to_db;

    let db = Database::open_in_memory().expect("db");
    let storage = temp_vault_dir("ocr_save");
    let src = temp_vault_dir("ocr_src");
    let v = upsert_vault(&db, UpsertVaultPayload { id: None, name: "Скан".into(), code: "".into(), description: "".into(), client_id: None }).expect("v");
    let img_path = src.join("Протокол.png");
    fs::write(&img_path, [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]).expect("png");
    let f = import_vault_file(&db, &storage, &v.id, None, &img_path).expect("import img");
    assert_eq!(f.ocr_status, "needs_ocr");

    let updated = save_ocr_pages_to_db(&db, &f.id, &[(1, "Протокол осмотра от 15.05.2026: выявлен дефект оборудования.".to_string())]).expect("save ocr");
    assert_eq!(updated.ocr_status, "done");
    let hits = search_vault_chunks(&db, &v.id, "дефект", &[], 5).expect("fts after ocr");
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].location_label, "стр. 1");

    let _ = fs::remove_dir_all(&storage);
    let _ = fs::remove_dir_all(&src);
}

#[test]
fn test_local_vault_chat_strictly_grounded_with_citations() {
    use crate::core::vault::chat::run_local_vault_chat;

    let db = Database::open_in_memory().expect("db");
    let storage = temp_vault_dir("chat_store");
    let src = temp_vault_dir("chat_src");
    let v = upsert_vault(&db, UpsertVaultPayload { id: None, name: "Спор".into(), code: "".into(), description: "".into(), client_id: None }).expect("v");
    let p1 = src.join("Решение.txt");
    let p2 = src.join("Письмо.txt");
    fs::write(&p1, "Суд отказал во взыскании штрафа ввиду пропуска срока исковой давности.").expect("p1");
    fs::write(&p2, "Заказчик просит продлить поставку до июня 2026 года.").expect("p2");
    let f1 = import_vault_file(&db, &storage, &v.id, None, &p1).expect("f1");
    let f2 = import_vault_file(&db, &storage, &v.id, None, &p2).expect("f2");

    let turn = run_local_vault_chat(&db, &v.id, None, &[f1.id.clone()], "исковая давность").expect("grounded turn");
    assert!(turn.content.contains(&format!("[[vault:{}:", f1.id)));
    assert!(!turn.content.contains(&f2.id));

    let miss = run_local_vault_chat(&db, &v.id, Some(&turn.thread_id), &[f2.id.clone()], "исковая давность").expect("miss turn");
    assert!(miss.content.contains("не найдено"));

    let _ = fs::remove_dir_all(&storage);
    let _ = fs::remove_dir_all(&src);
}

#[test]
fn test_review_table_json_extraction_fenced_and_offline_fallback() {
    use crate::core::vault::analysis::{extract_json_value, run_local_review_table, ReviewColumnInput};
    use crate::core::vault::citations::SourceRef;

    let fenced = "Вот результат:\n```json\n{\"cells\": [{\"column_id\": \"c1\", \"value\": \"Отказано\", \"source_ref\": \"S1\", \"quote\": \"Суд отказал\", \"needs_review\": true}]}\n```";
    let parsed = extract_json_value(fenced).expect("parse fenced json");
    assert_eq!(parsed.pointer("/cells/0/value").and_then(|v| v.as_str()), Some("Отказано"));

    let db = Database::open_in_memory().expect("db");
    let storage = temp_vault_dir("rt_store");
    let src = temp_vault_dir("rt_src");
    let v = upsert_vault(&db, UpsertVaultPayload { id: None, name: "Анализ".into(), code: "".into(), description: "".into(), client_id: None }).expect("v");
    let p1 = src.join("Решение АС.txt");
    fs::write(&p1, "Дело № А40-5555/2026 от 12.03.2026. Суд взыскал неустойку по ст. 330 ГК РФ.").expect("p1");
    let f1 = import_vault_file(&db, &storage, &v.id, None, &p1).expect("f1");

    let cols = vec![ReviewColumnInput { id: "col-1".into(), name: "Нормы права".into(), prompt: "Какие статьи закона и неустойка упомянуты?".into() }];
    let rec = run_local_review_table(&db, &v.id, None, "Проверка актов", &[f1.id.clone()], &cols).expect("local review table");
    assert_eq!(rec.kind, "review_table");
    let rows = rec.payload.get("rows").and_then(|v| v.as_array()).expect("rows array");
    assert_eq!(rows.len(), 1);
    let cell = rows[0].pointer("/cells/col-1").expect("cell col-1");
    assert!(cell.get("chunk_id").and_then(|v| v.as_str()).is_some());
    let _ = SourceRef { short_id: "S1".into(), file_id: f1.id, chunk_id: "c".into(), filename: "a".into(), location_label: "b".into() };

    let _ = fs::remove_dir_all(&storage);
    let _ = fs::remove_dir_all(&src);
}

#[test]
fn test_timeline_extraction_and_chronological_sort() {
    use crate::core::vault::analysis::run_local_timeline;

    let db = Database::open_in_memory().expect("db");
    let storage = temp_vault_dir("tl_store");
    let src = temp_vault_dir("tl_src");
    let v = upsert_vault(&db, UpsertVaultPayload { id: None, name: "Хронология".into(), code: "".into(), description: "".into(), client_id: None }).expect("v");
    let p1 = src.join("Хроника.txt");
    fs::write(&p1, "15.06.2026 вынесено решение суда.\n\n10.01.2026 заключен договор поставки.\n\n02.04.2026 направлена претензия.").expect("p1");
    let f1 = import_vault_file(&db, &storage, &v.id, None, &p1).expect("f1");

    let rec = run_local_timeline(&db, &v.id, "История спора", &[f1.id]).expect("timeline");
    let events = rec.payload.get("events").and_then(|v| v.as_array()).expect("events");
    assert_eq!(events.len(), 3);
    assert_eq!(events[0].get("date").and_then(|v| v.as_str()), Some("2026-01-10"));
    assert_eq!(events[1].get("date").and_then(|v| v.as_str()), Some("2026-04-02"));
    assert_eq!(events[2].get("date").and_then(|v| v.as_str()), Some("2026-06-15"));

    let _ = fs::remove_dir_all(&storage);
    let _ = fs::remove_dir_all(&src);
}
