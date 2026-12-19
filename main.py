"""Entrypoint for the hourly Bluesky quotes bot."""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv

from generator import generate_quote
from image_generator import generate_image
from posters import BlueskyPoster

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


def main() -> int:
    dry_run = is_dry_run()
    history = load_posted(POSTED_PATH)

    quote, theme, source = generate_quote(history, FALLBACK_PATH)
    image_bytes, image_source, image_alt = generate_image(quote, theme)

    print("\n--- Generated Post ---")
    print(f"Genre       : {theme}")
    print(f"Text source : {source}")
    print(f"Image source: {image_source or 'none (text-only)'}")
    print(f"Length      : {len(quote)} chars")
    print(f"Quote       : {quote}")
    print("----------------------\n")

    if dry_run:
        if image_bytes:
            PREVIEW_IMAGE_PATH.write_bytes(image_bytes)
            print(f"DRY_RUN=true -> Saved preview image to {PREVIEW_IMAGE_PATH.name}.")
        print("DRY_RUN=true -> Skipping Bluesky post and not saving to posted.json.")
        return 0

    poster = BlueskyPoster(max_retries=3)
    poster.post(quote, image=image_bytes, image_alt=image_alt)

    history.append(
        {
            "quote": quote,
            "theme": theme,
            "source": source,
            "image_source": image_source,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )
    save_posted(POSTED_PATH, history)
    print(f"Saved quote to {POSTED_PATH.name} (total posted: {len(history)}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
