#!/usr/bin/env python3
"""Offline RF legal corpus builder for Legal desktop app.

Fetches or reads consolidated RF statutory texts (RTF, HTML, or JSON) from
ips.pravo.gov.ru or local files and imports structured articles & clauses
into the Legal SQLite schema without breaking FTS5 triggers.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import urllib.request
from pathlib import Path
from typing import Any

from law_parser import (
    decode_bytes,
    parse_articles,
    stem_russian,
    strip_html,
    strip_rtf,
)


def load_source(source: str, encoding: str | None = None) -> tuple[str, str]:
    """Reads text from an ips.pravo.gov.ru URL or local file with charset detection."""
    if source.startswith(("http://", "https://")):
        req = urllib.request.Request(source, headers={"User-Agent": "LegalDesktop/1.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw_bytes = resp.read()
            header_charset = resp.headers.get_content_charset()
        ext = Path(source.split("?")[0]).suffix.lower()
        return decode_bytes(raw_bytes, header_charset=header_charset, ext=ext, explicit=encoding), ext

    path = Path(source)
    ext = path.suffix.lower()
    raw_bytes = path.read_bytes()
    return decode_bytes(raw_bytes, header_charset=None, ext=ext, explicit=encoding), ext


def import_into_db(
    db_path: Path,
    code_id: str,
    short_code: str,
    title: str,
    full_title: str,
    category: str,
    edition_date: str,
    articles: list[dict[str, Any]],
) -> int:
    """Upserts code and articles via ON CONFLICT DO UPDATE (FTS5 trigger safe)."""
    conn = sqlite3.connect(str(db_path))
    try:
        with conn:
            conn.execute(
                """INSERT INTO codes (id, short_code, title, full_title, category, edition_date, source, is_bundled)
                   VALUES (?, ?, ?, ?, ?, ?, 'ips.pravo.gov.ru', 0)
                   ON CONFLICT(id) DO UPDATE SET
                     title = excluded.title,
                     full_title = excluded.full_title,
                     edition_date = excluded.edition_date""",
                (code_id, short_code, title, full_title, category, edition_date),
            )
            for art in articles:
                art_id = f"{code_id}:{art['article_num']}"
                clauses_json = json.dumps(art["clauses"], ensure_ascii=False)
                stemmed = stem_russian(f"{art['article_num']} {art['title']} {art['body_text']}")
                conn.execute(
                    """INSERT INTO articles
                       (id, code_id, section_title, chapter_title, article_num, title, status, body_text, clauses_json, stemmed_text)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                       ON CONFLICT(id) DO UPDATE SET
                         title = excluded.title,
                         status = excluded.status,
                         body_text = excluded.body_text,
                         clauses_json = excluded.clauses_json,
                         stemmed_text = excluded.stemmed_text""",
                    (
                        art_id, code_id, art.get("section_title", ""), art.get("chapter_title", ""),
                        art["article_num"], art["title"], art["status"],
                        art["body_text"], clauses_json, stemmed,
                    ),
                )
        return len(articles)
    finally:
        conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Build or update Legal SQLite RF law corpus.")
    parser.add_argument("--db", required=True, type=Path, help="Path to Legal SQLite database")
    parser.add_argument("--source", required=True, help="ips.pravo.gov.ru URL or local RTF/HTML/JSON file")
    parser.add_argument("--code-id", required=True, help="Code identifier, e.g. GK_RF")
    parser.add_argument("--title", required=True, help="Short Russian title, e.g. 'ГК РФ'")
    parser.add_argument("--full-title", required=True, help="Full official title")
    parser.add_argument("--category", default="civil", help="Category: civil, procedural, tax, etc.")
    parser.add_argument("--edition-date", default="2026-01-01", help="Edition date YYYY-MM-DD")
    parser.add_argument("--clause-kind", default="p", choices=["p", "ch"], help="Clause kind")
    parser.add_argument("--encoding", default=None, help="Explicit source encoding (e.g. cp1251, utf-8)")
    args = parser.parse_args()

    raw, ext = load_source(args.source, encoding=args.encoding)
    if ext == ".json":
        articles = json.loads(raw)
    elif ext == ".rtf":
        articles = parse_articles(strip_rtf(raw), clause_kind=args.clause_kind)
    else:
        articles = parse_articles(strip_html(raw), clause_kind=args.clause_kind)

    count = import_into_db(
        args.db, args.code_id, args.code_id, args.title, args.full_title,
        args.category, args.edition_date, articles,
    )
    print(f"Imported {count} articles for {args.code_id} into {args.db}")


if __name__ == "__main__":
    main()
