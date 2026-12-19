"""Pluggable social media posters.

Each poster exposes a `post(text: str)` method so new platforms (e.g., X/Twitter)
can be added without changing orchestration logic in main.py.
"""

from .bluesky import BlueskyPoster
from .discord import DiscordPoster

__all__ = ["BlueskyPoster", "DiscordPoster"]
