"""Cheap due-check printed before pip install in post.yml.

Prints exactly "true" when a new quote should be posted now, "false" when the
last Bluesky post is still within the posting interval (so the expensive
setup/python/pip steps can be skipped). Defaults to "true" on any error so a
storage hiccup never blocks posting.

Stdlib only: no third-party imports, safe to run before `pip install`.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

POST_INTERVAL_SECONDS = 600
# CI startup (checkout + pip install + quote/image generation) takes ~115s
# between dispatch and the actual Bluesky post, so the gate opens 2 minutes
# early (at 480s) to let the chain schedule a post that lands right at 600s.
DUE_AFTER_SECONDS = POST_INTERVAL_SECONDS - 120  # matches main.should_skip_run
# Even FORCE_POST=true posts respect a minimum cooldown to prevent
# rapid-fire duplicates from overlapping triggers.
FORCE_MIN_INTERVAL_SECONDS = 120
BASE_DIR = Path(__file__).resolve().parent.parent


def _latest_timestamp() -> datetime | None:
    """Latest Bluesky post time from Supabase, else local posted.json."""
    url = (os.environ.get("SUPABASE_URL") or "").strip().rstrip("/")
    for suffix in ("/rest/v1", "/rest"):
        if url.endswith(suffix):
            url = url[: -len(suffix)].rstrip("/")
    key = (
        (os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
        or (os.environ.get("SUPABASE_KEY") or "").strip()
    )
    if url and key:
        endpoint = (
            f"{url}/rest/v1/posts"
            "?select=timestamp,posted_to&order=timestamp.desc&limit=10"
        )
        req = urllib.request.Request(
            endpoint,
            headers={
                "apikey": key,
                "Authorization": f"Bearer {key}",
                "Accept": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                rows = json.loads(resp.read().decode("utf-8") or "[]")
            return _pick_bluesky_dt(rows)
        except Exception as exc:  # noqa: BLE001 - fall back to local file
            print(f"post_due: Supabase lookup failed ({exc}); using posted.json", file=sys.stderr)

    try:
        rows = json.loads((BASE_DIR / "posted.json").read_text(encoding="utf-8"))
        if isinstance(rows, dict):
            rows = rows.get("posts", [])
        return _pick_bluesky_dt(rows)
    except Exception as exc:  # noqa: BLE001
        print(f"post_due: posted.json unreadable ({exc})", file=sys.stderr)
        return None


def _pick_bluesky_dt(rows: list) -> datetime | None:
    """Newest timestamp whose entry targets Bluesky (entries without a
    platform list count as Bluesky, matching main._latest_bluesky_dt)."""
    best: datetime | None = None
    for row in rows:
        if not isinstance(row, dict):
            continue
        posted_to = row.get("posted_to")
        if isinstance(posted_to, list) and posted_to and not any(
            "bluesky" in str(p).lower() for p in posted_to
        ):
            continue
        raw = str(row.get("timestamp") or "").strip()
        if not raw:
            continue
        try:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        except ValueError:
            continue
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        if best is None or dt > best:
            best = dt
    return best


def main() -> int:
    last_dt = _latest_timestamp()
    if os.environ.get("FORCE_POST", "").strip().lower() in {"1", "true", "yes"}:
        # Even force posts respect a minimum cooldown to prevent rapid-fire
        # duplicates from overlapping triggers.
        if last_dt is not None:
            elapsed = (datetime.now(timezone.utc) - last_dt).total_seconds()
            if 0 <= elapsed < FORCE_MIN_INTERVAL_SECONDS:
                print("false")
                return 0
        print("true")
        return 0
    if last_dt is None:
        print("true")  # unknown history -> post rather than stall
        return 0
    elapsed = (datetime.now(timezone.utc) - last_dt).total_seconds()
    print("true" if elapsed >= DUE_AFTER_SECONDS else "false")
    return 0


if __name__ == "__main__":
    sys.exit(main())
