"""Image generation with automatic provider fallback (Cloudflare, Hugging Face, Gemini)."""

from __future__ import annotations

import base64
import json
import os
import urllib.error
import urllib.request

from google import genai
from google.genai import types

CLOUDFLARE_IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell"
HF_IMAGE_MODEL = "black-forest-labs/FLUX.1-schnell"
GEMINI_IMAGE_MODEL = "imagen-3.0-generate-002"

REQUEST_TIMEOUT_SECONDS = 60


def build_image_prompt(quote: str, genre: str) -> str:
    """Create a moody, text-free visual prompt matching the quote and genre."""
    return (
        f"Minimalist, moody, cinematic illustration representing the mood of this {genre}: "
        f'"{quote}". '
        "Dry humor, slightly melancholic, cool muted color palette, clean composition, "
        "subtle film grain, atmospheric lighting. "
        "Strictly NO text, NO words, NO letters, NO captions, NO watermarks."
    )


def _generate_with_cloudflare(prompt: str) -> bytes:
    account_id = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
    api_key = os.environ.get("CLOUDFLARE_API_KEY", "").strip()
    if not account_id or not api_key:
        raise ValueError("Cloudflare credentials not set")

    url = (
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}"
        f"/ai/run/{CLOUDFLARE_IMAGE_MODEL}"
    )
    payload = json.dumps({"prompt": prompt, "steps": 4}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "bluesky-quotes-bot/1.0",
        },
        method="POST",
    )

    with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as resp:
        content_type = resp.headers.get("Content-Type", "")
        raw = resp.read()

    if "application/json" in content_type:
        data = json.loads(raw.decode("utf-8"))
        if not data.get("success", True):
            raise RuntimeError(f"Cloudflare API error: {data.get('errors')}")
        b64_image = (data.get("result") or {}).get("image", "")
        if not b64_image:
            raise RuntimeError("Cloudflare returned JSON without result.image")
        return base64.b64decode(b64_image)

    if not raw:
        raise RuntimeError("Cloudflare returned empty image response")
    return raw


def _generate_with_huggingface(prompt: str) -> bytes:
    hf_token = os.environ.get("HF_TOKEN", "").strip()
    if not hf_token:
        raise ValueError("HF_TOKEN not set")

    url = f"https://router.huggingface.co/hf-inference/models/{HF_IMAGE_MODEL}"
    payload = json.dumps({"inputs": prompt}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        headers={
            "Authorization": f"Bearer {hf_token}",
            "Content-Type": "application/json",
            "Accept": "image/png",
            "User-Agent": "bluesky-quotes-bot/1.0",
        },
        method="POST",
    )

    with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as resp:
        raw = resp.read()

    if not raw:
        raise RuntimeError("Hugging Face returned empty image response")
    return raw


def _generate_with_gemini(prompt: str) -> bytes:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise ValueError("GEMINI_API_KEY not set")

    client = genai.Client(api_key=api_key)
    response = client.models.generate_images(
        model=GEMINI_IMAGE_MODEL,
        prompt=prompt,
        config=types.GenerateImagesConfig(
            number_of_images=1,
            aspect_ratio="1:1",
            output_mime_type="image/png",
        ),
    )
    generated = getattr(response, "generated_images", None) or []
    if not generated:
        raise RuntimeError("Gemini returned no images")
    image_bytes = getattr(generated[0].image, "image_bytes", None)
    if not image_bytes:
        raise RuntimeError("Gemini image payload was empty")
    return image_bytes


def generate_image(quote: str, genre: str) -> tuple[bytes | None, str | None, str]:
    """Generate an accompanying image for the quote.

    Returns (image_bytes_or_none, provider_name_or_none, alt_text).
    Never raises if all providers fail — returns (None, None, alt_text) so the
    bot can still post the quote as text-only.
    """
    prompt = build_image_prompt(quote, genre)
    alt_text = f"Minimalist moody illustration for the quote: {quote}"[:950]

    providers = []
    if os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip() and os.environ.get("CLOUDFLARE_API_KEY", "").strip():
        providers.append(("cloudflare", _generate_with_cloudflare))
    if os.environ.get("HF_TOKEN", "").strip():
        providers.append(("huggingface", _generate_with_huggingface))
    if os.environ.get("GEMINI_API_KEY", "").strip():
        providers.append(("gemini", _generate_with_gemini))

    if not providers:
        print("No image generation API keys configured; posting text-only.")
        return None, None, alt_text

    for name, fn in providers:
        print(f"Generating image with {name}...")
        try:
            image_bytes = fn(prompt)
            print(f"Image generated via {name} ({len(image_bytes):,} bytes).")
            return image_bytes, name, alt_text
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="ignore")[:300]
            print(f"Image provider '{name}' HTTP {exc.code}: {body}")
        except Exception as exc:
            print(f"Image provider '{name}' failed: {exc}")

    print("All image providers failed; falling back to text-only post.")
    return None, None, alt_text
