"""Discord poster implementation using a channel webhook (no server required)."""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
import uuid


class DiscordPoster:
    """Posts text updates (and optional images) to a Discord channel via webhook."""

    def __init__(
        self,
        webhook_url: str | None = None,
        max_retries: int = 3,
        retry_delay_seconds: float = 3.0,
    ) -> None:
        self.webhook_url = (
            webhook_url
            if webhook_url is not None
            else os.environ.get("DISCORD_WEBHOOK_URL", "")
        ).strip()
        self.max_retries = max_retries
        self.retry_delay_seconds = retry_delay_seconds

    def is_configured(self) -> bool:
        """Return True when DISCORD_WEBHOOK_URL is set."""
        return bool(self.webhook_url)

    def _validate_credentials(self) -> None:
        if not self.webhook_url:
            raise EnvironmentError(
                "Missing required Discord environment variable: DISCORD_WEBHOOK_URL"
            )

    def _build_request(self, text: str, image: bytes | None) -> urllib.request.Request:
        headers = {
            "User-Agent": "DiscordBot (https://github.com/bigem-hub/bluesky_quote_generation, 1.0)"
        }
        payload = {"content": text}

        if not image:
            body = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
            return urllib.request.Request(
                self.webhook_url, data=body, headers=headers, method="POST"
            )

        boundary = f"----QuoteBotBoundary{uuid.uuid4().hex}"
        crlf = b"\r\n"
        parts = [
            f"--{boundary}".encode(),
            b'Content-Disposition: form-data; name="payload_json"',
            b"Content-Type: application/json",
            b"",
            json.dumps(payload).encode("utf-8"),
            f"--{boundary}".encode(),
            b'Content-Disposition: form-data; name="files[0]"; filename="quote.png"',
            b"Content-Type: image/png",
            b"",
            image,
            f"--{boundary}--".encode(),
            b"",
        ]
        body = crlf.join(parts)
        headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
        return urllib.request.Request(
            self.webhook_url, data=body, headers=headers, method="POST"
        )

    def post(
        self,
        text: str,
        image: bytes | None = None,
        image_alt: str = "",
    ) -> str:
        """Post text (and optional image) to Discord via webhook with retries."""
        del image_alt  # Webhooks attach the raw image directly.
        self._validate_credentials()
        last_error: Exception | None = None

        for attempt in range(1, self.max_retries + 1):
            try:
                mode = "with image" if image else "text-only"
                print(
                    f"Posting to Discord webhook ({mode}, "
                    f"attempt {attempt}/{self.max_retries})..."
                )
                req = self._build_request(text, image)
                with urllib.request.urlopen(req, timeout=30) as resp:
                    status = resp.status
                    print(f"Posted to Discord successfully! (HTTP {status})")
                    return f"discord:http-{status}"
            except urllib.error.HTTPError as exc:
                detail = exc.read().decode("utf-8", errors="ignore")[:300]
                last_error = RuntimeError(f"HTTP {exc.code}: {detail}")
                print(
                    f"Discord post failed on attempt {attempt}/{self.max_retries}: "
                    f"HTTP {exc.code}: {detail}"
                )
            except Exception as exc:
                last_error = exc
                print(f"Discord post failed on attempt {attempt}/{self.max_retries}: {exc}")

            if attempt < self.max_retries:
                wait_seconds = self.retry_delay_seconds * attempt
                print(f"Retrying in {wait_seconds:.0f}s...")
                time.sleep(wait_seconds)

        raise RuntimeError(
            f"Failed to post to Discord after {self.max_retries} attempts. Last error: {last_error}"
        ) from last_error
