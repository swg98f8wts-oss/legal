"""Parsing, charset detection, and Russian stemming helpers for build-law-db.py."""

from __future__ import annotations

import html
import re
import sys
from typing import Any

ARTICLE_RE = re.compile(
    r"(?:^|\n)\s*Статья\s+(\d+(?:\.\d+)?)\.\s*([^\n]+)\n(.*?)(?=(?:\n\s*Статья\s+\d+(?:\.\d+)?\.)|\Z)",
    re.DOTALL,
)
CLAUSE_RE = re.compile(
    r"(?:^|\n)\s*(\d+)\.\s+(.*?)(?=(?:\n\s*\d+\.\s)|\Z)",
    re.DOTALL,
)
SUBCLAUSE_RE = re.compile(
    r"(?:^|\n)\s*([0-9]+|[а-яё])\)\s+(.*?)(?=(?:\n\s*(?:[0-9]+|[а-яё])\)\s)|\Z)",
    re.DOTALL,
)
META_CHARSET_RE = re.compile(rb"charset\s*=\s*['\"]?([A-Za-z0-9_-]+)", re.IGNORECASE)
RTF_HEX_RE = re.compile(r"\\'([0-9a-fA-F]{2})")
RTF_CTRL_RE = re.compile(r"\\[a-zA-Z]+-?\d* ?|[{}]")
TAG_RE = re.compile(r"<[^>]+>")
TOKEN_RE = re.compile(r"[0-9A-Za-zА-Яа-яЁё]+")

RU_SUFFIXES = (
    "иями", "ями", "ами", "ого", "его", "ому", "ему", "ыми", "ими",
    "ость", "ение", "ание", "иях", "ях", "ах", "ов", "ев", "ей",
    "ой", "ий", "ый", "ая", "яя", "ое", "ее", "ом", "ем", "ам",
    "ям", "ую", "юю", "ию", "ия", "ие", "их", "ых", "а", "я",
    "о", "е", "у", "ю", "ы", "и", "ь",
)

_FALLBACK_WARNED = False
try:
    import snowballstemmer as _snowball  # type: ignore[import-not-found]
    _RU_STEMMER = _snowball.stemmer("russian")
except ImportError:
    _RU_STEMMER = None


def detect_encoding(
    raw_bytes: bytes, header_charset: str | None = None, ext: str = "", explicit: str | None = None
) -> str:
    """Detects encoding: explicit flag > RTF cp1251 > HTTP header > HTML meta > UTF-8/cp1251."""
    if explicit:
        return explicit
    if ext == ".rtf":
        return "cp1251"
    if header_charset:
        return header_charset
    meta_match = META_CHARSET_RE.search(raw_bytes[:4096])
    if meta_match:
        return meta_match.group(1).decode("ascii", errors="ignore")
    try:
        raw_bytes.decode("utf-8")
        return "utf-8"
    except UnicodeDecodeError:
        return "cp1251"


def decode_bytes(
    raw_bytes: bytes, header_charset: str | None = None, ext: str = "", explicit: str | None = None
) -> str:
    """Decodes raw bytes using detected or explicit encoding."""
    enc = detect_encoding(raw_bytes, header_charset=header_charset, ext=ext, explicit=explicit)
    return raw_bytes.decode(enc, errors="replace")


def stem_russian(text: str) -> str:
    """Stems Russian tokens via snowballstemmer if available, else suffix fallback."""
    global _FALLBACK_WARNED
    tokens = [t.lower().replace("ё", "е") for t in TOKEN_RE.findall(text)]
    if _RU_STEMMER is not None:
        return " ".join(_RU_STEMMER.stemWords(tokens))

    if not _FALLBACK_WARNED:
        print(
            "Note: snowballstemmer not installed; using lightweight Russian suffix stemmer.",
            file=sys.stderr,
        )
        _FALLBACK_WARNED = True

    stems: list[str] = []
    for tok in tokens:
        stemmed = tok
        if len(tok) >= 5:
            for suf in RU_SUFFIXES:
                if tok.endswith(suf) and len(tok) - len(suf) >= 3:
                    stemmed = tok[: -len(suf)]
                    break
        stems.append(stemmed)
    return " ".join(stems)


def strip_rtf(raw: str) -> str:
    """Converts basic cp1251 RTF statutory text into plain UTF-8 lines."""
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
    """Splits an article body into structured multi-line ArticleClause items."""
    clauses: list[dict[str, Any]] = []
    for num, raw_text in CLAUSE_RE.findall(body):
        full_text = re.sub(r"[ \t]+", " ", raw_text).strip()
        subclauses = [
            {"num": sub_num, "text": re.sub(r"\s+", " ", sub_text).strip()}
            for sub_num, sub_text in SUBCLAUSE_RE.findall(full_text)
        ]
        clauses.append({"num": num, "kind": kind, "text": full_text, "subclauses": subclauses})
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
