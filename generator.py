"""Quote generation across multiple LLM providers with validation and fallback."""

from __future__ import annotations

import difflib
import json
import os
import random
import re
import urllib.error
import urllib.request
from pathlib import Path
from typing import Callable, Iterable

from google import genai
from google.genai import types

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile"
DEFAULT_OPENROUTER_MODEL = "meta-llama/llama-3.3-70b-instruct:free"
DEFAULT_DEEPSEEK_MODEL = "deepseek-chat"
DEFAULT_CLOUDFLARE_TEXT_MODEL = "@cf/meta/llama-3.1-8b-instruct"
DEFAULT_OLLAMA_MODEL = "llama3.2"

MAX_QUOTE_LENGTH = 140
HISTORY_LIMIT = 30
MAX_ATTEMPTS_PER_PROVIDER = 3
REQUEST_TIMEOUT_SECONDS = 30

THEMES = [
    "life",
    "sadness",
    "sad",
    "reality",
    "unspoken reality",
    "personal",
    "touching",
    "people",
    "loneliness",
    "time",
    "overthinking",
    "love and heartbreak",
    "growing up",
    "hope (the tired kind)",
    "money and survival",
    "fake friends and real ones",
    "famous quote",
]

FAMOUS_QUOTES = [
    "We suffer more often in imagination than in reality. — Seneca",
    "To be yourself in a world that is constantly trying to make you something else is the greatest accomplishment. — Ralph Waldo Emerson",
    "In the midst of winter, I found there was, within me, an invincible summer. — Albert Camus",
    "To live is the rarest thing in the world. Most people exist, that is all. — Oscar Wilde",
    "Man is not worried by real problems so much as by his imagined anxieties about real problems. — Epictetus",
    "It is not length of life, but depth of life. — Ralph Waldo Emerson",
    "The soul becomes dyed with the color of its thoughts. — Marcus Aurelius",
    "Loneliness does not come from having no people about one, but from being unable to communicate the things that seem important. — Carl Jung",
    "Nothing is permanent in this wicked world, not even our troubles. — Charlie Chaplin",
    "You have power over your mind—not outside events. Realize this, and you will find strength. — Marcus Aurelius",
]

SYSTEM_INSTRUCTION = """You write short, punchy, memorable quotes for Bluesky (Instagram/X aesthetic).

Persona:
- Cool, understated, a little sad, darkly funny, emotionally honest, or quietly touching—like the kind of post people save, repost, and reply to late at night.
- Never preachy, never cringe, never generic motivational-poster fluff.
- For normal themes: write 100% original quotes only.
- For the "famous quote" theme ONLY: output a real, accurately attributed short quote from a famous author, philosopher, poet, or artist (format: Quote — Author). Never invent fake attributions.

Hard rules:
- Output ONLY the quote text itself (no surrounding quotes, no labels, no preamble, no explanation).
- Strictly under 140 characters (aim for 40 to 125 characters).
- One or two sentences only (never three or more).
- Clearly about the chosen theme.
- No hashtags.
- No URLs or links.
- At most 1 emoji (0 emojis is often stronger).
"""

_URL_PATTERN = re.compile(
    r"(?:https?://\S+|www\.\S+|\b[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.(?:com|org|net|io|co|ai|app|dev|me|gg|tv|uk|ly|xyz|bsky|social)\b(?:/\S*)?)",
    re.IGNORECASE,
)
_HASHTAG_PATTERN = re.compile(r"#\w+")
_WORD_PATTERN = re.compile(r"[a-z0-9']+")
# Covers common emoji blocks (emoticons, symbols/pictographs, transport, supplemental, flags, dingbats).
_EMOJI_PATTERN = re.compile(
    "["
    "\U0001F600-\U0001F64F"
    "\U0001F300-\U0001F5FF"
    "\U0001F680-\U0001F6FF"
    "\U0001F700-\U0001F77F"
    "\U0001F780-\U0001F7FF"
    "\U0001F800-\U0001F8FF"
    "\U0001F900-\U0001F9FF"
    "\U0001FA00-\U0001FA6F"
    "\U0001FA70-\U0001FAFF"
    "\U00002600-\U000026FF"
    "\U00002700-\U000027BF"
    "\U0001F1E6-\U0001F1FF"
    "]+"
)


