"""Self-dispatch chain that replaces GitHub's unreliable `schedule` cron.

GitHub throttles `schedule` triggers heavily (this repo saw ~7 runs in 21 hours
instead of 144), so each completed post run schedules the next one itself:

    post.yml finishes -> chain.yml sleeps until last_post + 600s -> dispatch post.yml

The cron entries stay in post.yml as a backup; the due-gate makes a duplicate
trigger harmless.

Environment:
    GH_TOKEN / GITHUB_TOKEN  -- token able to call workflow_dispatch (actions:write)
    GITHUB_REPOSITORY        -- "owner/repo" (provided by Actions)
    CHAIN_DISABLED           -- "true" stops the chain (emergency brake)
    CHAIN_MAX_SLEEP_SECONDS  -- hard cap on the wait (default 660)

Stdlib only.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

POST_INTERVAL_SECONDS = 600
# Never sleep longer than one interval + slack, and never re-dispatch faster
# than this even if the clock says we're overdue (avoids a tight loop when
# storage reads fail).
MIN_SLEEP_SECONDS = 60
DEFAULT_MAX_SLEEP_SECONDS = POST_INTERVAL_SECONDS + 60
# Dispatch this many seconds early to absorb CI startup (checkout + pip
# install + quote/image generation, ~115s) so the post lands near the 600s
# mark. The due-gate in post_due.py opens at 480s, so dispatching at ~485s
# still clears it.
CHAIN_LEAD_SECONDS = 115
WORKFLOW_FILE = "post.yml"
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
            picked = _pick_bluesky_dt(rows)
            if picked is not None:
                return picked
        except Exception as exc:  # noqa: BLE001 - fall back to local file
            print(f"chain: Supabase lookup failed ({exc}); using posted.json", file=sys.stderr)

    try:
        rows = json.loads((BASE_DIR / "posted.json").read_text(encoding="utf-8"))
        if isinstance(rows, dict):
            rows = rows.get("posts", [])
        return _pick_bluesky_dt(rows)
    except Exception as exc:  # noqa: BLE001
        print(f"chain: posted.json unreadable ({exc})", file=sys.stderr)
        return None


def _pick_bluesky_dt(rows: list) -> datetime | None:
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


def _compute_wait() -> float:
    max_sleep = float(
        (os.environ.get("CHAIN_MAX_SLEEP_SECONDS") or "").strip()
        or DEFAULT_MAX_SLEEP_SECONDS
    )
    last_dt = _latest_timestamp()
    if last_dt is None:
        print("chain: no post history -> dispatching after a short floor.")
        return float(MIN_SLEEP_SECONDS)
    elapsed = (datetime.now(timezone.utc) - last_dt).total_seconds()
    wait = POST_INTERVAL_SECONDS - elapsed - CHAIN_LEAD_SECONDS
    print(
        f"chain: last post {int(elapsed)}s ago -> next slot in {int(wait)}s "
        f"(target {POST_INTERVAL_SECONDS}s cadence, lead {CHAIN_LEAD_SECONDS}s)."
    )
    if wait > max_sleep:
        print(f"chain: clamping wait to {int(max_sleep)}s.")
        wait = max_sleep
    if wait < MIN_SLEEP_SECONDS:
        wait = MIN_SLEEP_SECONDS
    return wait


def _sleep(seconds: float) -> None:
    """Sleep in chunks so the Actions log shows progress."""
    remaining = seconds
    while remaining > 0:
        chunk = min(60.0, remaining)
        time.sleep(chunk)
        remaining -= chunk
        if remaining > 0:
            print(f"chain: {int(remaining)}s until next dispatch...")


def _dispatch() -> bool:
    repo = (os.environ.get("GITHUB_REPOSITORY") or "").strip()
    token = (
        (os.environ.get("GH_TOKEN") or "").strip()
        or (os.environ.get("GITHUB_TOKEN") or "").strip()
    )
    if not repo or not token:
        print("chain: missing GITHUB_REPOSITORY or token; cannot dispatch.", file=sys.stderr)
        return False

    endpoint = (
        f"https://api.github.com/repos/{repo}/actions/workflows/{WORKFLOW_FILE}/dispatches"
    )
    payload = json.dumps({"ref": "main"}).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json",
            "User-Agent": "hollow-wisdom-chain/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            print(f"chain: dispatched {WORKFLOW_FILE} (HTTP {resp.status}).")
            return True
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:300]
        print(f"chain: dispatch failed HTTP {exc.code}: {detail}", file=sys.stderr)
        return False
    except Exception as exc:  # noqa: BLE001
        print(f"chain: dispatch failed: {exc}", file=sys.stderr)
        return False


def main() -> int:
    if (os.environ.get("CHAIN_DISABLED") or "").strip().lower() in {"1", "true", "yes"}:
        print("chain: disabled via CHAIN_DISABLED.")
        return 0

    wait = _compute_wait()
    _sleep(wait)
    return 0 if _dispatch() else 1


if __name__ == "__main__":
    sys.exit(main())
