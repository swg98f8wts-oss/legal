pub mod ai;
pub mod calculators;
pub mod citations;
pub mod citations_aliases;
pub mod docx_export;
pub mod docx_parse;
pub mod error;
pub mod file_import;
pub mod law_import;
pub mod practice_provider;
pub mod pravo_client;
pub mod stemmer;
pub mod tools;
pub mod vault;

#[cfg(test)]
mod citations_tests;
#[cfg(test)]
mod io_tests;

pub use calculators::{
    calculate_penalty, calculate_state_duty, ClaimKind, CourtType, PartyKind, PenaltyMode,
    PenaltyPeriodRow, PenaltyRequest, PenaltyResult, StateDutyRequest, StateDutyResult,
};
pub use citations::{
    check_citations, parse_citations, CheckedCitation, CitationRef, CitationStatus,
};
pub use docx_export::export_tiptap_to_docx;
pub use error::AppError;
pub use file_import::{
    import_docx_to_tiptap, import_file_text, save_client_file, ClientFileRecord, ImportedFile,
};
pub use law_import::{import_local_law_file, ImportLawReport};
pub use practice_provider::{
    LocalPracticeProvider, PracticeCase, PracticeProvider, PracticeQuery,
    RemoteRestPracticeProvider,
};
pub use pravo_client::{sync_pravo_publications, PravoPublicationInput, SyncReport};
pub use stemmer::stem_russian;