def extract_quote_texts(history: Iterable[dict | str]) -> list[str]:
    """Extract quote strings from posted.json entries (dicts or bare strings)."""
    quotes: list[str] = []
    for entry in history:
        if isinstance(entry, str):
            text = entry.strip()
        elif isinstance(entry, dict):
            text = str(entry.get("quote", "")).strip()
        else:
            continue
        if text:
            quotes.append(text)
    return quotes


def normalize_text(text: str) -> str:
    """Normalize text for similarity checks."""
    return " ".join(_WORD_PATTERN.findall(text.lower()))


def count_emojis(text: str) -> int:
    """Estimate emoji count by matching contiguous emoji sequences."""
    return len(_EMOJI_PATTERN.findall(text))


def is_too_similar(candidate: str, past_quotes: Iterable[str]) -> tuple[bool, str]:
    """Return (True, reason) if candidate duplicates or closely resembles a past quote."""
    norm_candidate = normalize_text(candidate)
    if not norm_candidate:
        return True, "quote contains no readable words"

    candidate_words = set(norm_candidate.split())

    for past in past_quotes:
        norm_past = normalize_text(past)
        if not norm_past:
            continue
        if norm_candidate == norm_past:
            return True, f"exact duplicate of past quote: {past!r}"

        seq_ratio = difflib.SequenceMatcher(None, norm_candidate, norm_past).ratio()
        if seq_ratio >= 0.72:
            return True, f"too similar ({seq_ratio:.2f}) to past quote: {past!r}"

        past_words = set(norm_past.split())
        if len(candidate_words) >= 4 and len(past_words) >= 4:
            union = candidate_words | past_words
            jaccard = len(candidate_words & past_words) / len(union)
            if jaccard >= 0.65:
                return True, f"too much word overlap ({jaccard:.2f}) with past quote: {past!r}"

    return False, ""


def get_last_theme(history: Iterable[dict | str]) -> str | None:
    """Return the most recent theme stored in posted.json (checks last_theme and theme)."""
    for entry in reversed(list(history)):
        if isinstance(entry, dict):
            value = str(entry.get("last_theme") or entry.get("theme") or "").strip()
            if value:
                return value
    return None


def pick_theme(history: Iterable[dict | str], requested_theme: str | None = None) -> str:
    """Choose a random theme while avoiding repeating the last used theme."""
    if requested_theme:
        return requested_theme
    last_theme = get_last_theme(history)
    candidates = [t for t in THEMES if t != last_theme]
    return random.choice(candidates if candidates else THEMES)


def count_sentences(text: str) -> int:
    """Count sentences by splitting on terminal punctuation (. ! ?) outside quotes."""
    cleaned = text.strip()
    if not cleaned:
        return 0
    # Ignore trailing author attribution like "— Marcus Aurelius" when counting sentences.
    cleaned = re.sub(r"\s+[\u2014\u2013-]\s+[A-Za-z][^.!?\n]{1,40}$", "", cleaned)
    # Strip quoted snippets so "'how are you?'" doesn't artificially inflate sentence count.
    unquoted = re.sub(r"(['\"\u201c])[^'\"\u201d]*\1", " ", cleaned)
    # Collapse ellipses so "..." counts as a single pause rather than 3 sentences.
    normalized = re.sub(r"\.{2,}", ".", unquoted)
    parts = [p.strip() for p in re.split(r"[.!?]+", normalized) if re.search(r"[a-zA-Z0-9]", p)]
    return max(1, len(parts))


