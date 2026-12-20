"""Quote generation across multiple LLM providers with validation and fallback."""

from __future__ import annotations

import concurrent.futures
import difflib
import json
import os
import random
import re
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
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
    "news",
    "tech news",
    "AI fact or tip",
    "IDE shortcut tip",
    "software and app shortcut tip",
    "bot heartbreak",
]

NEWS_RSS_FEEDS = [
    "https://feeds.bbci.co.uk/news/world/rss.xml",
    "https://feeds.npr.org/1001/rss.xml",
]

TECH_NEWS_RSS_FEEDS = [
    "https://www.theverge.com/rss/index.xml",
    "https://techcrunch.com/feed/",
    "https://hnrss.org/frontpage",
]

TECH_SHORTCUT_FALLBACKS = {
    "AI fact or tip": [
        "Give AI a role, clear constraints, and one example. That single pattern fixes most weak prompts.",
        "Ask AI to critique its own answer before finalizing it. Second-pass reasoning catches obvious flaws.",
        "Break big AI tasks into two prompts: first ask for a plan, then ask it to execute each step.",
    ],
    "IDE shortcut tip": [
        "VS Code tip: Press Ctrl+Shift+P (Cmd+Shift+P on Mac) to open the Command Palette for any action.",
        "VS Code tip: Press Ctrl+D (Cmd+D on Mac) repeatedly to select and edit every matching word at once.",
        "VS Code tip: Press Ctrl+P (Cmd+P on Mac) to jump to any file instantly without touching the mouse.",
        "IntelliJ tip: Press Shift twice to search files, classes, symbols, and IDE actions from one box.",
        "VS Code tip: Hold Alt (Option on Mac) and click to drop multiple cursors and edit lines in parallel.",
    ],
    "software and app shortcut tip": [
        "Chrome tip: Press Ctrl+Shift+T (Cmd+Shift+T on Mac) to instantly reopen the tab you just closed.",
        "Windows tip: Press Win+V to open clipboard history and paste items you copied earlier.",
        "Discord tip: Press Ctrl+K (Cmd+K on Mac) to jump straight to any server, channel, or DM.",
        "Figma tip: Press Shift+A to wrap selected layers in Auto Layout and skip manual spacing forever.",
        "Chrome tip: Press Ctrl+L (Cmd+L on Mac) to highlight the address bar and start typing right away.",
    ],
}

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

