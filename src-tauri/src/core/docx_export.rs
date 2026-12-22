use std::fs::File;
use std::path::Path;

use docx_rs::{
    AlignmentType, BreakType, Docx, PageMargin, Paragraph, Run, RunFonts, Table, TableCell,
    TableRow, WidthType,
};
use serde_json::Value;

use crate::core::AppError;

const GOST_W: u32 = 11906;
const GOST_H: u32 = 16838;
const GOST_CONTENT_DXA: usize = 9355;
const FONT: &str = "Times New Roman";

fn cyrillic_fonts() -> RunFonts {
    RunFonts::new().ascii(FONT).hi_ansi(FONT).east_asia(FONT).cs(FONT)
}

fn parse_align(node: &Value) -> AlignmentType {
    match node.get("attrs").and_then(|a| a.get("textAlign")).and_then(Value::as_str) {
        Some("center") => AlignmentType::Center,
        Some("right") => AlignmentType::Right,
        Some("justify") => AlignmentType::Both,
        _ => AlignmentType::Left,
    }
}

fn build_run(node: &Value, force_bold: bool, size: usize) -> Option<Run> {
    match node.get("type").and_then(Value::as_str)? {
        "hardBreak" => Some(Run::new().fonts(cyrillic_fonts()).add_break(BreakType::TextWrapping)),
        "text" => {
            let text = node.get("text").and_then(Value::as_str).unwrap_or_default();
            let mut run = Run::new().fonts(cyrillic_fonts()).size(size).add_text(text);
            let mut bold = force_bold;
            if let Some(marks) = node.get("marks").and_then(Value::as_array) {
                for m in marks {
                    match m.get("type").and_then(Value::as_str) {
                        Some("bold") => bold = true,
                        Some("italic") => run = run.italic(),
                        Some("underline") => run = run.underline("single"),
                        _ => {}
                    }
                }
            }
            if bold {
                run = run.bold();
            }
            Some(run)
        }
        _ => None,
    }
}

fn build_paragraph(node: &Value, prefix: Option<&str>, force_bold: bool, size: usize) -> Paragraph {
    let mut para = Paragraph::new().align(parse_align(node));
    if let Some(p) = prefix {
        let mut r = Run::new().fonts(cyrillic_fonts()).size(size).add_text(p);
        if force_bold {
            r = r.bold();
        }
        para = para.add_run(r);
    }
    if let Some(children) = node.get("content").and_then(Value::as_array) {
        for child in children {
            if let Some(run) = build_run(child, force_bold, size) {
                para = para.add_run(run);
            }
        }
    }
    para
}

fn build_table(node: &Value) -> Table {
    let rows_val = node.get("content").and_then(Value::as_array).cloned().unwrap_or_default();
    let cols = rows_val.first().and_then(|r| r.get("content")).and_then(Value::as_array).map(|c| c.len().max(1)).unwrap_or(1);
    let cell_w = GOST_CONTENT_DXA / cols;

    let rows = rows_val.iter().map(|rv| {
        let cells = rv.get("content").and_then(Value::as_array).into_iter().flatten().map(|cv| {
            let is_hdr = cv.get("type").and_then(Value::as_str) == Some("tableHeader");
            let mut cell = TableCell::new().width(cell_w, WidthType::Dxa);
            match cv.get("content").and_then(Value::as_array) {
                Some(blocks) if !blocks.is_empty() => for b in blocks { cell = cell.add_paragraph(build_paragraph(b, None, is_hdr, 22)); },
                _ => cell = cell.add_paragraph(Paragraph::new()),
            }
            cell
        }).collect();
        TableRow::new(cells)
    }).collect();

    Table::new(rows).width(GOST_CONTENT_DXA, WidthType::Dxa)
}

fn append_list(mut docx: Docx, node: &Value, ordered: bool) -> Docx {
    for (idx, item) in node.get("content").and_then(Value::as_array).into_iter().flatten().enumerate() {
        let prefix = if ordered { format!("{}. ", idx + 1) } else { "• ".to_string() };
        for (bi, block) in item.get("content").and_then(Value::as_array).into_iter().flatten().enumerate() {
            docx = docx.add_paragraph(build_paragraph(block, if bi == 0 { Some(&prefix) } else { None }, false, 24));
        }
    }
    docx
}

/// Exports a TipTap ProseMirror JSON document to a GOST A4 `.docx` file with Cyrillic Times New Roman fonts.
pub fn export_tiptap_to_docx(doc_json: &Value, output_path: &Path) -> Result<(), AppError> {
    if doc_json.get("type").and_then(Value::as_str) != Some("doc") {
        return Err(AppError::Validation("Expected TipTap root node with type \"doc\"".into()));
    }
    let mut docx = Docx::new()
        .default_fonts(cyrillic_fonts())
        .page_size(GOST_W, GOST_H)
        .page_margin(PageMargin::new().top(1134).bottom(1134).left(1701).right(850));

    for node in doc_json.get("content").and_then(Value::as_array).into_iter().flatten() {
        match node.get("type").and_then(Value::as_str) {
            Some("paragraph") => docx = docx.add_paragraph(build_paragraph(node, None, false, 24)),
            Some("heading") => {
                let lvl = node.get("attrs").and_then(|a| a.get("level")).and_then(Value::as_u64).unwrap_or(1);
                let sz = match lvl { 1 => 32, 2 => 28, _ => 26 };
                docx = docx.add_paragraph(build_paragraph(node, None, true, sz));
            }
            Some("bulletList") => docx = append_list(docx, node, false),
            Some("orderedList") => docx = append_list(docx, node, true),
            Some("table") => docx = docx.add_table(build_table(node)),
            _ => {}
        }
    }

    if let Some(parent) = output_path.parent().filter(|p| !p.as_os_str().is_empty()) {
        std::fs::create_dir_all(parent)?;
    }
    docx.build()
        .pack(File::create(output_path)?)
        .map_err(|e| AppError::Io(format!("Failed to write DOCX archive: {e}")))?;
    Ok(())
}
