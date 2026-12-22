"""Write Prompt Studio bot_config to Supabase from a workflow.

Used by `.github/workflows/bot-config.yml` so the Supabase row (which overrides
bot_config.json at runtime) can be corrected without needing the service-role
key on a developer machine.

Environment:
    SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  -- required
    CFG_INCLUDE_IMAGE  -- "true"/"false" (optional)
    CFG_MODE           -- random|theme|prompt (optional)
    CFG_THEME          -- selected theme (optional)
    CFG_PROMPT         -- custom prompt (optional)

Stdlib only.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone


def _supabase() -> tuple[str, str]:
    url = (os.environ.get("SUPABASE_URL") or "").strip().rstrip("/")
    for suffix in ("/rest/v1", "/rest"):
        if url.endswith(suffix):
            url = url[: -len(suffix)].rstrip("/")
    key = (
        (os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
        or (os.environ.get("SUPABASE_KEY") or "").strip()
    )
    return url, key


def _request(method: str, endpoint: str, key: str, payload=None) -> tuple[int, str]:
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=data,
        method=method,
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Accept": "application/json",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=representation",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode("utf-8", "replace")


def _bool_env(name: str) -> bool | None:
    raw = (os.environ.get(name) or "").strip().lower()
    if raw in {"true", "1", "yes", "on"}:
        return True
    if raw in {"false", "0", "no", "off"}:
        return False
    return None


def main() -> int:
    url, key = _supabase()
    if not url or not key:
        print("ERROR: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set.", file=sys.stderr)
        return 1

    include_image = _bool_env("CFG_INCLUDE_IMAGE")
    mode = (os.environ.get("CFG_MODE") or "").strip().lower()
    theme = (os.environ.get("CFG_THEME") or "").strip()
    prompt = (os.environ.get("CFG_PROMPT") or "").strip()

    row: dict = {"id": 1, "updated_at": datetime.now(timezone.utc).isoformat()}
    if include_image is not None:
        row["include_image"] = include_image
    if mode in {"random", "theme", "prompt"}:
        row["mode"] = mode
        if mode != "theme":
            row["selected_theme"] = ""
    if theme:
        row["selected_theme"] = theme
    if prompt:
        row["custom_prompt"] = prompt

    if len(row) == 2:
        print("Nothing to change (pass CFG_INCLUDE_IMAGE / CFG_MODE / ...).")
        return 0

    print(f"Upserting bot_config: {json.dumps(row, sort_keys=True)}")
    status, body = _request("POST", f"{url}/rest/v1/bot_config?on_conflict=id", key, row)
    print(f"Supabase HTTP {status}")
    print(body[:600])

    if status >= 400 and "include_image" in body:
        # Column missing: the schema migration was never applied.
        print("ERROR: bot_config.include_image column is missing. Run supabase_schema.sql.")
        return 2
    if status >= 400:
        return 1

    # Read back so the workflow log proves the value stuck.
    status, body = _request(
        "GET",
        f"{url}/rest/v1/bot_config?id=eq.1&select=mode,selected_theme,include_image,updated_at",
        key,
    )
    print(f"Read-back HTTP {status}")
    print(body[:600])
    return 0 if status < 400 else 1


if __name__ == "__main__":
    sys.exit(main())