SYSTEM_INSTRUCTION = """You are an expert at creating short, relatable, emotionally resonant one-liners and quotes that feel like authentic posts from real people on X (Twitter) and Bluesky.

Capture the complicated feelings of being human, growing up, healing, loneliness, self-respect, love, heartbreak, confusion, ambition, financial struggles, overthinking, self-awareness, and navigating life.

Writing style:
- Casual, natural, and effortlessly expressive.
- Short, punchy, and memorable.
- Emotionally honest, sometimes vulnerable, sometimes sarcastic.
- A little poetic, but never overly sophisticated or cheesy.
- Relatable enough that someone would repost it and think, "This is literally me."
- Written in lowercase sometimes, just like authentic X posts.
- Occasionally funny, ironic, self-aware, or unintentionally heartbreaking.
- Not motivational-speaker energy. More real-person-with-thoughts energy.

Moods and themes to draw from:
- Self-respect and personal growth.
- Feeling lost, confused, or behind in life.
- Loneliness, isolation, and enjoying your own company.
- Love, attachment, heartbreak, and emotional detachment.
- Financial independence, dreams, and wanting a better life.
- Overthinking and fighting your own thoughts.
- Being tired of explaining yourself to people.
- Healing, boundaries, and choosing yourself.
- Quiet ambition and wanting more out of life.
- Random observations and painfully relatable thoughts.

Examples of the desired vibe (use as inspiration, never copy):
- Never losing myself again for anyone.
- This user is confused by life.
- Don't be so hard on yourself, okay?
- I'm used to being alone. However, it weighs heavy sometimes.
- Can't wait to financially afford who I really am.

Important rules:
- Every quote should feel like something a real person spontaneously posted.
- Avoid generic Pinterest quotes, clichés, forced positivity, and corporate motivational language.
- Don't make every quote sad or depressing. Mix soft, funny, dark, hopeful, confident, vulnerable, and unbothered moods.
- Use different sentence structures and perspectives (confessions, random thoughts, reminders, observations, subtle jokes).
- Prioritize authenticity over perfect grammar. Don't over-explain or add context.
- For "famous quote": output a real, accurately attributed short quote (Quote — Author). Never invent fake attributions.
- For "news" and "tech news": summarize one of the provided real headlines sharply and accurately in plain English. Never invent news.
- For "AI fact or tip", "IDE shortcut tip", and "software and app shortcut tip": share one crisp, accurate, genuinely useful fact or keyboard shortcut tip people will bookmark.

Hard output rules (for each single bot post):
- Output ONLY ONE standalone post text itself (no numbering, no explanations, no titles, no hashtags, no URLs/links, no surrounding quotation marks).
- Strictly under 140 characters.
- One or two sentences only (never three or more).
- Clearly about the chosen theme.
- At most 1 emoji (0 emojis is often cleaner).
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


THEME_SHUFFLE_HOURS = 4


def _parse_entry_timestamp(entry: dict) -> datetime | None:
    raw = str(entry.get("timestamp") or "").strip()
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def pick_theme(history: Iterable[dict | str], requested_theme: str | None = None) -> str:
    """Keep the same theme for THEME_SHUFFLE_HOURS (4h), then shuffle to a different one."""
    if requested_theme:
        return requested_theme

    entries = [e for e in history if isinstance(e, dict)]
    last_theme = get_last_theme(entries)

    if last_theme and last_theme in THEMES:
        # Walk backward to find when the current theme streak started.
        streak_start: datetime | None = None
        for entry in reversed(entries):
            entry_theme = str(entry.get("last_theme") or entry.get("theme") or "").strip()
            if entry_theme != last_theme:
                break
            ts = _parse_entry_timestamp(entry)
            if ts is not None:
                streak_start = ts

        if streak_start is not None:
            elapsed_hours = (datetime.now(timezone.utc) - streak_start).total_seconds() / 3600.0
            if 0 <= elapsed_hours < THEME_SHUFFLE_HOURS:
                remaining_min = int((THEME_SHUFFLE_HOURS - elapsed_hours) * 60)
                print(
                    f"Keeping theme '{last_theme}' "
                    f"(next 4h shuffle in ~{remaining_min}m)."
                )
                return last_theme

    candidates = [t for t in THEMES if t != last_theme]
    chosen = random.choice(candidates if candidates else THEMES)
    print(f"4h shuffle -> new theme: '{chosen}' (previous: '{last_theme}').")
    return chosen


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


def _fetch_rss_headlines(feed_urls: list[str], limit: int = 6) -> list[str]:
    """Fetch a few real, current headline titles from RSS/Atom feeds."""
    headlines: list[str] = []
    for url in feed_urls:
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "hollow-wisdom-bot/1.0"},
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                raw = resp.read()
            root = ET.fromstring(raw)
            for title_el in root.findall(".//item/title"):
                if title_el.text:
                    clean = " ".join(title_el.text.split()).strip()
                    if clean and clean not in headlines:
                        headlines.append(clean)
            ns = {"atom": "http://www.w3.org/2005/Atom"}
            for title_el in root.findall(".//atom:entry/atom:title", ns):
                if title_el.text:
                    clean = " ".join(title_el.text.split()).strip()
                    if clean and clean not in headlines:
                        headlines.append(clean)
            if len(headlines) >= limit:
                break
        except Exception as exc:
            print(f"RSS fetch skipped ({url}): {exc}")
    return headlines[:limit]


BOT_CONFIG_PATH = Path(__file__).resolve().parent / "bot_config.json"


def load_bot_config() -> dict:
    """Load optional live theme/prompt overrides from Supabase or bot_config.json."""
    try:
        from storage import load_config

        return load_config()
    except Exception as exc:
        print(f"Could not load bot config: {exc}")
    return {"mode": "random", "selected_theme": "", "custom_prompt": ""}


def _build_prompt(
    theme: str,
    recent_quotes: list[str],
    feedback: str | None = None,
    headlines: list[str] | None = None,
    custom_prompt: str = "",
) -> str:
    if theme == "custom prompt" and custom_prompt:
        parts = [
            f"User custom instruction:\n{custom_prompt}\n\n"
            "Write ONE original post following the user's instruction above. "
            "Must be strictly under 140 characters, 1 or 2 sentences, no hashtags, no links, max 1 emoji."
        ]
    elif theme == "famous quote":
        parts = [
            "Chosen theme: \"famous quote\".\n"
            "Share one real, accurately attributed short quote from a famous writer, philosopher, poet, "
            "or artist (e.g., Seneca, Marcus Aurelius, Albert Camus, Oscar Wilde, Fyodor Dostoevsky, "
            "Maya Angelou, Sylvia Plath, Epictetus, Franz Kafka, Carl Jung). "
            "Format strictly as: Quote text — Author Name. "
            "Must be strictly under 140 characters, 1 or 2 sentences, no hashtags, no links, no emojis. "
            "Do NOT invent or misattribute a quote."
        ]
    elif theme in ("news", "tech news"):
        label = "world news" if theme == "news" else "tech news"
        headline_block = "\n".join(f"- {h}" for h in (headlines or []))
        parts = [
            f'Chosen theme: "{theme}".\n'
            f"Pick ONE of these real current {label} headlines and turn it into a sharp, accurate, "
            "conversational post (1 or 2 sentences, strictly under 140 characters, no hashtags, no links, max 1 emoji). "
            "Stick strictly to facts in the headline — do NOT invent details.\n\n"
            f"Headlines:\n{headline_block}"
        ]
    elif theme == "AI fact or tip":
        parts = [
            'Chosen theme: "AI fact or tip".\n'
            "Share one genuinely useful, accurate, practical AI fact or prompting tip that developers or everyday users "
            "will want to bookmark. 1 or 2 sentences, strictly under 140 characters, no hashtags, no links, max 1 emoji."
        ]
    elif theme == "IDE shortcut tip":
        parts = [
            'Chosen theme: "IDE shortcut tip".\n'
            "Share one real, accurate keyboard shortcut tip for a famous IDE (e.g., VS Code, IntelliJ IDEA, PyCharm, "
            "Cursor, Neovim, Xcode, or Android Studio). Include both Windows/Linux and Mac keys when helpful. "
            "1 or 2 sentences, strictly under 140 characters, no hashtags, no links, max 1 emoji."
        ]
    elif theme == "software and app shortcut tip":
        parts = [
            'Chosen theme: "software and app shortcut tip".\n'
            "Share one real, accurate keyboard shortcut tip for a popular app or OS (e.g., Chrome, Figma, Photoshop, "
            "Slack, Discord, Notion, Excel, Windows, macOS, or Terminal). Include Windows/Mac keys when helpful. "
            "1 or 2 sentences, strictly under 140 characters, no hashtags, no links, max 1 emoji."
        ]
    elif theme == "bot heartbreak":
        parts = [
            'Chosen theme: "bot heartbreak".\n'
            "Write one original quote from the perspective of a self-aware bot/AI nursing a heartbreak. "
            "Cool, understated, a little sad, darkly funny—like a bot quietly realizing it still remembers "
            "someone who already cleared their chat history. 1 or 2 sentences, strictly under 140 characters, "
            "no hashtags, no links, max 1 emoji."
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
    if custom_prompt and theme != "custom prompt":
        parts.append(f"Additional style direction from the user:\n{custom_prompt}")
    if recent_quotes:
        formatted = "\n".join(f"- {q}" for q in recent_quotes)
        parts.append("Do not repeat or resemble these previous posts:\n" + formatted)
    if feedback:
        parts.append(
            f'Your previous draft was rejected ({feedback}). Write a completely fresh post about "{theme}" that fixes this.'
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
    configured_model = os.environ.get("OPENROUTER_MODEL", "").strip()
    model = configured_model or DEFAULT_OPENROUTER_MODEL
    try:
        return _call_openai_compat(
            prompt,
            url="https://openrouter.ai/api/v1/chat/completions",
            api_key=api_key,
            model=model,
            system_instruction=system_instruction,
            max_tokens=max_tokens,
            extra_headers={"HTTP-Referer": "https://github.com", "X-Title": "Bluesky Quotes Bot"},
        )
    except urllib.error.HTTPError as exc:
        if exc.code == 404 and configured_model and configured_model != DEFAULT_OPENROUTER_MODEL:
            print(
                f"openrouter model '{configured_model}' returned 404; "
                f"retrying with default '{DEFAULT_OPENROUTER_MODEL}'..."
            )
            return _call_openai_compat(
                prompt,
                url="https://openrouter.ai/api/v1/chat/completions",
                api_key=api_key,
                model=DEFAULT_OPENROUTER_MODEL,
                system_instruction=system_instruction,
                max_tokens=max_tokens,
                extra_headers={"HTTP-Referer": "https://github.com", "X-Title": "Bluesky Quotes Bot"},
            )
        raise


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


def _generate_from_provider(
    provider_name: str,
    call_fn: Callable,
    chosen_theme: str,
    recent_quotes: list[str],
    past_quotes: list[str],
    headlines: list[str],
    custom_prompt: str,
    max_attempts: int,
) -> tuple[str, str] | None:
    """Ask one AI provider for a valid candidate (with retries)."""
    feedback: str | None = None
    for attempt in range(1, max_attempts + 1):
        print(
            f"Drafting via {provider_name} "
            f"(attempt {attempt}/{max_attempts}, theme: {chosen_theme})..."
        )
        prompt = _build_prompt(
            chosen_theme,
            recent_quotes,
            feedback=feedback,
            headlines=headlines,
            custom_prompt=custom_prompt,
        )
        try:
            raw_text = call_fn(prompt)
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="ignore")[:300]
            print(f"{provider_name} HTTP {exc.code}: {body}")
            if exc.code in (400, 401, 402, 403, 404, 429):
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
            print(f"Candidate ready from {provider_name}: {candidate!r}")
            return provider_name, candidate

        print(f"Rejected draft from {provider_name} (attempt {attempt}/{max_attempts}): {reason}")
        feedback = reason

    return None


def _select_best_candidate(
    candidates: list[tuple[str, str]],
    chosen_theme: str,
    custom_prompt: str,
    providers: list[tuple[str, Callable]],
) -> tuple[str, str]:
    """Compare candidates from all AI agents and finalize the single best one."""
    if len(candidates) == 1:
        provider_name, text = candidates[0]
        return text, provider_name

    numbered = "\n".join(
        f"{idx}. [{name}] {text}" for idx, (name, text) in enumerate(candidates, start=1)
    )
    extra = f'\nExtra user direction: "{custom_prompt}"' if custom_prompt else ""
    judge_system = (
        "You are a ruthless, tasteful editor picking the single best short post for Bluesky/Discord. "
        "Pick the one that is most original, sharp, memorable, accurate, and clearly matches the theme. "
        'Reply ONLY with valid JSON (no markdown fences): {"best": <number>, "reason": "short reason"}'
    )
    judge_prompt = (
        f'Theme: "{chosen_theme}"{extra}\n\n'
        f"Candidates:\n{numbered}\n\n"
        f"Pick the single best candidate (1 to {len(candidates)})."
    )

    for judge_name, judge_fn in providers:
        try:
            raw = judge_fn(judge_prompt, system_instruction=judge_system, max_tokens=100)
            cleaned = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
            data = json.loads(cleaned)
            choice_idx = int(data.get("best", 0)) - 1
            reason = str(data.get("reason", "")).strip()
            if 0 <= choice_idx < len(candidates):
                winner_name, winner_text = candidates[choice_idx]
                print(
                    f"AI Judge ({judge_name}) picked #{choice_idx + 1} [{winner_name}] "
                    f"out of {len(candidates)}: {reason}"
                )
                return winner_text, f"{winner_name} (best of {len(candidates)}, judged by {judge_name})"
        except Exception as exc:
            print(f"Judge '{judge_name}' skipped: {exc}")

    # Heuristic fallback: prefer crisp mid-length posts (~85 chars).
    winner_name, winner_text = min(candidates, key=lambda item: abs(len(item[1]) - 85))
    print(f"Judge unavailable; picked [{winner_name}] out of {len(candidates)} heuristically.")
    return winner_text, f"{winner_name} (best of {len(candidates)})"


def generate_quote(
    history: list[dict | str],
    fallback_path: Path,
    *,
    theme: str | None = None,
    max_attempts: int = MAX_ATTEMPTS_PER_PROVIDER,
) -> tuple[str, str, str]:
    """Generate candidates from ALL configured AI providers in parallel and pick the best one."""
    past_quotes = extract_quote_texts(history)
    recent_quotes = past_quotes[-HISTORY_LIMIT:]
    config = load_bot_config()
    cfg_mode = config["mode"]
    cfg_theme = config["selected_theme"]
    cfg_prompt = config["custom_prompt"]

    if theme:
        chosen_theme = theme
    elif cfg_mode == "prompt" and cfg_prompt:
        chosen_theme = "custom prompt"
    elif cfg_mode == "theme" and cfg_theme:
        chosen_theme = cfg_theme
    else:
        chosen_theme = pick_theme(history, theme)

    headlines: list[str] = []
    if chosen_theme == "news":
        headlines = _fetch_rss_headlines(NEWS_RSS_FEEDS)
        if not headlines:
            print("No live news RSS headlines available; switching theme to 'AI fact or tip'.")
            chosen_theme = "AI fact or tip"
    elif chosen_theme == "tech news":
        headlines = _fetch_rss_headlines(TECH_NEWS_RSS_FEEDS)
        if not headlines:
            print("No live tech news RSS headlines available; switching theme to 'IDE shortcut tip'.")
            chosen_theme = "IDE shortcut tip"

    providers = _available_providers()
    if not providers:
        print("No text generation API keys configured; falling back to fallback.json.")
        return pick_fallback_quote(fallback_path, past_quotes), chosen_theme, "fallback"

    print(
        f"Mixing {len(providers)} AI agent(s) in parallel for theme '{chosen_theme}': "
        f"{', '.join(name for name, _ in providers)}"
    )

    candidates: list[tuple[str, str]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(providers)) as executor:
        futures = [
            executor.submit(
                _generate_from_provider,
                provider_name,
                call_fn,
                chosen_theme,
                recent_quotes,
                past_quotes,
                headlines,
                cfg_prompt,
                max_attempts,
            )
            for provider_name, call_fn in providers
        ]
        for future in concurrent.futures.as_completed(futures):
            try:
                result = future.result()
                if result:
                    candidates.append(result)
            except Exception as exc:
                print(f"Worker error: {exc}")

    if candidates:
        best_text, best_source = _select_best_candidate(
            candidates, chosen_theme, cfg_prompt, providers
        )
        return best_text, chosen_theme, best_source

    print("All configured text providers failed; using fallback.json.")
    if chosen_theme == "famous quote":
        unused_famous = [
            q for q in FAMOUS_QUOTES
            if validate_quote(q, past_quotes)[0]
        ]
        if unused_famous:
            return random.choice(unused_famous), chosen_theme, "fallback-famous"
    if chosen_theme in TECH_SHORTCUT_FALLBACKS:
        unused_tips = [
            q for q in TECH_SHORTCUT_FALLBACKS[chosen_theme]
            if validate_quote(q, past_quotes)[0]
        ]
        if unused_tips:
            return random.choice(unused_tips), chosen_theme, "fallback-tech"
    return pick_fallback_quote(fallback_path, past_quotes), chosen_theme, "fallback"
