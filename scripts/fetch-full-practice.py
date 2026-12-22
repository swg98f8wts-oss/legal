#!/usr/bin/env python3
"""Builds compressed offline Russian court practice corpus (VS RF Plenums + KSRF).

Sources (100% open & free):
1. HuggingFace open dataset `Alexey5676/russian-supreme-court-plenum-acts` (`plenum_resolutions.jsonl`)
2. Official `http://publication.pravo.gov.ru/api/Documents?Block=court` (Constitutional Court RF)
"""

from __future__ import annotations

import gzip
import json
import pathlib
import re
import subprocess

PLENUM_URL = (
    "https://huggingface.co/datasets/Alexey5676/russian-supreme-court-plenum-acts"
    "/resolve/main/plenum_resolutions.jsonl"
)
KSRF_API = "http://publication.pravo.gov.ru/api/Documents?Block=court&PageSize=30&index={page}"
OUT_PATH = pathlib.Path(__file__).resolve().parent.parent / "src-tauri" / "resources" / "rf-practice-full.json.gz"

CODE_ALIASES = {
    "гк": "GK_RF", "апк": "APK_RF", "гпк": "GPK_RF", "кас": "KAS_RF",
    "тк": "TK_RF", "нк": "NK_RF", "ук": "UK_RF", "коап": "KOAP_RF",
    "ск": "SK_RF", "жк": "ZHK_RF", "упк": "UK_RF", "конституц": "CONSTITUTION",
}
CITE_RE = re.compile(
    r"(?:ст\.|стать[еийяю]|статьях)\s*(\d+(?:\.\d+)?)\s+(ГК|АПК|ГПК|КАС|ТК|НК|УК|КоАП|СК|ЖК|Конституц[а-я]*)",
    re.IGNORECASE,
)


def fetch_bytes(url: str) -> bytes:
    return subprocess.check_output(
        ["curl", "-sSL", "--max-time", "60", "-A", "LegalDesktop/0.3", url],
    )


def clean_ws(text: str) -> str:
    text = re.sub(r"<br\s*/?>", " ", text or "", flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def extract_cited_articles(text: str) -> list[str]:
    seen: list[str] = []
    for art, code_raw in CITE_RE.findall(text):
        key = code_raw.lower()
        code_id = next((v for k, v in CODE_ALIASES.items() if key.startswith(k)), None)
        if code_id:
            ref = f"{code_id}:{art}"
            if ref not in seen:
                seen.append(ref)
            if len(seen) >= 16:
                break
    return seen


def map_category(raw: str, title: str) -> str:
    low = f"{raw} {title}".lower()
    if any(w in low for w in ("потребител", "зозпп")):
        return "consumer"
    if any(w in low for w in ("трудов", "увольнен", "работник")):
        return "labor"
    if any(w in low for w in ("арбитраж", "банкрот", "корпоратив", "апк")):
        return "arbitration"
    if any(w in low for w in ("уголовн", "ук рф", "упк")):
        return "criminal"
    if any(w in low for w in ("административ", "коап", "кас", "налог")):
        return "admin"
    return "civil"


def load_plenums() -> list[dict]:
    raw = fetch_bytes(PLENUM_URL).decode("utf-8", "replace")
    cases: list[dict] = []
    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        row = json.loads(line)
        text = (row.get("text") or "").strip()
        title = clean_ws(row.get("title") or "")
        ann = clean_ws(row.get("annotation") or "")
        if not title and not text:
            continue
        num = str(row.get("number") or "").strip()
        year = str(row.get("year") or "").strip()
        date_str = str(row.get("date_accepted") or row.get("date_published") or "")[:10]
        if not date_str and year:
            date_str = f"{year}-01-01"
        case_num = f"Постановление Пленума ВС РФ № {num}" if num else title[:64]
        body_clean = text[:5500]
        summary = ann[:500] if ann else clean_ws(body_clean)[:420]
        position = ann[:600] if ann else clean_ws(body_clean[:700])
        cited = extract_cited_articles(f"{title} {ann} {body_clean[:6000]}")
        cases.append({
            "id": f"vs-plenum-{row.get('id', len(cases))}",
            "case_number": case_num,
            "court_name": "Верховный Суд Российской Федерации",
            "court_level": "plenum",
            "decision_date": date_str,
            "category": map_category(str(row.get("category") or ""), f"{title} {ann}"),
            "title": title or case_num,
            "summary": summary,
            "legal_position": position,
            "full_text": body_clean,
            "cited_articles": cited,
            "source": "vsrf_plenum",
        })
    return cases


def load_ksrf(pages: int = 8) -> list[dict]:
    cases: list[dict] = []
    seen_eo: set[str] = set()
    for page in range(1, pages + 1):
        try:
            data = json.loads(fetch_bytes(KSRF_API.format(page=page)).decode("utf-8", "replace"))
        except Exception as err:
            print(f"WARN KSRF page {page}: {err}")
            break
        items = data.get("items") or []
        if not items:
            break
        for it in items:
            eo = str(it.get("eoNumber") or "").strip()
            if not eo or eo in seen_eo:
                continue
            seen_eo.add(eo)
            title = clean_ws(it.get("complexName") or it.get("name") or "")
            if not title:
                continue
            num_m = re.search(r"№\s*([0-9А-Яа-яA-Za-z/-]+)", title)
            case_num = f"Постановление КС РФ № {num_m.group(1)}" if num_m else f"Акт КС РФ ({eo})"
            pub_date = str(it.get("publishDateShort") or "")[:10]
            cited = extract_cited_articles(title)
            cases.append({
                "id": f"ksrf-{eo}",
                "case_number": case_num,
                "court_name": "Конституционный Суд Российской Федерации",
                "court_level": "supreme",
                "decision_date": pub_date,
                "category": map_category("", title),
                "title": title,
                "summary": title,
                "legal_position": title,
                "full_text": f"{title}\n\nОфициальное опубликование: http://publication.pravo.gov.ru/document/{eo}",
                "cited_articles": cited,
                "source": "pravo_ksrf",
            })
    return cases


def main() -> None:
    plenums = load_plenums()
    ksrf = load_ksrf(pages=8)
    combined = plenums + ksrf
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps({"cases": combined}, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with gzip.open(OUT_PATH, "wb", compresslevel=9) as gz:
        gz.write(raw)
    mb = OUT_PATH.stat().st_size / (1024 * 1024)
    print(f"DONE: {len(plenums)} VS RF Plenums + {len(ksrf)} KSRF = {len(combined)} cases ({mb:.2f} MB gz)")


if __name__ == "__main__":
    main()
