use std::fs::File;
use std::io::Read;
use std::path::Path;

use quick_xml::events::Event;
use quick_xml::Reader;
use serde_json::{json, Map, Value};

use crate::core::AppError;

#[derive(Default)]
struct ParaState {
    align: Option<String>,
    runs: Vec<Value>,
}

#[derive(Default)]
struct RunState {
    bold: bool,
    italic: bool,
    underline: bool,
    text: String,
}

fn push_run(para: &mut ParaState, run: &mut RunState) {
    if run.text.is_empty() {
        return;
    }
    let mut marks = Vec::new();
    if run.bold { marks.push(json!({ "type": "bold" })); }
    if run.italic { marks.push(json!({ "type": "italic" })); }
    if run.underline { marks.push(json!({ "type": "underline" })); }
    let node = if marks.is_empty() {
        json!({ "type": "text", "text": run.text })
    } else {
        json!({ "type": "text", "text": run.text, "marks": marks })
    };
    para.runs.push(node);
    *run = RunState::default();
}

fn finalize_paragraph(para: ParaState) -> Value {
    let mut obj = Map::new();
    obj.insert("type".into(), json!("paragraph"));
    if let Some(align) = para.align {
        obj.insert("attrs".into(), json!({ "textAlign": align }));
    }
    if !para.runs.is_empty() {
        obj.insert("content".into(), Value::Array(para.runs));
    }
    Value::Object(obj)
}

/// Parses a `.docx` file's `word/document.xml` into TipTap ProseMirror JSON.
pub fn parse_docx_to_tiptap(path: &Path) -> Result<Value, AppError> {
    let file = File::open(path)?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| AppError::Validation(format!("Некорректный DOCX-архив: {e}")))?;
    let mut xml = String::new();
    let mut entry = archive
        .by_name("word/document.xml")
        .map_err(|_| AppError::Validation("В DOCX отсутствует word/document.xml".into()))?;
    entry
        .read_to_string(&mut xml)
        .map_err(|e| AppError::Validation(format!("Не удалось прочитать word/document.xml: {e}")))?;
    parse_document_xml(&xml)
}

fn parse_document_xml(xml: &str) -> Result<Value, AppError> {
    let mut reader = Reader::from_str(xml);
    let (mut blocks, mut rows, mut row, mut cell) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let (mut in_tbl, mut in_p, mut in_r, mut in_t) = (false, false, false, false);
    let (mut para, mut run) = (ParaState::default(), RunState::default());

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => match e.name().as_ref() {
                b"w:tbl" => { in_tbl = true; rows.clear(); }
                b"w:tr" => row.clear(),
                b"w:tc" => cell.clear(),
                b"w:p" => { in_p = true; para = ParaState::default(); }
                b"w:r" => { in_r = true; run = RunState::default(); }
                b"w:t" => in_t = true,
                _ => {}
            },
            Ok(Event::Empty(e)) => match e.name().as_ref() {
                b"w:b" if in_r => run.bold = true,
                b"w:i" if in_r => run.italic = true,
                b"w:u" if in_r => run.underline = true,
                b"w:jc" if in_p => {
                    for attr in e.attributes().flatten().filter(|a| a.key.as_ref() == b"w:val") {
                        if let Ok(v) = attr.unescape_value() {
                            para.align = Some(match v.as_ref() {
                                "center" => "center", "right" => "right", "both" => "justify", _ => "left",
                            }.to_string());
                        }
                    }
                }
                _ => {}
            },
            Ok(Event::Text(t)) if in_t && in_r => {
                if let Ok(s) = t.unescape() { run.text.push_str(&s); }
            }
            Ok(Event::End(e)) => match e.name().as_ref() {
                b"w:t" => in_t = false,
                b"w:r" => { push_run(&mut para, &mut run); in_r = false; }
                b"w:p" => {
                    let p = finalize_paragraph(std::mem::take(&mut para));
                    if in_tbl { cell.push(p); } else { blocks.push(p); }
                    in_p = false;
                }
                b"w:tc" => row.push(json!({ "type": "tableCell", "content": std::mem::take(&mut cell) })),
                b"w:tr" => rows.push(json!({ "type": "tableRow", "content": std::mem::take(&mut row) })),
                b"w:tbl" => { blocks.push(json!({ "type": "table", "content": std::mem::take(&mut rows) })); in_tbl = false; }
                _ => {}
            },
            Ok(Event::Eof) => break,
            Err(e) => return Err(AppError::Validation(format!("Повреждённый XML в DOCX: {e}"))),
            _ => {}
        }
    }
    Ok(json!({ "type": "doc", "content": blocks }))
}

/// Recursively extracts plain text from TipTap ProseMirror JSON.
pub fn extract_plain_text_from_tiptap(node: &Value) -> String {
    let mut out = String::new();
    collect_text(node, &mut out);
    out.trim().to_string()
}

fn collect_text(node: &Value, out: &mut String) {
    if let Some(text) = node.get("text").and_then(Value::as_str) {
        out.push_str(text);
    }
    if let Some(children) = node.get("content").and_then(Value::as_array) {
        for child in children {
            collect_text(child, out);
        }
        if matches!(node.get("type").and_then(Value::as_str), Some("paragraph" | "heading" | "tableRow"))
            && !out.ends_with('\n')
        {
            out.push('\n');
        }
    }
}
