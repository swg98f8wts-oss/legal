pub const FTS_SCHEMA_SQL: &str = r#"
CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
    article_id UNINDEXED,
    code_short,
    article_num,
    title,
    stemmed_text,
    tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS articles_ai AFTER INSERT ON articles BEGIN
    INSERT INTO articles_fts(rowid, article_id, code_short, article_num, title, stemmed_text)
    VALUES (
        new.rowid,
        new.id,
        COALESCE((SELECT short_code FROM codes WHERE id = new.code_id), new.code_id),
        new.article_num,
        new.title,
        new.stemmed_text
    );
END;

CREATE TRIGGER IF NOT EXISTS articles_ad AFTER DELETE ON articles BEGIN
    DELETE FROM articles_fts WHERE rowid = old.rowid;
END;

CREATE TRIGGER IF NOT EXISTS articles_au AFTER UPDATE ON articles BEGIN
    DELETE FROM articles_fts WHERE rowid = old.rowid;
    INSERT INTO articles_fts(rowid, article_id, code_short, article_num, title, stemmed_text)
    VALUES (
        new.rowid,
        new.id,
        COALESCE((SELECT short_code FROM codes WHERE id = new.code_id), new.code_id),
        new.article_num,
        new.title,
        new.stemmed_text
    );
END;

CREATE VIRTUAL TABLE IF NOT EXISTS pravo_publications_fts USING fts5(
    pub_id UNINDEXED,
    eo_number,
    title,
    authority,
    summary,
    tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS pravo_publications_ai AFTER INSERT ON pravo_publications BEGIN
    INSERT INTO pravo_publications_fts(rowid, pub_id, eo_number, title, authority, summary)
    VALUES (new.rowid, new.id, new.eo_number, new.title, new.authority, new.summary);
END;

CREATE TRIGGER IF NOT EXISTS pravo_publications_ad AFTER DELETE ON pravo_publications BEGIN
    DELETE FROM pravo_publications_fts WHERE rowid = old.rowid;
END;

CREATE TRIGGER IF NOT EXISTS pravo_publications_au AFTER UPDATE ON pravo_publications BEGIN
    DELETE FROM pravo_publications_fts WHERE rowid = old.rowid;
    INSERT INTO pravo_publications_fts(rowid, pub_id, eo_number, title, authority, summary)
    VALUES (new.rowid, new.id, new.eo_number, new.title, new.authority, new.summary);
END;

CREATE VIRTUAL TABLE IF NOT EXISTS court_cases_fts USING fts5(
    case_id UNINDEXED,
    case_number,
    court_name,
    title,
    summary,
    legal_position,
    stemmed_text,
    tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS court_cases_ai AFTER INSERT ON court_cases BEGIN
    INSERT INTO court_cases_fts(rowid, case_id, case_number, court_name, title, summary, legal_position, stemmed_text)
    VALUES (new.rowid, new.id, new.case_number, new.court_name, new.title, new.summary, new.legal_position, new.stemmed_text);
END;

CREATE TRIGGER IF NOT EXISTS court_cases_ad AFTER DELETE ON court_cases BEGIN
    DELETE FROM court_cases_fts WHERE rowid = old.rowid;
END;

CREATE TRIGGER IF NOT EXISTS court_cases_au AFTER UPDATE ON court_cases BEGIN
    DELETE FROM court_cases_fts WHERE rowid = old.rowid;
    INSERT INTO court_cases_fts(rowid, case_id, case_number, court_name, title, summary, legal_position, stemmed_text)
    VALUES (new.rowid, new.id, new.case_number, new.court_name, new.title, new.summary, new.legal_position, new.stemmed_text);
END;

CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(
    doc_id UNINDEXED,
    title,
    doc_type,
    plain_text,
    tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS documents_ai AFTER INSERT ON documents BEGIN
    INSERT INTO documents_fts(rowid, doc_id, title, doc_type, plain_text)
    VALUES (new.rowid, new.id, new.title, new.doc_type, new.plain_text);
END;

CREATE TRIGGER IF NOT EXISTS documents_ad AFTER DELETE ON documents BEGIN
    DELETE FROM documents_fts WHERE rowid = old.rowid;
END;

CREATE TRIGGER IF NOT EXISTS documents_au AFTER UPDATE ON documents BEGIN
    DELETE FROM documents_fts WHERE rowid = old.rowid;
    INSERT INTO documents_fts(rowid, doc_id, title, doc_type, plain_text)
    VALUES (new.rowid, new.id, new.title, new.doc_type, new.plain_text);
END;

CREATE VIRTUAL TABLE IF NOT EXISTS client_files_fts USING fts5(
    file_id UNINDEXED,
    filename,
    extracted_text,
    stemmed_text,
    tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS client_files_ai AFTER INSERT ON client_files BEGIN
    INSERT INTO client_files_fts(rowid, file_id, filename, extracted_text, stemmed_text)
    VALUES (new.rowid, new.id, new.filename, new.extracted_text, new.stemmed_text);
END;

CREATE TRIGGER IF NOT EXISTS client_files_ad AFTER DELETE ON client_files BEGIN
    DELETE FROM client_files_fts WHERE rowid = old.rowid;
END;

CREATE TRIGGER IF NOT EXISTS client_files_au AFTER UPDATE ON client_files BEGIN
    DELETE FROM client_files_fts WHERE rowid = old.rowid;
    INSERT INTO client_files_fts(rowid, file_id, filename, extracted_text, stemmed_text)
    VALUES (new.rowid, new.id, new.filename, new.extracted_text, new.stemmed_text);
END;

CREATE VIRTUAL TABLE IF NOT EXISTS vault_chunks_fts USING fts5(
    chunk_id UNINDEXED,
    vault_id UNINDEXED,
    file_id UNINDEXED,
    filename,
    location_label,
    content,
    stemmed_text,
    tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS vault_chunks_ai AFTER INSERT ON vault_chunks BEGIN
    INSERT INTO vault_chunks_fts(rowid, chunk_id, vault_id, file_id, filename, location_label, content, stemmed_text)
    VALUES (
        new.rowid,
        new.id,
        new.vault_id,
        new.file_id,
        COALESCE((SELECT filename FROM vault_files WHERE id = new.file_id), ''),
        new.location_label,
        new.content,
        new.stemmed_text
    );
END;

CREATE TRIGGER IF NOT EXISTS vault_chunks_ad AFTER DELETE ON vault_chunks BEGIN
    DELETE FROM vault_chunks_fts WHERE rowid = old.rowid;
END;

CREATE TRIGGER IF NOT EXISTS vault_chunks_au AFTER UPDATE ON vault_chunks BEGIN
    DELETE FROM vault_chunks_fts WHERE rowid = old.rowid;
    INSERT INTO vault_chunks_fts(rowid, chunk_id, vault_id, file_id, filename, location_label, content, stemmed_text)
    VALUES (
        new.rowid,
        new.id,
        new.vault_id,
        new.file_id,
        COALESCE((SELECT filename FROM vault_files WHERE id = new.file_id), ''),
        new.location_label,
        new.content,
        new.stemmed_text
    );
END;
"#;
