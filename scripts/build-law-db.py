#!/usr/bin/env python3
"""Offline RF legal corpus builder for Legal desktop app.

Fetches or reads consolidated RF statutory texts (RTF, HTML, or JSON) from
ips.pravo.gov.ru or local files and imports structured articles & clauses
into the Legal SQLite schema without breaking FTS5 triggers.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sqlite3
import urllib.request
from pathlib import Path
from typing import Any

ARTICLE_RE = re.compile(
    r"(?:^|\n)\s*Статья\s+(\d+(?:\.\d+)?)\.\s*([^\n]+)\n(.*?)(?=(?:\n\s*Статья\s+\d+(?:\.\d+)?\.)|\Z)",
    re.DOTALL,
)
CLAUSE_RE = re.compile(r"(?:^|\n)\s*(\d+)\.\s+([^\n]+)")
RTF_HEX_RE = re.compile(r"\\'([0-9a-fA-F]{2})")
RTF_CTRL_RE = re.compile(r"\\[a-zA-Z]+-?\d* ?|[{}]")
TAG_RE = re.compile(r"<[^>]+>")
TOKEN_RE = re.compile(r"[0-9A-Za-zА-Яа-яЁё]+")


def normalize_russian(text: str) -> str:
    """Normalizes Russian tokens consistently with stem_russian (lowercase, ё->е)."""
    tokens = [t.lower().replace("ё", "е") for t in TOKEN_RE.findall(text)]
    return " ".join(tokens)


def strip_rtf(raw: str) -> str:
    """Converts basic cp1251/UTF RTF statutory text into plain UTF-8 lines."""
    def _decode_hex(match: re.Match[str]) -> str:
        return bytes.fromhex(match.group(1)).decode("cp1251", errors="ignore")

    text = raw.replace("\\par", "\n").replace("\\line", "\n")
    text = RTF_HEX_RE.sub(_decode_hex, text)
    text = RTF_CTRL_RE.sub("", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def strip_html(raw: str) -> str:
    """Extracts plain text from ips.pravo.gov.ru HTML document."""
    text = re.sub(r"(?i)<(?:br|p|div|li)[^>]*>", "\n", raw)
    text = TAG_RE.sub("", text)
    return html.unescape(re.sub(r"\n{3,}", "\n\n", text)).strip()


def parse_clauses(body: str, kind: str = "p") -> list[dict[str, Any]]:
    """Splits an article body into structured ArticleClause items."""
    clauses: list[dict[str, Any]] = []
    for num, text in CLAUSE_RE.findall(body):
        clauses.append({"num": num, "kind": kind, "text": text.strip(), "subclauses": []})
    if not clauses and body.strip():
        clauses.append({"num": "1", "kind": kind, "text": body.strip(), "subclauses": []})
    return clauses


def parse_articles(plain_text: str, clause_kind: str = "p") -> list[dict[str, Any]]:
    """Parses 'Статья N. Заголовок' blocks into structured article dicts."""
    articles: list[dict[str, Any]] = []
    for num, title, body in ARTICLE_RE.findall(plain_text):
        clean_title = title.strip()
        clean_body = body.strip()
        status = "repealed" if "утратила силу" in clean_title.lower() else "active"
        clauses = parse_clauses(clean_body, kind=clause_kind)
        articles.append({
            "article_num": num.strip(),
            "title": clean_title,
            "status": status,
            "body_text": clean_body,
            "clauses": clauses,
        })
    return articles


def load_source(source: str) -> tuple[str, str]:
    """Reads text from an https://ips.pravo.gov.ru URL or local file path."""
    if source.startswith(("http://", "https://")):
        req = urllib.request.Request(source, headers={"User-Agent": "LegalDesktop/1.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw_bytes = resp.read()
        ext = Path(source.split("?")[0]).suffix.lower()
        encoding = "cp1251" if ext == ".rtf" else "utf-8"
        return raw_bytes.decode(encoding, errors="ignore"), ext
    path = Path(source)
    ext = path.suffix.lower()
    encoding = "cp1251" if ext == ".rtf" else "utf-8"
    return path.read_text(encoding=encoding, errors="ignore"), ext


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
                stemmed = normalize_russian(f"{art['article_num']} {art['title']} {art['body_text']}")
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
    args = parser.parse_args()

    raw, ext = load_source(args.source)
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
