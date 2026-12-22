#!/usr/bin/env python3
"""Fetch all 12 complete RF codes from official pravo.gov.ru EBPI/IPS into a gzipped JSON corpus."""

import gzip
import html
import json
import re
import sys
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

from ebpi_sources import CODES_SPEC

EBPI_HOST = "http://actual.pravo.gov.ru:8000/api/ebpi/"
IPS_BASE = "http://pravo.gov.ru/proxy/ips/?doc_itself=&nd={nd}&fulltext=1"
ARTICLE_HEAD_RE = re.compile(r"^Статья\s+(\d+(?:[\.\-]\d+)*)(?:\.\s*(.*)|\s*)$")
SECTION_RE = re.compile(r"^(?:РАЗДЕЛ|Раздел)\s+[IVXLC\d]+[\.\s]*(.*)$")
CHAPTER_RE = re.compile(r"^(?:ГЛАВА|Глава)\s+[\d\.]+[\.\s]*(.*)$")
CLAUSE_START_RE = re.compile(r"^(\d+(?:\.\d+)?)\.\s+(.+)$")
REPEALED_RE = re.compile(r"(?:статья\s+утратила\s+силу|утратила\s+силу|исключена)", re.I)


def fetch_ebpi_html(doc_hash: str) -> tuple[str, str]:
    q = urllib.parse.quote(json.dumps({"hash": doc_hash, "ttl": 1}))
    req = urllib.request.Request(f"{EBPI_HOST}redactions/?bpa=ebpi&t={q}", headers={"User-Agent": "LegalDesktop/0.2"})
    meta = json.loads(urllib.request.urlopen(req, timeout=30).read().decode("utf-8"))
    reds = meta.get("redactions") or []
    if not reds:
        raise RuntimeError(f"No redactions for hash {doc_hash}")
    latest = next(
        (r for r in reds if "актуальн" in str(r.get("redcaption") or "").lower()),
        next((r for r in reds if r.get("redstateid") == 3), reds[0]),
    )
    redid = latest["redid"]
    raw_date = str(latest.get("reddate") or "")
    ed = f"{raw_date[:4]}-{raw_date[4:6]}-{raw_date[6:8]}" if len(raw_date) == 8 else str(date.today())
    req2 = urllib.request.Request(f"{EBPI_HOST}redtext?bpa=ebpi&t={redid}&ttl=1", headers={"User-Agent": "LegalDesktop/0.2"})
    data = json.loads(urllib.request.urlopen(req2, timeout=60).read().decode("utf-8"))
    return data.get("redtext") or "", ed


def fetch_ips_html(nd: str) -> tuple[str, str]:
    req = urllib.request.Request(IPS_BASE.format(nd=nd), headers={"User-Agent": "LegalDesktop/0.2"})
    raw = urllib.request.urlopen(req, timeout=45).read()
    return raw.decode("cp1251", errors="ignore"), str(date.today())


def html_to_lines(raw_html: str) -> list[str]:
    body = raw_html.split("<body", 1)[-1]
    body = re.sub(r"<style[^>]*>.*?</style>|<script[^>]*>.*?</script>", "", body, flags=re.S | re.I)
    body = re.sub(r"</?(?:p|div|br|tr|li|h\d)[^>]*>", "\n", body, flags=re.I)
    body = html.unescape(re.sub(r"<[^>]+>", "", body))
    return [re.sub(r"\s+", " ", line).strip() for line in body.splitlines() if line.strip()]


def build_clauses(body_lines: list[str], kind: str) -> list[dict]:
    clauses: list[dict] = []
    for line in body_lines:
        m = CLAUSE_START_RE.match(line)
        if m:
            clauses.append({"num": m.group(1), "kind": kind, "text": m.group(2).strip(), "subclauses": []})
        elif clauses:
            clauses[-1]["text"] = f"{clauses[-1]['text']}\n{line}"
        else:
            clauses.append({"num": "1", "kind": kind, "text": line, "subclauses": []})
    return clauses


def parse_code_lines(lines: list[str], code_id: str, kind: str) -> list[dict]:
    articles: dict[str, dict] = {}
    order: list[str] = []
    section, chapter = "", ""
    cur_num: str | None = None
    cur_title, cur_sec, cur_chap = "", "", ""
    cur_lines: list[str] = []

    def flush():
        if not cur_num:
            return
        body = "\n".join(cur_lines).strip()
        is_rep = (not body or len(body) < 180) and bool(REPEALED_RE.search(f"{cur_title} {body}"))
        status = "repealed" if is_rep else "active"
        clauses = build_clauses(cur_lines, kind)
        title = cur_title.strip() or ("Утратила силу" if is_rep else f"Статья {cur_num}")
        if cur_num not in articles or len(body) > len(articles[cur_num]["body"]):
            if cur_num not in articles:
                order.append(cur_num)
            articles[cur_num] = {
                "num": cur_num, "title": title, "sec": cur_sec, "chap": cur_chap,
                "status": status, "body": body, "clauses": clauses,
            }

    for line in lines:
        if SECTION_RE.match(line) and len(line) < 160:
            section = line
            continue
        if CHAPTER_RE.match(line) and len(line) < 160:
            chapter = line
            continue
        m = ARTICLE_HEAD_RE.match(line)
        if m:
            flush()
            cur_num, cur_title, cur_sec, cur_chap, cur_lines = m.group(1), (m.group(2) or "").strip(), section, chapter, []
        elif cur_num is not None:
            cur_lines.append(line)
    flush()
    return [articles[n] for n in order]


def main() -> int:
    out_path = Path(__file__).resolve().parent.parent / "src-tauri" / "resources" / "rf-codes-full.json.gz"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    corpus = []
    total = 0
    for spec in CODES_SPEC:
        merged: list[dict] = []
        seen: set[str] = set()
        edition = str(date.today())
        for src_kind, src_id in spec["sources"]:
            raw_html, ed = fetch_ebpi_html(src_id) if src_kind == "ebpi" else fetch_ips_html(src_id)
            edition = max(edition, ed)
            for art in parse_code_lines(html_to_lines(raw_html), spec["id"], spec["clause_kind"]):
                if art["num"] not in seen:
                    seen.add(art["num"])
                    merged.append(art)
        total += len(merged)
        print(f"  {spec['id']:12s}: {len(merged):4d} articles (ed. {edition})", flush=True)
        corpus.append({
            "id": spec["id"], "short_code": spec["short_code"], "title": spec["title"],
            "full_title": spec["full_title"], "category": spec["category"],
            "edition_date": edition, "articles": merged,
        })
    raw_bytes = json.dumps(corpus, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with gzip.open(out_path, "wb", compresslevel=9) as fh:
        fh.write(raw_bytes)
    print(f"DONE: {len(corpus)} codes, {total} articles -> {out_path} ({out_path.stat().st_size / 1024 / 1024:.2f} MB gz)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
