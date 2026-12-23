"""File-backed Bluesky Queue helper used by main.py.

Queue items are plain JSON files committed to ``post_queue/<id>.json`` (with
optional visuals in ``queue_media/<id>.<ext>``). The GitHub Actions workflow
checks them out, main.py posts the next due item through the existing
BlueskyPoster, updates its status file, and the workflow commits the status
back to the repo. Stdlib only.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
QUEUE_DIR = BASE_DIR / "post_queue"
MEDIA_DIR = BASE_DIR / "queue_media"

PENDING = "pending"
SCHEDULED = "scheduled"
POSTING = "posting"
PUBLISHED = "published"
FAILED = "failed"
DUE_STATUSES = {PENDING, SCHEDULED}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime | None = None) -> str:
    return (dt or _now()).isoformat().replace("+00:00", "Z")


def _parse_dt(raw: Any) -> datetime | None:
    text = str(raw or "").strip()
    if not text:
        return None
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def item_path(item_id: str) -> Path:
    return QUEUE_DIR / f"{item_id}.json"


def load_queue_items() -> list[dict[str, Any]]:
    """Load every valid queue item from post_queue (missing dir -> [])."""
    if not QUEUE_DIR.is_dir():
        return []
    items: list[dict[str, Any]] = []
    for path in sorted(QUEUE_DIR.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001 - skip corrupt files, keep queue working
            print(f"queue: skipping unreadable item {path.name}: {exc}")
            continue
        if not isinstance(data, dict):
            continue
        if not data.get("id"):
            data["id"] = path.stem
        data.setdefault("kind", "text")
        data.setdefault("text", "")
        data.setdefault("alt", "")
        data.setdefault("status", PENDING)
        data.setdefault("createdAt", _iso())
        items.append(data)
    return items


def save_queue_item(item: dict[str, Any]) -> None:
    """Persist one item back to its JSON file (preserving other files)."""
    QUEUE_DIR.mkdir(parents=True, exist_ok=True)
    item = dict(item)
    item["updatedAt"] = _iso()
    item_id = str(item.get("id") or "").strip()
    if not item_id:
        raise ValueError("Queue item is missing an id")
    item_path(item_id).write_text(
        json.dumps(item, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def _is_due(item: dict[str, Any], now: datetime) -> bool:
    status = str(item.get("status") or PENDING)
    if status not in DUE_STATUSES:
        return False
    scheduled = _parse_dt(item.get("scheduledAt"))
    if scheduled is not None and scheduled > now:
        return False
    return True


def _sort_key(item: dict[str, Any]) -> tuple[int, datetime, str]:
    # Items with a due scheduled time go first (in time order); pending items
    # wait for the next available slot in FIFO creation order.
    scheduled = _parse_dt(item.get("scheduledAt"))
    created = _parse_dt(item.get("createdAt")) or datetime.min.replace(tzinfo=timezone.utc)
    key = scheduled if scheduled is not None else created
    return (0 if scheduled is not None else 1, key, str(item.get("id") or ""))


def next_due_item(now: datetime | None = None) -> dict[str, Any] | None:
    """Return the next queue item eligible to post right now, else None."""
    current = now or _now()
    due = [item for item in load_queue_items() if _is_due(item, current)]
    if not due:
        return None
    due.sort(key=_sort_key)
    return due[0]


def recover_interrupted_posting() -> list[dict[str, Any]]:
    """Mark items stuck in 'posting' from an interrupted run as failed.

    Workflow runs are serialized by a concurrency group, so any item still in
    'posting' when a new run starts was interrupted (timeout/crash). We mark
    it failed instead of blindly retrying, so a post that may already have
    reached Bluesky is never published twice.
    """
    recovered: list[dict[str, Any]] = []
    for item in load_queue_items():
        if str(item.get("status") or "") != POSTING:
            continue
        item["status"] = FAILED
        item["error"] = (
            "Previous publish attempt was interrupted. Check Bluesky, then retry if needed."
        )
        save_queue_item(item)
        recovered.append(item)
    return recovered


def claim_item(item: dict[str, Any]) -> dict[str, Any]:
    """Mark an item as posting and write it to disk before calling Bluesky."""
    item = dict(item)
    item["status"] = POSTING
    item["claimedAt"] = _iso()
    item["attempts"] = int(item.get("attempts") or 0) + 1
    item["error"] = ""
    save_queue_item(item)
    return item


def mark_published(item: dict[str, Any], uri: str = "") -> dict[str, Any]:
    item = dict(item)
    item["status"] = PUBLISHED
    item["uri"] = uri
    item["error"] = ""
    item["publishedAt"] = _iso()
    item.pop("claimedAt", None)
    save_queue_item(item)
    return item


def mark_failed(item: dict[str, Any], error: str) -> dict[str, Any]:
    item = dict(item)
    item["status"] = FAILED
    item["error"] = str(error or "Posting failed")[:400]
    item.pop("claimedAt", None)
    save_queue_item(item)
    return item


def load_item_media(item: dict[str, Any]) -> bytes | None:
    """Read the stored image bytes for a visual queue item."""
    media = item.get("media") or {}
    rel_path = str(media.get("path") or "").strip()
    candidates: list[Path] = []
    if rel_path and rel_path.startswith("queue_media/") and ".." not in rel_path:
        candidates.append(BASE_DIR / rel_path)
    item_id = str(item.get("id") or "").strip()
    if item_id:
        for ext in ("png", "jpg", "jpeg", "webp"):
            candidates.append(MEDIA_DIR / f"{item_id}.{ext}")
    for path in candidates:
        if path.is_file():
            try:
                return path.read_bytes()
            except OSError as exc:
                print(f"queue: could not read media {path}: {exc}")
    return None
