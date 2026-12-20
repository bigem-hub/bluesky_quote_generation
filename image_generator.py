"""Image generation with vision fact-checking and optional clean quote overlay."""

from __future__ import annotations

import base64
import io
import json
import os
import random
import textwrap
import urllib.error
import urllib.parse
import urllib.request
import zlib

from google import genai
from google.genai import types
from PIL import Image, ImageDraw, ImageFont, ImageStat

CLOUDFLARE_IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell"
GEMINI_IMAGE_MODEL = "imagen-3.0-generate-002"
DEFAULT_VISION_MODEL = "gemini-3.5-flash-lite"

REQUEST_TIMEOUT_SECONDS = 60
MAX_IMAGE_ATTEMPTS_PER_PROVIDER = 2
MIN_IMAGE_DIMENSION = 256
QUOTE_OVERLAY_PROBABILITY = 0.5  # ~50% of image posts will display the quote on the image

# HTTP statuses worth retrying on the same provider (rate limit / server hiccup).
# Every other 4xx (quota exhausted, dead key, paid tier) means move on immediately.
TRANSIENT_HTTP_STATUSES = {408, 425, 500, 502, 503, 504}

_FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "C:/Windows/Fonts/segoeuib.ttf",
    "C:/Windows/Fonts/calibrib.ttf",
    "C:/Windows/Fonts/georgia.ttf",
]


def build_image_prompt(quote: str, genre: str, *, for_overlay: bool = False) -> str:
    """Create a text-free visual prompt matching the post's genre and mood."""
    composition_note = (
        "Leave a calm, slightly darker, uncluttered area near the center for readability. "
        if for_overlay
        else "Clean, striking editorial composition. "
    )
    if genre in ("news", "tech news", "AI fact or tip", "IDE shortcut tip", "software and app shortcut tip"):
        style_note = (
            "Sleek minimalist editorial tech aesthetic, modern studio lighting, cool dark tones, subtle geometric accents. "
        )
    else:
        style_note = (
            "Dry humor, slightly melancholic, cool muted color palette, subtle film grain, atmospheric lighting. "
        )
    return (
        f"Minimalist, cinematic illustration representing the topic of this {genre}: "
        f'"{quote}". '
        f"{composition_note}"
        f"{style_note}"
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


def _basic_image_check(image_bytes: bytes) -> tuple[bool, str]:
    """Verify the bytes form a valid, non-blank image with usable dimensions."""
    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img = img.convert("RGB")
            width, height = img.size
            if width < MIN_IMAGE_DIMENSION or height < MIN_IMAGE_DIMENSION:
                return False, f"image too small ({width}x{height})"
            stat = ImageStat.Stat(img)
            avg_stddev = sum(stat.stddev) / 3.0
            if avg_stddev < 6.0:
                return False, f"image appears blank or nearly solid color (stddev={avg_stddev:.1f})"
        return True, "ok"
    except Exception as exc:
        return False, f"invalid image bytes: {exc}"


def fact_check_image(image_bytes: bytes, quote: str, genre: str) -> tuple[bool, str]:
    """Fact-check the generated image to reject gibberish, corrupted, or off-topic output."""
    ok, reason = _basic_image_check(image_bytes)
    if not ok:
        return False, reason

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        # No vision model available; rely on basic integrity check.
        return True, "basic check passed (no GEMINI_API_KEY for vision check)"

    vision_model = os.environ.get("GEMINI_MODEL", "").strip() or DEFAULT_VISION_MODEL
    prompt = (
        f'You are a strict quality checker for a social media quote bot.\n'
        f'The image should visually match the mood/meaning of this {genre} quote:\n"{quote}"\n\n'
        "Inspect the image carefully and FAIL it if ANY of these are true:\n"
        "1. It is gibberish, abstract glitchy noise, corrupted, or heavily distorted.\n"
        "2. It contains unwanted garbled/misspelled text, random letters, or watermarks.\n"
        "3. It is completely unrelated to the quote or its mood.\n"
        "4. It has glaringly broken anatomy or nonsensical artifacts.\n\n"
        "Reply ONLY with valid JSON (no markdown fences):\n"
        '{"pass": true, "reason": "short explanation"} or {"pass": false, "reason": "short explanation"}'
    )

    try:
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=vision_model,
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type="image/png"),
                prompt,
            ],
            config=types.GenerateContentConfig(
                temperature=0.1,
                max_output_tokens=100,
            ),
        )
        raw = (response.text or "").strip()
        raw = raw.removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        data = json.loads(raw)
        passed = bool(data.get("pass", False))
        reason = str(data.get("reason", "")).strip() or ("passed" if passed else "rejected")
        return passed, reason
    except Exception as exc:
        print(f"Vision fact-check error (allowing after basic check): {exc}")
        return True, f"basic check passed (vision check unavailable: {exc})"


