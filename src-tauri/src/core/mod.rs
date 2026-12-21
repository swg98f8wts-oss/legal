pub mod citations;
pub mod citations_aliases;
pub mod error;
pub mod stemmer;

#[cfg(test)]
mod citations_tests;

pub use citations::{
    check_citations, parse_citations, CheckedCitation, CitationRef, CitationStatus,
};
pub use error::AppError;
pub use stemmer::stem_russian;
