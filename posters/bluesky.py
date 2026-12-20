"""Bluesky poster implementation using the atproto library."""

from __future__ import annotations

import io
import os
import time

from atproto import Client
from PIL import Image

# Bluesky rejects any blob larger than 1,000,000 bytes with HTTP 400, which would
# fail the whole post after retries. Keep a little headroom for encoding overhead.
BLUESKY_MAX_IMAGE_BYTES = 950_000
_IMAGE_QUALITY_STEPS = (90, 82, 74, 66, 58, 50)
_SHRINK_FACTOR = 0.85
_MAX_SHRINKS = 5


def prepare_image_for_upload(image: bytes) -> bytes:
    """Re-encode an image so it fits under Bluesky's blob size limit.

    JPEG/PNG blobs that already fit are passed through untouched; anything
    larger (or in an unsupported container) is converted to JPEG with
    progressively lower quality and, if needed, smaller dimensions.
    """
    is_jpeg = image[:3] == b"\xff\xd8\xff"
    is_png = image[:4] == b"\x89PNG"
    if len(image) <= BLUESKY_MAX_IMAGE_BYTES and (is_jpeg or is_png):
        return image

    print(f"Image is {len(image):,} bytes; re-encoding for Bluesky's 1MB upload limit...")
    with Image.open(io.BytesIO(image)) as img:
        if img.mode in ("RGBA", "LA", "P"):
            base = img.convert("RGBA")
            background = Image.new("RGB", base.size, (10, 12, 18))
            background.paste(base, mask=base.split()[-1])
            rgb = background
        else:
            rgb = img.convert("RGB")

    for _ in range(_MAX_SHRINKS):
        for quality in _IMAGE_QUALITY_STEPS:
            buffer = io.BytesIO()
            rgb.save(buffer, format="JPEG", quality=quality, optimize=True)
            data = buffer.getvalue()
            if len(data) <= BLUESKY_MAX_IMAGE_BYTES:
                print(
                    f"Compressed image to {len(data):,} bytes "
                    f"({rgb.size[0]}x{rgb.size[1]}, JPEG quality={quality})."
                )
                return data
        width, height = rgb.size
        rgb = rgb.resize((max(1, int(width * _SHRINK_FACTOR)), max(1, int(height * _SHRINK_FACTOR))))

    raise RuntimeError("Could not compress image below Bluesky's 1MB upload limit")


class BlueskyPoster:
    """Posts text updates to Bluesky using an app password."""

    def __init__(
        self,
        handle: str | None = None,
        app_password: str | None = None,
        max_retries: int = 3,
        retry_delay_seconds: float = 3.0,
    ) -> None:
        self.handle = (handle if handle is not None else os.environ.get("BSKY_HANDLE", "")).strip()
        self.app_password = (
            app_password
            if app_password is not None
            else os.environ.get("BSKY_APP_PASSWORD", "")
        ).strip()
        self.max_retries = max_retries
        self.retry_delay_seconds = retry_delay_seconds

    def is_configured(self) -> bool:
        """Return True when both BSKY_HANDLE and BSKY_APP_PASSWORD are set."""
        return bool(self.handle and self.app_password)

    def _validate_credentials(self) -> None:
        missing = []
        if not self.handle:
            missing.append("BSKY_HANDLE")
        if not self.app_password:
            missing.append("BSKY_APP_PASSWORD")
        if missing:
            raise EnvironmentError(
                f"Missing required Bluesky environment variable(s): {', '.join(missing)}"
            )

    def post(
        self,
        text: str,
        image: bytes | None = None,
        image_alt: str = "",
    ) -> str:
        """Post text (and optional image) to Bluesky with retries. Returns the post URI."""
        self._validate_credentials()
        last_error: Exception | None = None

        for attempt in range(1, self.max_retries + 1):
            try:
                mode = "with image" if image else "text-only"
                print(
                    f"Posting to Bluesky as @{self.handle} ({mode}, "
                    f"attempt {attempt}/{self.max_retries})..."
                )
                client = Client()
                client.login(self.handle, self.app_password)
                if image:
                    response = client.send_image(
                        text=text,
                        image=prepare_image_for_upload(image),
                        image_alt=image_alt or text,
                    )
                else:
                    response = client.send_post(text=text)
                uri = getattr(response, "uri", "")
                print(f"Posted successfully! URI: {uri}")
                return uri
            except Exception as exc:
                last_error = exc
                print(f"Bluesky post failed on attempt {attempt}/{self.max_retries}: {exc}")
                if attempt < self.max_retries:
                    wait_seconds = self.retry_delay_seconds * attempt
                    print(f"Retrying in {wait_seconds:.0f}s...")
                    time.sleep(wait_seconds)

        raise RuntimeError(
            f"Failed to post to Bluesky after {self.max_retries} attempts. Last error: {last_error}"
        ) from last_error

    def engage_with_interactions(self, max_likes: int = 10) -> int:
        """Safely engage with people who already replied to or mentioned this bot.

        Likes recent unread replies/mentions to welcome real followers organically
        without spamming strangers or mass-following accounts.
        """
        if not self.is_configured():
            return 0
        try:
            client = Client()
            client.login(self.handle, self.app_password)
            resp = client.app.bsky.notification.list_notifications({"limit": 30})
            notifications = getattr(resp, "notifications", None) or []

            liked = 0
            for notif in notifications:
                if liked >= max_likes:
                    break
                if getattr(notif, "is_read", False):
                    continue
                reason = getattr(notif, "reason", "")
                if reason not in ("reply", "mention", "quote"):
                    continue
                uri = getattr(notif, "uri", "")
                cid = getattr(notif, "cid", "")
                if not uri or not cid:
                    continue
                try:
                    client.like(uri=uri, cid=cid)
                    liked += 1
                except Exception as exc:
                    print(f"Skipping like for {uri}: {exc}")

            if notifications:
                seen_at = getattr(notifications[0], "indexed_at", None)
                if seen_at:
                    client.app.bsky.notification.update_seen({"seen_at": seen_at})

            if liked:
                print(f"Organic engagement: liked {liked} recent reply/mention(s).")
            return liked
        except Exception as exc:
            print(f"Organic engagement skipped: {exc}")
            return 0
