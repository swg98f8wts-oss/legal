pub const CORE_TABLES_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS codes (
    id TEXT PRIMARY KEY,
    short_code TEXT NOT NULL,
    title TEXT NOT NULL,
    full_title TEXT NOT NULL,
    category TEXT NOT NULL,
    edition_date TEXT NOT NULL,
    source TEXT NOT NULL,
    is_bundled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS articles (
    id TEXT PRIMARY KEY,
    code_id TEXT NOT NULL REFERENCES codes(id) ON DELETE CASCADE,
    section_title TEXT NOT NULL DEFAULT '',
    chapter_title TEXT NOT NULL DEFAULT '',
    article_num TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    body_text TEXT NOT NULL,
    clauses_json TEXT NOT NULL DEFAULT '[]',
    stemmed_text TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_articles_code_num ON articles(code_id, article_num);

CREATE TABLE IF NOT EXISTS pravo_publications (
    id TEXT PRIMARY KEY,
    eo_number TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    publish_date TEXT NOT NULL,
    authority TEXT NOT NULL DEFAULT '',
    block_code TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    source_url TEXT NOT NULL DEFAULT '',
    imported_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS court_cases (
    id TEXT PRIMARY KEY,
    case_number TEXT NOT NULL,
    court_name TEXT NOT NULL,
    court_level TEXT NOT NULL,
    decision_date TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    legal_position TEXT NOT NULL,
    full_text TEXT NOT NULL DEFAULT '',
    cited_articles_json TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL DEFAULT 'seed',
    stemmed_text TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_court_cases_level_cat ON court_cases(court_level, category);

CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    short_name TEXT NOT NULL DEFAULT '',
    inn TEXT NOT NULL DEFAULT '',
    ogrn TEXT NOT NULL DEFAULT '',
    kpp TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    contact_person TEXT NOT NULL DEFAULT '',
    matter_summary TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    is_builtin INTEGER NOT NULL DEFAULT 0,
    content_json TEXT NOT NULL,
    variables_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
    template_id TEXT REFERENCES templates(id) ON DELETE SET NULL,
    content_json TEXT NOT NULL,
    plain_text TEXT NOT NULL DEFAULT '',
    claim_amount_kopecks INTEGER,
    state_duty_kopecks INTEGER,
    court_type TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_documents_client ON documents(client_id);

CREATE TABLE IF NOT EXISTS document_versions (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    content_json TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_doc_versions_doc ON document_versions(document_id, created_at);

CREATE TABLE IF NOT EXISTS client_files (
    id TEXT PRIMARY KEY,
    client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
    filename TEXT NOT NULL,
    ext TEXT NOT NULL,
    disk_path TEXT NOT NULL,
    extracted_text TEXT NOT NULL DEFAULT '',
    stemmed_text TEXT NOT NULL DEFAULT '',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_client_files_client ON client_files(client_id);

CREATE TABLE IF NOT EXISTS chat_threads (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    tool_calls_json TEXT NOT NULL DEFAULT '[]',
    linked_doc_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages(thread_id, created_at);

CREATE TABLE IF NOT EXISTS key_rates (
    effective_from TEXT PRIMARY KEY,
    rate_percent REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vaults (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vault_folders (
    id TEXT PRIMARY KEY,
    vault_id TEXT NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vault_folders_vault ON vault_folders(vault_id);

CREATE TABLE IF NOT EXISTS vault_files (
    id TEXT PRIMARY KEY,
    vault_id TEXT NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
    folder_id TEXT REFERENCES vault_folders(id) ON DELETE SET NULL,
    source_doc_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
    filename TEXT NOT NULL,
    ext TEXT NOT NULL,
    disk_path TEXT NOT NULL DEFAULT '',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    doc_category TEXT NOT NULL DEFAULT 'case_material',
    ocr_status TEXT NOT NULL DEFAULT 'ready',
    page_count INTEGER NOT NULL DEFAULT 1,
    needs_review INTEGER NOT NULL DEFAULT 0,
    review_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vault_files_vault ON vault_files(vault_id, updated_at);

CREATE TABLE IF NOT EXISTS vault_chunks (
    id TEXT PRIMARY KEY,
    vault_id TEXT NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
    file_id TEXT NOT NULL REFERENCES vault_files(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    page_number INTEGER,
    location_label TEXT NOT NULL,
    content TEXT NOT NULL,
    stemmed_text TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_vault_chunks_file ON vault_chunks(file_id, chunk_index);
CREATE INDEX IF NOT EXISTS idx_vault_chunks_vault ON vault_chunks(vault_id);

CREATE TABLE IF NOT EXISTS vault_analyses (
    id TEXT PRIMARY KEY,
    vault_id TEXT NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    scope_file_ids_json TEXT NOT NULL DEFAULT '[]',
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vault_analyses_vault ON vault_analyses(vault_id, updated_at);
"#;