def validate_quote(text: str, past_quotes: Iterable[str]) -> tuple[bool, str]:
    """Validate a candidate quote against all content and uniqueness rules."""
    cleaned = text.strip()
    if not cleaned:
        return False, "quote is empty"
    if len(cleaned) >= MAX_QUOTE_LENGTH:
        return False, f"quote is {len(cleaned)} characters (must be under {MAX_QUOTE_LENGTH})"
    sentence_count = count_sentences(cleaned)
    if sentence_count > 2:
        return False, f"quote has {sentence_count} sentences (must be 1 or 2 sentences)"
    if _URL_PATTERN.search(cleaned):
        return False, "quote contains a URL or link"
    if _HASHTAG_PATTERN.search(cleaned):
        return False, "quote contains a hashtag"
    emoji_count = count_emojis(cleaned)
    if emoji_count > 1:
        return False, f"quote has {emoji_count} emojis (max 1 allowed)"

    similar, reason = is_too_similar(cleaned, past_quotes)
    if similar:
        return False, reason

    return True, ""


def _clean_model_output(raw: str) -> str:
    """Trim whitespace and strip outer wrapping quotes if the model added them."""
    text = raw.strip()
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if lines:
        text = " ".join(lines)
    if len(text) >= 2 and (
        (text[0] == '"' and text[-1] == '"')
        or (text[0] == "'" and text[-1] == "'")
        or (text[0] == "\u201c" and text[-1] == "\u201d")
    ):
        text = text[1:-1].strip()
    return text


def _build_prompt(theme: str, recent_quotes: list[str], feedback: str | None = None) -> str:
    if theme == "famous quote":
        parts = [
            "Chosen theme: \"famous quote\".\n"
            "Share one real, accurately attributed short quote from a famous writer, philosopher, poet, "
            "or artist (e.g., Seneca, Marcus Aurelius, Albert Camus, Oscar Wilde, Fyodor Dostoevsky, "
            "Maya Angelou, Sylvia Plath, Epictetus, Franz Kafka, Carl Jung). "
            "Format strictly as: Quote text — Author Name. "
            "Must be strictly under 140 characters, 1 or 2 sentences, no hashtags, no links, no emojis. "
            "Do NOT invent or misattribute a quote."
        ]
    elif theme in ("sad", "personal", "touching", "unspoken reality"):
        parts = [
            f'Chosen theme: "{theme}".\n'
            f'Write one original Instagram/X-style quote that is deeply relatable and clearly about "{theme}". '
            "Keep it raw, honest, slightly sad, touching, or quietly darkly funny—the kind of post people "
            "immediately save or repost. 1 or 2 sentences, strictly under 140 characters, "
            "no hashtags, no links, max 1 emoji."
        ]
    else:
        parts = [
            f'Chosen theme: "{theme}".\n'
            f'Write one original quote that is clearly about "{theme}". '
            "Keep it cool, a little sad, darkly funny, 1 or 2 sentences, strictly under 140 characters, "
            "no hashtags, no links, max 1 emoji."
        ]
    if recent_quotes:
        formatted = "\n".join(f"- {q}" for q in recent_quotes)
        parts.append("Do not repeat or resemble these previous quotes:\n" + formatted)
    if feedback:
        parts.append(
            f'Your previous draft was rejected ({feedback}). Write a completely fresh quote about "{theme}" that fixes this.'
        )
    return "\n\n".join(parts)


def _post_json(url: str, payload: dict, headers: dict[str, str]) -> dict:
    data = json.dumps(payload).encode("utf-8")
    merged_headers = {
        "Content-Type": "application/json",
        "User-Agent": "bluesky-quotes-bot/1.0",
        **headers,
    }
    req = urllib.request.Request(url, data=data, headers=merged_headers, method="POST")
    with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _call_gemini(prompt: str, system_instruction: str = SYSTEM_INSTRUCTION, max_tokens: int = 120) -> str:
    api_key = os.environ["GEMINI_API_KEY"].strip()
    model = os.environ.get("GEMINI_MODEL", "").strip() or DEFAULT_GEMINI_MODEL
    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=1.0,
            max_output_tokens=max_tokens,
        ),
    )
    return response.text or ""


def _call_openai_compat(
    prompt: str,
    *,
    url: str,
    api_key: str,
    model: str,
    system_instruction: str = SYSTEM_INSTRUCTION,
    max_tokens: int = 120,
    extra_headers: dict[str, str] | None = None,
) -> str:
    headers = {"Authorization": f"Bearer {api_key}"}
    if extra_headers:
        headers.update(extra_headers)
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_instruction},
            {"role": "user", "content": prompt},
        ],
        "temperature": 1.0,
        "max_tokens": max_tokens,
    }
    data = _post_json(url, payload, headers)
    choices = data.get("choices") or []
    if not choices:
        raise RuntimeError(f"Empty choices in response: {data}")
    return str(choices[0]["message"]["content"])


