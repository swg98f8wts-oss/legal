export type AppErrorKind =
  | "Db"
  | "NotFound"
  | "Validation"
  | "Io"
  | "Network"
  | "Cancelled"
  | "PdfNoTextLayer"
  | "Internal";

export interface AppErrorPayload {
  kind: AppErrorKind;
  message: string;
}

export interface LawPeekRef {
  codeId: string;
  articleNum: string;
  clauseNum?: string;
}

export interface CodeRecord {
  id: string;
  short_code: string;
  title: string;
  full_title: string;
  category: string;
  edition_date: string;
  source: string;
  is_bundled: boolean;
  article_count: number;
}

export interface ArticleSummary {
  id: string;
  code_id: string;
  section_title: string;
  chapter_title: string;
  article_num: string;
  title: string;
  status: string;
}

export interface LawSearchItem {
  id: string;
  code_id: string;
  short_code: string;
  article_num: string;
  title: string;
  status: string;
  snippet: string;
}

export interface LawSearchResult {
  items: LawSearchItem[];
}

export interface ArticleClause {
  num?: string;
  clause_num?: string;
  kind?: string;
  text: string;
}

export interface ArticleDetail {
  id: string;
  code_id: string;
  short_code: string;
  code_title: string;
  section_title: string;
  chapter_title: string;
  article_num: string;
  title: string;
  status: string;
  body_text: string;
  clauses: ArticleClause[];
  highlight_clause: string | null;
}

export interface CitationRef {
  raw: string;
  start: number;
  end: number;
  char_start: number;
  char_end: number;
  code_id: string;
  article_num: string;
  clause_num: string | null;
  subclause_num: string | null;
}

export type CitationStatus = "active" | "repealed" | "not_in_compact_db";

export interface CheckedCitation {
  citation: CitationRef;
  status: CitationStatus;
  article_id: string | null;
  article_title: string | null;
}

export interface PravoPublicationRecord {
  id: string;
  eo_number: string;
  title: string;
  publish_date: string;
  authority: string;
  block_code: string;
  summary: string;
  source_url: string;
  imported_at: string;
}

export interface PracticeQuery {
  q?: string | null;
  article?: string | null;
  level?: string | null;
  limit: number;
}

export interface PracticeCase {
  id: string;
  case_number: string;
  court_name: string;
  court_level: string;
  decision_date: string;
  category: string;
  title: string;
  summary: string;
  legal_position: string;
  full_text: string;
  cited_articles: string[];
  source: string;
}

export interface SyncReport {
  fetched: number;
  inserted_or_updated: number;
}

export interface ImportLawReport {
  code_id: string;
  articles_imported: number;
}
