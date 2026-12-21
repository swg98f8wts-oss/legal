use rust_stemmers::{Algorithm, Stemmer};

/// Normalizes and stems Russian (and alphanumeric) tokens into space-separated stems
/// for FTS5 indexing and morphological queries.
pub fn stem_russian(text: &str) -> String {
    let stemmer = Stemmer::create(Algorithm::Russian);
    let mut stems = Vec::new();

    for raw_token in text.split(|c: char| !c.is_alphanumeric()) {
        if raw_token.is_empty() {
            continue;
        }
        let normalized = raw_token.to_lowercase().replace('ё', "е");
        let stemmed = stemmer.stem(&normalized);
        if !stemmed.is_empty() {
            stems.push(stemmed.into_owned());
        }
    }

    stems.join(" ")
}