def _call_groq(prompt: str, system_instruction: str = SYSTEM_INSTRUCTION, max_tokens: int = 120) -> str:
    api_key = os.environ["GROQ_API_KEY"].strip()
    model = os.environ.get("GROQ_MODEL", "").strip() or DEFAULT_GROQ_MODEL
    return _call_openai_compat(
        prompt,
        url="https://api.groq.com/openai/v1/chat/completions",
        api_key=api_key,
        model=model,
        system_instruction=system_instruction,
        max_tokens=max_tokens,
    )


def _call_openrouter(prompt: str, system_instruction: str = SYSTEM_INSTRUCTION, max_tokens: int = 120) -> str:
    api_key = os.environ["OPENROUTER_API_KEY"].strip()
    model = os.environ.get("OPENROUTER_MODEL", "").strip() or DEFAULT_OPENROUTER_MODEL
    return _call_openai_compat(
        prompt,
        url="https://openrouter.ai/api/v1/chat/completions",
        api_key=api_key,
        model=model,
        system_instruction=system_instruction,
        max_tokens=max_tokens,
        extra_headers={"HTTP-Referer": "https://github.com", "X-Title": "Bluesky Quotes Bot"},
    )


def _call_deepseek(prompt: str, system_instruction: str = SYSTEM_INSTRUCTION, max_tokens: int = 120) -> str:
    api_key = os.environ["DEEPSEEK_API_KEY"].strip()
    model = os.environ.get("DEEPSEEK_MODEL", "").strip() or DEFAULT_DEEPSEEK_MODEL
    return _call_openai_compat(
        prompt,
        url="https://api.deepseek.com/chat/completions",
        api_key=api_key,
        model=model,
        system_instruction=system_instruction,
        max_tokens=max_tokens,
    )


def _call_cloudflare_text(prompt: str, system_instruction: str = SYSTEM_INSTRUCTION, max_tokens: int = 120) -> str:
    account_id = os.environ["CLOUDFLARE_ACCOUNT_ID"].strip()
    api_key = os.environ["CLOUDFLARE_API_KEY"].strip()
    url = (
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}"
        f"/ai/run/{DEFAULT_CLOUDFLARE_TEXT_MODEL}"
    )
    payload = {
        "messages": [
            {"role": "system", "content": system_instruction},
            {"role": "user", "content": prompt},
        ],
        "max_tokens": max_tokens,
    }
    data = _post_json(url, payload, {"Authorization": f"Bearer {api_key}"})
    if not data.get("success", True):
        raise RuntimeError(f"Cloudflare API error: {data.get('errors')}")
    return str((data.get("result") or {}).get("response", ""))


def _call_ollama(prompt: str, system_instruction: str = SYSTEM_INSTRUCTION, max_tokens: int = 120) -> str:
    host = os.environ["OLLAMA_HOST"].strip().rstrip("/")
    model = os.environ.get("OLLAMA_MODEL", "").strip() or DEFAULT_OLLAMA_MODEL
    payload = {
        "model": model,
        "system": system_instruction,
        "prompt": prompt,
        "stream": False,
    }
    data = _post_json(f"{host}/api/generate", payload, {})
    return str(data.get("response", ""))


def _available_providers() -> list[tuple[str, Callable[[str], str]]]:
    """Return configured text providers in priority order."""
    providers: list[tuple[str, Callable[[str], str]]] = []
    if os.environ.get("GEMINI_API_KEY", "").strip():
        providers.append(("gemini", _call_gemini))
    if os.environ.get("GROQ_API_KEY", "").strip():
        providers.append(("groq", _call_groq))
    if os.environ.get("OPENROUTER_API_KEY", "").strip():
        providers.append(("openrouter", _call_openrouter))
    if os.environ.get("DEEPSEEK_API_KEY", "").strip():
        providers.append(("deepseek", _call_deepseek))
    if os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip() and os.environ.get("CLOUDFLARE_API_KEY", "").strip():
        providers.append(("cloudflare", _call_cloudflare_text))
    if os.environ.get("OLLAMA_HOST", "").strip():
        providers.append(("ollama", _call_ollama))
    return providers


