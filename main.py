"""Entrypoint for the Bluesky quotes bot (runs every 15 minutes via GitHub Actions)."""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv

from generator import generate_music_pick, generate_quote
from image_generator import generate_image
from posters import BlueskyPoster, DiscordPoster

BASE_DIR = Path(__file__).resolve().parent
POSTED_PATH = BASE_DIR / "posted.json"
FALLBACK_PATH = BASE_DIR / "fallback.json"
PREVIEW_IMAGE_PATH = BASE_DIR / "preview.png"

BLUESKY_MAX_POST_LENGTH = 300

# Loads .env for local runs; does not overwrite real env vars (e.g. GitHub Secrets).
load_dotenv(BASE_DIR / ".env")


def is_dry_run() -> bool:
    """Return True when DRY_RUN env var is set to 'true' (case-insensitive)."""
    return os.environ.get("DRY_RUN", "").strip().lower() == "true"


def load_posted(path: Path) -> list[dict | str]:
    """Load posted quotes history from posted.json."""
    if not path.exists():
        return []
    raw = path.read_text(encoding="utf-8").strip()
    if not raw:
        return []
    data = json.loads(raw)
    if not isinstance(data, list):
        raise ValueError(f"{path.name} must contain a JSON list.")
    return data


def save_posted(path: Path, history: list[dict | str]) -> None:
    """Write updated history back to posted.json."""
    path.write_text(
        json.dumps(history, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def format_post_text(quote: str, song_title: str, artist: str) -> str:
    """Combine the quote and its matching music pairing within Bluesky's 300-char limit."""
    music_line = f"♪ {song_title} — {artist}"
    combined = f"{quote}\n\n{music_line}"
    if len(combined) <= BLUESKY_MAX_POST_LENGTH:
        return combined
    return quote


def main() -> int:
    dry_run = is_dry_run()
    history = load_posted(POSTED_PATH)

    quote, theme, source = generate_quote(history, FALLBACK_PATH)
    song_title, artist, music_source = generate_music_pick(quote, theme)
    image_bytes, image_source, image_alt, has_overlay = generate_image(quote, theme)
    post_text = format_post_text(quote, song_title, artist)

    print("\n--- Generated Post ---")
    print(f"Genre        : {theme}")
    print(f"Text source  : {source}")
    print(f"Music        : {song_title} — {artist} ({music_source})")
    print(f"Image source : {image_source or 'none (text-only)'}")
    print(f"Quote overlay: {'yes' if has_overlay else 'no'}")
    print(f"Post length  : {len(post_text)} chars")
    print(f"Post text    :\n{post_text}")
    print("----------------------\n")

    if dry_run:
        if image_bytes:
            PREVIEW_IMAGE_PATH.write_bytes(image_bytes)
            print(f"DRY_RUN=true -> Saved preview image to {PREVIEW_IMAGE_PATH.name}.")
        print("DRY_RUN=true -> Skipping Bluesky post and not saving to posted.json.")
        return 0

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
            # Music pairing is for Bluesky only; Discord receives just the quote + image.
            target_text = post_text if name == "bluesky" else quote
            poster.post(target_text, image=image_bytes, image_alt=image_alt)
            posted_to.append(name)
        except Exception as exc:
            errors.append(f"{name}: {exc}")
            print(f"ERROR posting to {name}: {exc}")

    if not posted_to:
        raise RuntimeError(f"All posters failed: {'; '.join(errors)}")

    history.append(
        {
            "quote": quote,
            "theme": theme,
            "source": source,
            "music": f"{song_title} — {artist}",
            "music_source": music_source,
            "image_source": image_source,
            "image_overlay": has_overlay,
            "posted_to": posted_to,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )
    save_posted(POSTED_PATH, history)
    print(f"Saved quote to {POSTED_PATH.name} (posted to: {', '.join(posted_to)}, total: {len(history)}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
