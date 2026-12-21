#!/usr/bin/env python3
"""Antigravity Stop hook: automatic cooldown & recovery on model timeout/unavailable errors."""

import hashlib
import json
import os
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

MAX_RETRIES = 3
DELAYS_SECONDS = (15, 25, 35)
RESET_WINDOW_SECONDS = 600  # Reset consecutive error counter after 10 min of healthy work

PERMANENT_ERROR_MARKERS = (
    "unauthenticated",
    "invalid api key",
    "invalid_api_key",
    "permission denied",
    "billing",
    "account suspended",
)


def allow_stop() -> None:
    print(json.dumps({"decision": "allow"}))
    sys.exit(0)


def log_event(message: str) -> None:
    try:
        log_path = Path(__file__).resolve().parent.parent / "recovery.log"
        ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
        with log_path.open("a", encoding="utf-8") as fh:
            fh.write(f"[{ts}] {message}\n")
    except OSError:
        pass


def state_file_for(conversation_id: str) -> Path:
    digest = hashlib.sha256(conversation_id.encode("utf-8")).hexdigest()[:16]
    return Path(tempfile.gettempdir()) / f"antigravity-retry-{digest}.json"


def load_state(path: Path, now: float) -> int:
    if not path.exists():
        return 0
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        last_ts = float(data.get("last_ts", 0))
        if now - last_ts > RESET_WINDOW_SECONDS:
            return 0
        return int(data.get("count", 0))
    except (OSError, ValueError, TypeError):
        return 0


def save_state(path: Path, count: int, now: float) -> None:
    try:
        path.write_text(
            json.dumps({"count": count, "last_ts": now}),
            encoding="utf-8",
        )
    except OSError:
        pass


def main() -> None:
    try:
        raw = sys.stdin.read().strip()
        payload = json.loads(raw) if raw else {}
    except (ValueError, OSError):
        allow_stop()

    reason = str(payload.get("terminationReason") or "")
    if reason != "ERROR":
        allow_stop()

    error_text = str(payload.get("error") or "")
    error_lower = error_text.lower()
    if any(marker in error_lower for marker in PERMANENT_ERROR_MARKERS):
        log_event(f"Skip recovery (permanent error): {error_text[:160]}")
        allow_stop()

    conversation_id = str(payload.get("conversationId") or "default")
    now = time.time()
    state_path = state_file_for(conversation_id)
    attempts = load_state(state_path, now)

    if attempts >= MAX_RETRIES:
        log_event(
            f"conv={conversation_id[:8]} max retries ({MAX_RETRIES}) reached; stopping. err={error_text[:160]}"
        )
        allow_stop()

    next_attempt = attempts + 1
    override = os.environ.get("AGY_RECOVERY_DELAY_OVERRIDE")
    if override is not None:
        delay = max(0.0, float(override))
    else:
        delay = float(DELAYS_SECONDS[min(attempts, len(DELAYS_SECONDS) - 1)])

    save_state(state_path, next_attempt, now)
    log_event(
        f"conv={conversation_id[:8]} attempt={next_attempt}/{MAX_RETRIES} sleep={delay}s err={error_text[:160]}"
    )

    if delay > 0:
        time.sleep(delay)

    recovery_instruction = (
        f"Авто-восстановление после сбоя/таймаута модели (попытка {next_attempt}/{MAX_RETRIES}). "
        "Сначала проверь, какие файлы уже сохранены на диске и что отмечено в PROGRESS.md, "
        "чтобы не переделывать готовое. Продолжи с места остановки, строго соблюдая лимит: "
        "не более ~120-150 строк за один вызов write_file и не более 1-2 небольших файлов за ход."
    )

    print(
        json.dumps(
            {
                "decision": "continue",
                "reason": recovery_instruction,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
