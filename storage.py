"""Unified storage helper: uses Supabase when configured, otherwise local JSON files.

Environment variables (optional; enables Supabase backend with zero extra packages):
- SUPABASE_URL: e.g. https://xxxx.supabase.co
- SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_KEY): service role key for server-side read/write
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

POST_RETENTION_HOURS = 5

BASE_DIR = Path(__file__).resolve().parent
POSTED_PATH = BASE_DIR / "posted.json"
BOT_CONFIG_PATH = BASE_DIR / "bot_config.json"

DEFAULT_CONFIG = {
    "mode": "random",
    "selected_theme": "",
    "custom_prompt": "",
    "include_image": True,
    "updated_at": "",
}


def _supabase_creds() -> tuple[str, str]:
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    # Guard against accidentally pasting ".../rest/v1" into SUPABASE_URL.
    for suffix in ("/rest/v1", "/rest"):
        if url.endswith(suffix):
            url = url[: -len(suffix)].rstrip("/")
    key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        or os.environ.get("SUPABASE_KEY", "").strip()
    )
    return url, key


def is_supabase_enabled() -> bool:
    """Return True when both SUPABASE_URL and a Supabase key are configured."""
    url, key = _supabase_creds()
    return bool(url and key)


def _supabase_request(
    method: str,
    path: str,
    *,
    payload: dict | list | None = None,
    prefer: str | None = None,
    timeout: int = 15,
):
    url, key = _supabase_creds()
    full_url = f"{url}/rest/v1/{path}"
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(full_url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8").strip()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")[:300]
        raise RuntimeError(f"HTTP {exc.code} on {method} {path}: {body}") from exc


def load_posts(limit: int = 200) -> list[dict | str]:
    """Load recent posts in chronological order (oldest -> newest)."""
    if is_supabase_enabled():
        try:
            rows = _supabase_request(
                "GET",
                f"posts?select=quote,theme,last_theme,source,image_source,image_overlay,posted_to,timestamp&order=timestamp.desc&limit={limit}",
            )
            if isinstance(rows, list):
                rows.reverse()
                return rows
        except Exception as exc:
            print(f"Supabase load_posts failed (falling back to posted.json): {exc}")

    if not POSTED_PATH.exists():
        return []
    raw = POSTED_PATH.read_text(encoding="utf-8").strip()
    if not raw:
        return []
    data = json.loads(raw)
    return data if isinstance(data, list) else []


def prune_old_posts(max_age_hours: int = POST_RETENTION_HOURS) -> None:
    """Delete Supabase posts older than max_age_hours (default: 5 hours)."""
    if not is_supabase_enabled():
        return
    try:
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=max_age_hours)).isoformat()
        encoded_cutoff = urllib.parse.quote(cutoff, safe="")
        _supabase_request("DELETE", f"posts?timestamp=lt.{encoded_cutoff}", prefer="return=minimal")
        print(f"Pruned Supabase posts older than {max_age_hours}h (before {cutoff}).")
    except Exception as exc:
        print(f"Supabase prune_old_posts skipped: {exc}")


def append_post(record: dict, history: list[dict | str] | None = None) -> None:
    """Save a new post to Supabase (if enabled) or local posted.json."""
    if is_supabase_enabled():
        try:
            payload = {
                "quote": record.get("quote", ""),
                "theme": record.get("theme"),
                "last_theme": record.get("last_theme") or record.get("theme"),
                "source": record.get("source"),
                "image_source": record.get("image_source"),
                "image_overlay": bool(record.get("image_overlay", False)),
                "posted_to": record.get("posted_to", []),
                "timestamp": record.get("timestamp"),
            }
            _supabase_request("POST", "posts", payload=payload, prefer="return=minimal")
            print("Saved post to Supabase.")
            prune_old_posts(POST_RETENTION_HOURS)
            return
        except Exception as exc:
            print(f"Supabase append_post failed (falling back to posted.json): {exc}")

    items = list(history) if history is not None else load_posts()
    items.append(record)
    POSTED_PATH.write_text(
        json.dumps(items, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def get_latest_post_timestamp(platform: str | None = None) -> str | None:
    """Return ISO timestamp of the newest post in Supabase (optionally filtered by platform)."""
    if not is_supabase_enabled():
        return None
    try:
        rows = _supabase_request(
            "GET",
            "posts?select=timestamp,posted_to&order=timestamp.desc&limit=20",
        )
        if not isinstance(rows, list):
            return None
        for row in rows:
            if not isinstance(row, dict) or not row.get("timestamp"):
                continue
            if not platform:
                return str(row["timestamp"])
            posted_to = row.get("posted_to") or []
            if any(platform in str(p).lower() for p in posted_to):
                return str(row["timestamp"])
    except Exception as exc:
        print(f"Supabase get_latest_post_timestamp failed: {exc}")
    return None


def load_config() -> dict:
    """Load Prompt Studio config from Supabase (if enabled) or bot_config.json."""
    if is_supabase_enabled():
        try:
            try:
                rows = _supabase_request(
                    "GET",
                    "bot_config?id=eq.1&select=mode,selected_theme,custom_prompt,include_image,updated_at",
                )
            except Exception as col_exc:
                if "include_image" in str(col_exc):
                    rows = _supabase_request(
                        "GET",
                        "bot_config?id=eq.1&select=mode,selected_theme,custom_prompt,updated_at",
                    )
                else:
                    raise
            if isinstance(rows, list) and rows:
                row = rows[0]
                return {
                    "mode": str(row.get("mode", "random")).strip().lower(),
                    "selected_theme": str(row.get("selected_theme", "")).strip(),
                    "custom_prompt": str(row.get("custom_prompt", "")).strip(),
                    "include_image": bool(row.get("include_image", True)),
                    "updated_at": str(row.get("updated_at", "")).strip(),
                }
        except Exception as exc:
            print(f"Supabase load_config failed (falling back to bot_config.json): {exc}")

    if not BOT_CONFIG_PATH.exists():
        return dict(DEFAULT_CONFIG)
    try:
        data = json.loads(BOT_CONFIG_PATH.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return {
                "mode": str(data.get("mode", "random")).strip().lower(),
                "selected_theme": str(data.get("selected_theme", "")).strip(),
                "custom_prompt": str(data.get("custom_prompt", "")).strip(),
                "include_image": bool(data.get("include_image", True)),
                "updated_at": str(data.get("updated_at", "")).strip(),
            }
    except Exception as exc:
        print(f"Could not read {BOT_CONFIG_PATH.name}: {exc}")
    return dict(DEFAULT_CONFIG)