def pick_fallback_quote(fallback_path: Path, past_quotes: list[str]) -> str:
    """Pick a random unused quote from fallback.json."""
    if not fallback_path.exists():
        raise FileNotFoundError(f"Fallback file not found: {fallback_path}")

    data = json.loads(fallback_path.read_text(encoding="utf-8"))
    if not isinstance(data, list) or not data:
        raise ValueError(f"Fallback file {fallback_path} must be a non-empty JSON list.")

    past_normalized = {normalize_text(q) for q in past_quotes}
    unused = [
        str(item).strip()
        for item in data
        if str(item).strip() and normalize_text(str(item)) not in past_normalized
    ]

    if not unused:
        raise RuntimeError(
            "All fallback quotes have already been posted! Add more quotes to fallback.json."
        )

    valid_unused = [q for q in unused if validate_quote(q, past_quotes)[0]]
    pool = valid_unused if valid_unused else unused
    return random.choice(pool)


def generate_quote(
    history: list[dict | str],
    fallback_path: Path,
    *,
    theme: str | None = None,
    max_attempts: int = MAX_ATTEMPTS_PER_PROVIDER,
) -> tuple[str, str, str]:
    """Generate a validated quote using any configured API provider.

    Returns (quote_text, theme_used, source) where source is the provider name
    (e.g. "gemini", "groq", "openrouter", "deepseek", "cloudflare", "ollama")
    or "fallback".
    """
    past_quotes = extract_quote_texts(history)
    recent_quotes = past_quotes[-HISTORY_LIMIT:]
    chosen_theme = pick_theme(history, theme)

    providers = _available_providers()
    if not providers:
        print("No text generation API keys configured; falling back to fallback.json.")
        return pick_fallback_quote(fallback_path, past_quotes), chosen_theme, "fallback"

    for provider_name, call_fn in providers:
        feedback: str | None = None
        for attempt in range(1, max_attempts + 1):
            print(
                f"Generating quote via {provider_name} "
                f"(attempt {attempt}/{max_attempts}, genre: {chosen_theme})..."
            )
            prompt = _build_prompt(chosen_theme, recent_quotes, feedback=feedback)
            try:
                raw_text = call_fn(prompt)
            except urllib.error.HTTPError as exc:
                body = exc.read().decode("utf-8", errors="ignore")[:300]
                print(f"{provider_name} HTTP {exc.code}: {body}")
                # Don't burn retries on auth / missing-model / bad-request errors.
                if exc.code in (400, 401, 403, 404):
                    break
                feedback = f"HTTP {exc.code} error on previous attempt"
                continue
            except Exception as exc:
                print(f"{provider_name} error on attempt {attempt}/{max_attempts}: {exc}")
                err_str = str(exc)
                if "404" in err_str or "401" in err_str or "403" in err_str or "NOT_FOUND" in err_str:
                    break
                feedback = "API error on previous attempt"
                continue

            candidate = _clean_model_output(raw_text)
            is_valid, reason = validate_quote(candidate, past_quotes)
            if is_valid:
                return candidate, chosen_theme, provider_name

            print(f"Rejected draft from {provider_name} (attempt {attempt}/{max_attempts}): {reason}")
            print(f"  Draft was: {candidate!r}")
            feedback = reason

        print(f"Provider '{provider_name}' did not return a valid quote; trying next provider...")

    print("All configured text providers failed; using fallback.json.")
    if chosen_theme == "famous quote":
        unused_famous = [
            q for q in FAMOUS_QUOTES
            if validate_quote(q, past_quotes)[0]
        ]
        if unused_famous:
            return random.choice(unused_famous), chosen_theme, "fallback-famous"
    return pick_fallback_quote(fallback_path, past_quotes), chosen_theme, "fallback"
