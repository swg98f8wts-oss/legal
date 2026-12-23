use std::collections::HashMap;
use std::sync::OnceLock;

use regex::{Captures, Regex};

#[derive(Debug, Clone)]
pub struct SourceRef {
    pub short_id: String,
    pub file_id: String,
    pub chunk_id: String,
    pub filename: String,
    pub location_label: String,
}

fn labeled_re() -> Option<&'static Regex> {
    static RE: OnceLock<Option<Regex>> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\[\[(S\d+)\|([^\]]+)\]\]").ok()).as_ref()
}

fn bare_re() -> Option<&'static Regex> {
    static RE: OnceLock<Option<Regex>> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\[(S\d+)\]").ok()).as_ref()
}

/// Deterministically resolves short LLM source IDs (`[[S1|Label]]` and `[S1]`) into
/// canonical `[[vault:<file_id>:<chunk_id>|<label>]]` markers. Unknown IDs stay untouched.
pub fn resolve_short_citations(text: &str, refs: &[SourceRef]) -> String {
    if refs.is_empty() {
        return text.to_string();
    }
    let map: HashMap<&str, &SourceRef> = refs.iter().map(|r| (r.short_id.as_str(), r)).collect();

    let after_labeled = match labeled_re() {
        Some(re) => re
            .replace_all(text, |caps: &Captures<'_>| {
                let sid = caps.get(1).map(|m| m.as_str()).unwrap_or("");
                let label = caps.get(2).map(|m| m.as_str().trim()).unwrap_or("");
                if let Some(src) = map.get(sid) {
                    let clean_label = if label.is_empty() {
                        format!("{}, {}", src.filename, src.location_label)
                    } else {
                        label.replace('|', " ")
                    };
                    format!("[[vault:{}:{}|{}]]", src.file_id, src.chunk_id, clean_label)
                } else {
                    caps.get(0).map(|m| m.as_str()).unwrap_or("").to_string()
                }
            })
            .into_owned(),
        None => text.to_string(),
    };

    match bare_re() {
        Some(re) => re
            .replace_all(&after_labeled, |caps: &Captures<'_>| {
                let sid = caps.get(1).map(|m| m.as_str()).unwrap_or("");
                if let Some(src) = map.get(sid) {
                    let label = format!("{}, {}", src.filename, src.location_label).replace('|', " ");
                    format!("[[vault:{}:{}|{}]]", src.file_id, src.chunk_id, label)
                } else {
                    caps.get(0).map(|m| m.as_str()).unwrap_or("").to_string()
                }
            })
            .into_owned(),
        None => after_labeled,
    }
}

pub fn lookup_source_ref<'a>(refs: &'a [SourceRef], short_id: &str) -> Option<&'a SourceRef> {
    let norm = short_id.trim().trim_matches(|c| c == '[' || c == ']');
    refs.iter().find(|r| r.short_id.eq_ignore_ascii_case(norm))
}