def _format_http_error_body(exc: urllib.error.HTTPError) -> str:
    """Safely format an HTTP error body without dumping binary image bytes to logs."""
    try:
        content_type = (exc.headers.get("Content-Type") if exc.headers else "") or ""
        raw = exc.read()
        if (
            "image/" in content_type.lower()
            or raw.startswith(b"\xff\xd8")
            or raw.startswith(b"\x89PNG")
        ):
            return f"<binary {content_type or 'image'} response, {len(raw)} bytes>"
        return raw.decode("utf-8", errors="ignore")[:300]
    except Exception:
        return "<unreadable error body>"


def _load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in _FONT_CANDIDATES:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def overlay_quote_on_image(image_bytes: bytes, quote: str, genre: str) -> bytes:
    """Render the exact quote cleanly onto the verified image (zero AI spelling errors)."""
    with Image.open(io.BytesIO(image_bytes)) as img:
        base = img.convert("RGBA")

    width, height = base.size
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # Subtle full-frame darkening for cohesive moody contrast.
    draw.rectangle([(0, 0), (width, height)], fill=(10, 12, 18, 85))

    font_size = max(24, int(min(width, height) * 0.055))
    font = _load_font(font_size)
    label_font = _load_font(max(14, int(font_size * 0.42)))

    # Wrap text to fit comfortably inside the card.
    max_chars_per_line = max(18, min(30, int(width / (font_size * 0.62))))
    lines = textwrap.wrap(quote, width=max_chars_per_line)
    wrapped = "\n".join(lines)

    bbox = draw.multiline_textbbox((0, 0), wrapped, font=font, spacing=10, align="center")
    text_w = bbox[2] - bbox[0]
    text_h = bbox[3] - bbox[1]

    pad_x = int(width * 0.07)
    pad_y = int(height * 0.06)
    card_w = min(width - int(width * 0.08), text_w + pad_x * 2)
    card_h = min(height - int(height * 0.12), text_h + pad_y * 2 + int(font_size * 1.1))
    card_x0 = (width - card_w) // 2
    card_y0 = (height - card_h) // 2
    card_x1 = card_x0 + card_w
    card_y1 = card_y0 + card_h

    # Translucent dark rounded card behind the quote for guaranteed readability.
    radius = max(14, int(min(width, height) * 0.03))
    draw.rounded_rectangle(
        [(card_x0, card_y0), (card_x1, card_y1)],
        radius=radius,
        fill=(12, 14, 20, 185),
        outline=(255, 255, 255, 45),
        width=2,
    )

    genre_label = genre.split("(", 1)[0].strip().upper()
    if genre_label == "CUSTOM PROMPT":
        genre_label = ""

    if genre_label:
        label_bbox = draw.textbbox((0, 0), genre_label, font=label_font)
        label_w = label_bbox[2] - label_bbox[0]
        label_h = label_bbox[3] - label_bbox[1]
        label_y = card_y0 + int(pad_y * 0.55)
        draw.text(
            ((width - label_w) // 2, label_y),
            genre_label,
            font=label_font,
            fill=(180, 195, 220, 200),
        )
        text_y = label_y + label_h + int(pad_y * 0.45)
    else:
        text_y = (height - text_h) // 2

    text_x = (width - text_w) // 2
    draw.multiline_text(
        (text_x, text_y),
        wrapped,
        font=font,
        fill=(245, 247, 252, 255),
        spacing=10,
        align="center",
    )

    combined = Image.alpha_composite(base, overlay).convert("RGB")
    out = io.BytesIO()
    combined.save(out, format="PNG", optimize=True)
    return out.getvalue()


def _generate_with_pollinations(prompt: str) -> bytes:
    """Free, no-API-key fallback image provider using Pollinations.

    The default model now returns HTTP 402 with a placeholder JPEG, so request
    the free `flux` model explicitly and treat any non-2xx response as a failure
    (never upload the placeholder to Bluesky).
    """
    encoded = urllib.parse.quote(prompt[:600], safe="")
    seed = random.randint(1, 999999)
    url = (
        f"https://image.pollinations.ai/prompt/{encoded}"
        f"?width=1024&height=1024&nologo=true&model=flux&seed={seed}"
    )
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "bluesky-quotes-bot/1.0", "Accept": "image/jpeg,image/png"},
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as resp:
        raw = resp.read()
    if not raw:
        raise RuntimeError("Pollinations returned empty image response")
    return raw


# Muted accent palette so repeated fallback cards do not all look identical.
_CARD_ACCENTS = [
    (110, 231, 183),  # mint
    (125, 186, 242),  # sky
    (244, 184, 120),  # sand
    (196, 166, 242),  # lilac
    (240, 140, 170),  # rose
]


