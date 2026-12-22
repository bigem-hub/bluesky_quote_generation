"""Entrypoint for the Bluesky quotes bot (runs every 10 minutes via GitHub Actions)."""

from __future__ import annotations

import json
import os
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv

from generator import generate_quote
from image_generator import generate_image
from posters import BlueskyPoster, DiscordPoster
from storage import append_post, load_config, load_posts

BASE_DIR = Path(__file__).resolve().parent
POSTED_PATH = BASE_DIR / "posted.json"
FALLBACK_PATH = BASE_DIR / "fallback.json"
PREVIEW_IMAGE_PATH = BASE_DIR / "preview.png"

# Loads .env for local runs; does not overwrite real env vars (e.g. GitHub Secrets).
load_dotenv(BASE_DIR / ".env")


def is_dry_run() -> bool:
    """Return True when DRY_RUN env var is set to 'true' (case-insensitive)."""
    return os.environ.get("DRY_RUN", "").strip().lower() == "true"


def load_posted(path: Path) -> list[dict | str]:
    """Load posted quotes history from Supabase (if enabled) or posted.json."""
    del path
    return load_posts()


def save_posted(path: Path, history: list[dict | str]) -> None:
    """Write updated history back to posted.json."""
    path.write_text(
        json.dumps(history, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


POST_INTERVAL_SECONDS = 10 * 60
MAX_WAIT_SECONDS = 120
# Even FORCE_POST=true posts respect a minimum cooldown so overlapping
# triggers (watchdog + Post Now + manual dispatch) can't rapid-fire duplicates.
FORCE_MIN_INTERVAL_SECONDS = 120
BLUESKY_MAX_POST_LENGTH = 300
ENGAGEMENT_PROBABILITY = 0.45

ENGAGEMENT_PROMPTS = [
    "Does this hit too close?",
    "Be honest — relate or not?",
    "Save this for the late nights.",
    "Repost if you felt this.",
    "Who else thinks about this at night?",
    "Drop a line if this sounds like you.",
    "Agree or disagree?",
]


def _format_bluesky_post(quote: str) -> str:
    """Optionally append a short, natural reply hook for Bluesky follower engagement."""
    if random.random() >= ENGAGEMENT_PROBABILITY:
        return quote
    hook = random.choice(ENGAGEMENT_PROMPTS)
    combined = f"{quote}\n\n{hook}"
    return combined if len(combined) <= BLUESKY_MAX_POST_LENGTH else quote


def _latest_bluesky_dt(history: list[dict | str]) -> datetime | None:
    """Return the UTC timestamp of the newest Bluesky post (ignoring Discord-only entries)."""
    for entry in reversed(history):
        if not isinstance(entry, dict) or not entry.get("timestamp"):
            continue
        posted_to = entry.get("posted_to")
        if isinstance(posted_to, list) and posted_to:
            if not any("bluesky" in str(p).lower() for p in posted_to):
                continue
        try:
            dt = datetime.fromisoformat(str(entry["timestamp"]).replace("Z", "+00:00"))
            return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def _wait_until_exact_slot(history: list[dict | str]) -> None:
    """When triggered early, wait the remaining few seconds to post exactly at +10 min."""
    last_dt = _latest_bluesky_dt(history)
    if last_dt is None:
        return
    target_ts = last_dt.timestamp() + POST_INTERVAL_SECONDS
    wait_seconds = target_ts - datetime.now(timezone.utc).timestamp()
    if 0 < wait_seconds <= MAX_WAIT_SECONDS:
        print(f"Prepared early! Waiting {wait_seconds:.1f}s to post right at the 10-minute mark...")
        time.sleep(wait_seconds)


def should_skip_run(history: list[dict | str]) -> bool:
    """Skip redundant runs (GitHub cron, dispatches, bot trigger) posted too recently.

    Applies to EVERY trigger event, not just `schedule`, so overlapping triggers
    (offset cron + Discord dispatcher + Post Now button) can never double-post.
    Set FORCE_POST=true to bypass the normal 9-minute gate, but even forced
    posts respect a 2-minute minimum cooldown to prevent rapid-fire duplicates.
    """
    last_dt = _latest_bluesky_dt(history)
    if last_dt is None:
        return False
    elapsed = (datetime.now(timezone.utc) - last_dt).total_seconds()
    if os.environ.get("FORCE_POST", "").strip().lower() in {"1", "true", "yes"}:
        if 0 <= elapsed < FORCE_MIN_INTERVAL_SECONDS:
            event = os.environ.get("GITHUB_EVENT_NAME", "").strip() or "manual"
            print(
                f"Skipping force {event} run: last Bluesky post was {int(elapsed)}s ago "
                f"(minimum {FORCE_MIN_INTERVAL_SECONDS}s cooldown)."
            )
            return True
        return False
    if 0 <= elapsed < (POST_INTERVAL_SECONDS - 120):
        event = os.environ.get("GITHUB_EVENT_NAME", "").strip() or "manual"
        print(
            f"Skipping redundant {event} run: last Bluesky post was {int(elapsed)}s ago "
            f"(waiting for {POST_INTERVAL_SECONDS}s interval)."
        )
        return True
    return False


def main() -> int:
    dry_run = is_dry_run()
    history = load_posted(POSTED_PATH)

    if not dry_run and should_skip_run(history):
        return 0

    quote, theme, source = generate_quote(history, FALLBACK_PATH)
    cfg = load_config()
    if cfg.get("include_image", True):
        try:
            image_bytes, image_source, image_alt, has_overlay = generate_image(quote, theme)
        except Exception as exc:
            # Never let an image failure block the text quote. Post text-only
            # when every image provider is out of quota / down / unreachable.
            print(f"Image generation failed ({exc}); posting text-only.")
            image_bytes, image_source, image_alt, has_overlay = None, None, "", False
    else:
        print("Image generation disabled in Prompt Studio (text-only mode).")
        image_bytes, image_source, image_alt, has_overlay = None, None, "", False

    print("\n--- Generated Post ---")
    print(f"Genre        : {theme}")
    print(f"Text source  : {source}")
    print(f"Image source : {image_source or 'none (text-only)'}")
    print(f"Quote overlay: {'yes' if has_overlay else 'no'}")
    print(f"Post length  : {len(quote)} chars")
    print(f"Quote        : {quote}")
    print("----------------------\n")

    if dry_run:
        if image_bytes:
            PREVIEW_IMAGE_PATH.write_bytes(image_bytes)
            print(f"DRY_RUN=true -> Saved preview image to {PREVIEW_IMAGE_PATH.name}.")
        print("DRY_RUN=true -> Skipping posting and not saving to posted.json.")
        return 0

    _wait_until_exact_slot(history)

    posters = [
        ("bluesky", BlueskyPoster(max_retries=3)),
        ("discord", DiscordPoster(max_retries=3)),
    ]
    active_posters = [(name, p) for name, p in posters if p.is_configured()]
    if not active_posters:
        raise EnvironmentError(
            "No posting platform configured. Set BSKY_HANDLE + BSKY_APP_PASSWORD "
            "and/or DISCORD_WEBHOOK_URL."
        )

    posted_to: list[str] = []
    errors: list[str] = []
    for name, poster in active_posters:
        try:
            text_to_post = _format_bluesky_post(quote) if name == "bluesky" else quote
            poster.post(text_to_post, image=image_bytes, image_alt=image_alt)
            if name == "bluesky" and hasattr(poster, "engage_with_interactions"):
                poster.engage_with_interactions(max_likes=10)
            posted_to.append(name)
        except Exception as exc:
            errors.append(f"{name}: {exc}")
            print(f"ERROR posting to {name}: {exc}")

    if not posted_to:
        raise RuntimeError(f"All posters failed: {'; '.join(errors)}")

    record = {
        "quote": quote,
        "theme": theme,
        "last_theme": theme,
        "source": source,
        "image_source": image_source,
        "image_overlay": has_overlay,
        "posted_to": posted_to,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    append_post(record, history)
    print(f"Saved quote (posted to: {', '.join(posted_to)}, total seen: {len(history) + 1}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
