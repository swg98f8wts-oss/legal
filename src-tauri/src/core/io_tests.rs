use std::io::Read;
use std::time::Duration;

use serde_json::json;

use crate::core::citations::{check_citations, CitationStatus};
use crate::core::docx_export::export_tiptap_to_docx;
use crate::core::file_import::{import_docx_to_tiptap, import_file_text, save_client_file};
use crate::core::law_import::import_local_law_file;
use crate::core::practice_provider::{
    LocalPracticeProvider, PracticeProvider, PracticeQuery, RemoteRestPracticeProvider,
};
use crate::core::pravo_client::{
    default_pravo_http_config, parse_pravo_response, upsert_pravo_publications,
};
use crate::core::AppError;
use crate::db::Database;

fn temp_path(name: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("legal_io_test_{}", uuid::Uuid::new_v4()));
    let _ = std::fs::create_dir_all(&dir);
    dir.join(name)
}

#[test]
fn test_docx_export_cyrillic_fonts_and_table() {
    let doc = json!({
        "type": "doc",
        "content": [
            { "type": "paragraph", "attrs": { "textAlign": "right" }, "content": [{ "type": "text", "text": "В Арбитражный суд г. Москвы" }] },
            { "type": "heading", "attrs": { "level": 1, "textAlign": "center" }, "content": [{ "type": "text", "text": "ИСКОВОЕ ЗАЯВЛЕНИЕ" }] },
            { "type": "paragraph", "content": [{ "type": "text", "text": "Прошу взыскать задолженность по ст. 395 ГК РФ.", "marks": [{ "type": "bold" }] }] },
            { "type": "table", "content": [
                { "type": "tableRow", "content": [
                    { "type": "tableHeader", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Период" }] }] },
                    { "type": "tableHeader", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Сумма" }] }] }
                ]},
                { "type": "tableRow", "content": [
                    { "type": "tableCell", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "2025" }] }] },
                    { "type": "tableCell", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "100 000 руб." }] }] }
                ]}
            ]}
        ]
    });
    let out = temp_path("claim.docx");
    export_tiptap_to_docx(&doc, &out).expect("docx export");

    let mut zip = zip::ZipArchive::new(std::fs::File::open(&out).expect("open")).expect("zip");
    let mut xml = String::new();
    zip.by_name("word/document.xml").expect("doc xml").read_to_string(&mut xml).expect("read");

    assert!(xml.contains("В Арбитражный суд г. Москвы") && xml.contains("ИСКОВОЕ ЗАЯВЛЕНИЕ"));
    assert!(xml.contains("Times New Roman") && xml.contains("<w:rFonts"));
    assert!(xml.contains("<w:tbl") && xml.contains("<w:tcW"));
    assert!(xml.contains("1701") && xml.contains("850"));
}