def _card_accent(quote: str) -> tuple[int, int, int]:
    """Pick a stable accent colour for a quote so cards vary but stay on-brand."""
    return _CARD_ACCENTS[zlib.crc32(quote.encode("utf-8")) % len(_CARD_ACCENTS)]


def _gradient_background(size: int, top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    """Build a smooth vertical gradient background (small render, then upscale)."""
    strip = Image.new("RGB", (1, size))
    pixels = strip.load()
    for y in range(size):
        t = y / max(1, size - 1)
        pixels[0, y] = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
    return strip.resize((size, size))


def _render_minimal_card(quote: str, genre: str) -> bytes:
    """Create a sleek dark minimalist typography card when all AI image APIs are unavailable."""
    size = 1080
    accent = _card_accent(quote)
    img = _gradient_background(size, (14, 17, 26), (7, 8, 13))
    draw = ImageDraw.Draw(img)

    # Subtle layered vignette frame
    draw.rectangle([(56, 56), (size - 56, size - 56)], outline=(255, 255, 255), width=2)
    draw.rectangle([(66, 66), (size - 66, size - 66)], outline=accent, width=1)

    header_font = _load_font(26)
    quote_font = _load_font(56)
    footer_font = _load_font(24)

    header = "HOLLOW WISDOM"
    hb = draw.textbbox((0, 0), header, font=header_font)
    draw.text(((size - (hb[2] - hb[0])) // 2, 150), header, font=header_font, fill=(140, 150, 170))

    lines = textwrap.wrap(quote, width=26)
    wrapped = "\n".join(lines)
    qb = draw.multiline_textbbox((0, 0), wrapped, font=quote_font, spacing=18, align="center")
    qw = qb[2] - qb[0]
    qh = qb[3] - qb[1]
    draw.multiline_text(
        ((size - qw) // 2, (size - qh) // 2 - 10),
        wrapped,
        font=quote_font,
        fill=(243, 244, 246),
        spacing=18,
        align="center",
    )

    label = genre.split("(", 1)[0].strip().upper()
    if label and label != "CUSTOM PROMPT":
        lb = draw.textbbox((0, 0), label, font=footer_font)
        draw.text(((size - (lb[2] - lb[0])) // 2, size - 165), label, font=footer_font, fill=accent)

    out = io.BytesIO()
    img.save(out, format="PNG", optimize=True)
    return out.getvalue()


def generate_image(
    quote: str,
    genre: str,
    *,
    overlay_quote: bool | None = None,
) -> tuple[bytes | None, str | None, str, bool]:
    """Generate and fact-check an accompanying image for the quote.

    Returns (image_bytes_or_none, provider_name_or_none, alt_text, has_quote_overlay).
    Tries the AI providers in order and, when they are all unavailable or over
    quota, renders a clean minimalist quote card so posts never go out without
    a picture.
    """
    if overlay_quote is None:
        overlay_quote = random.random() < QUOTE_OVERLAY_PROBABILITY

    prompt = build_image_prompt(quote, genre, for_overlay=overlay_quote)
    alt_suffix = " with the quote text overlaid cleanly." if overlay_quote else ""
    alt_text = f"Minimalist moody illustration for the quote: {quote}{alt_suffix}"[:950]

    providers = []
    if os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip() and os.environ.get("CLOUDFLARE_API_KEY", "").strip():
        providers.append(("cloudflare", _generate_with_cloudflare))
    providers.append(("pollinations", _generate_with_pollinations))

    for name, fn in providers:
        for attempt in range(1, MAX_IMAGE_ATTEMPTS_PER_PROVIDER + 1):
            print(
                f"Generating image with {name} "
                f"(attempt {attempt}/{MAX_IMAGE_ATTEMPTS_PER_PROVIDER}, overlay={overlay_quote})..."
            )
            try:
                image_bytes = fn(prompt)
            except urllib.error.HTTPError as exc:
                body = _format_http_error_body(exc)
                print(f"Image provider '{name}' HTTP {exc.code}: {body}")
                if exc.code in TRANSIENT_HTTP_STATUSES:
                    continue
                break
            except Exception as exc:
                print(f"Image provider '{name}' failed: {exc}")
                break

            passed, reason = fact_check_image(image_bytes, quote, genre)
            if passed:
                print(f"Image fact-check PASSED ({name}): {reason}")
                if overlay_quote:
                    image_bytes = overlay_quote_on_image(image_bytes, quote, genre)
                    print("Overlaid exact quote text onto image.")
                return image_bytes, name, alt_text, overlay_quote

            print(f"Image fact-check FAILED ({name}, attempt {attempt}): {reason}")

    # Last resort: a locally rendered quote card, so the post always has a picture.
    print("All AI image providers unavailable or quota exhausted; rendering minimalist quote card.")
    card_bytes = _render_minimal_card(quote, genre)
    card_alt = f'Minimalist quote card reading: "{quote}"'[:950]
    return card_bytes, "card", card_alt, False