#[test]
fn test_docx_roundtrip_and_corrupt_file_errors() {
    let doc = json!({
        "type": "doc",
        "content": [
            { "type": "paragraph", "content": [{ "type": "text", "text": "Договор поставки № 12" }] },
            { "type": "table", "content": [{ "type": "tableRow", "content": [
                { "type": "tableCell", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Ячейка А" }] }] },
                { "type": "tableCell", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Ячейка Б" }] }] }
            ]}]}
        ]
    });
    let docx_path = temp_path("roundtrip.docx");
    export_tiptap_to_docx(&doc, &docx_path).expect("export");

    let parsed = import_docx_to_tiptap(&docx_path).expect("import docx").to_string();
    assert!(parsed.contains("Договор поставки № 12") && parsed.contains("Ячейка А") && parsed.contains("\"table\""));

    let db = Database::open_in_memory().expect("db");
    let saved = save_client_file(&db, &temp_path("store"), None, &docx_path).expect("save");
    assert!(saved.extracted_text.contains("Договор поставки"));

    let corrupt = temp_path("corrupt.docx");
    std::fs::write(&corrupt, b"not a zip archive").expect("write corrupt");
    assert!(matches!(import_docx_to_tiptap(&corrupt), Err(AppError::Validation(_))));

    let empty_pdf = temp_path("scan.pdf");
    let mut pdf = lopdf::Document::with_version("1.5");
    let pages_id = pdf.new_object_id();
    let page_id = pdf.add_object(lopdf::dictionary! { "Type" => "Page", "Parent" => pages_id });
    pdf.objects.insert(pages_id, lopdf::Object::Dictionary(lopdf::dictionary! {
        "Type" => "Pages", "Kids" => vec![page_id.into()], "Count" => 1
    }));
    let catalog_id = pdf.add_object(lopdf::dictionary! { "Type" => "Catalog", "Pages" => pages_id });
    pdf.trailer.set("Root", catalog_id);
    pdf.save(&empty_pdf).expect("save pdf");

    match import_file_text(&empty_pdf) {
        Err(AppError::PdfNoTextLayer(msg)) => assert!(msg.contains("текстового слоя")),
        other => panic!("expected PdfNoTextLayer, got {:?}", other),
    }
}

#[test]
fn test_pravo_json_deserialization_and_timeout_config() {
    let cfg = default_pravo_http_config();
    assert_eq!(cfg.connect_timeout, Duration::from_secs(10));
    assert_eq!(cfg.timeout, Duration::from_secs(20));

    let fixture = r#"{"items":[{"eoNumber":"0001202612220004","publishDateShort":"2026-12-22T00:00:00","complexName":"Указ Президента РФ от 22.12.2026 № 981","name":"О государственной пошлине","title":"Указ Президента РФ<br /> № 981","summary":"Изменения по государственной пошлине"}]}"#;
    let items = parse_pravo_response(fixture).expect("parse pravo");
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].publish_date, "2026-12-22");
    assert!(!items[0].title.contains("<br"));
    assert!(crate::commands::system::collect_system_fonts().iter().any(|f| f == "Times New Roman"));

    let db = Database::open_in_memory().expect("db");
    assert_eq!(upsert_pravo_publications(&db, &items).expect("upsert").inserted_or_updated, 1);
    let fts_count: i64 = db.with_conn(|c| {
        c.query_row("SELECT COUNT(*) FROM pravo_publications_fts WHERE pravo_publications_fts MATCH 'пошлине'", [], |r| r.get(0)).map_err(AppError::from)
    }).expect("fts");
    assert_eq!(fts_count, 1);
}

#[tokio::test]
async fn test_manual_local_law_import_and_remote_practice_contract() {
    let db = Database::open_in_memory().expect("db");
    let law_json = temp_path("custom_law.json");
    let payload = json!({
        "code": { "id": "GK_RF", "short_code": "ГК РФ", "title": "Гражданский кодекс РФ", "full_title": "Гражданский кодекс Российской Федерации", "category": "civil", "edition_date": "2026-01-01", "source": "local_import" },
        "articles": [{ "article_num": "777", "title": "Тестовая норма импорта", "status": "active", "body_text": "Специальное правило импортированного закона." }]
    });
    std::fs::write(&law_json, payload.to_string()).expect("write law");
    assert_eq!(import_local_law_file(&db, &law_json).expect("import law").articles_imported, 1);

    let checked = check_citations(&db, "На основании ст. 777 ГК РФ").expect("check");
    assert_eq!(checked.len(), 1);
    assert_eq!(checked[0].status, CitationStatus::Active);

    let remote = RemoteRestPracticeProvider::new("https://practice.example.ru/api", Some("secret-token".into()));
    let req = remote.build_search_request(&PracticeQuery {
        q: Some("неустойка".into()), article: Some("333".into()), level: Some("vs_rf".into()), limit: 15,
    }).expect("build req");
    let url = req.url().as_str();
    assert!(url.starts_with("https://practice.example.ru/api/cases?") && url.contains("article=333") && url.contains("level=vs_rf") && url.contains("limit=15"));
    assert_eq!(req.headers().get("authorization").and_then(|v| v.to_str().ok()), Some("Bearer secret-token"));

    assert!(LocalPracticeProvider::new(&db).search(&PracticeQuery::default()).await.expect("local").is_empty());
}
