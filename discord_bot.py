"""Public Discord bot that shares the same quote, music, and image pipeline.

Features:
- Can be invited to any Discord server using a standard OAuth2 invite link.
- Slash commands:
    /quote       -> Instantly generate and post a quote + music + verified image.
    /setchannel  -> Subscribe this channel to automatic quotes every 10 minutes.
    /stop        -> Unsubscribe this server from automatic quotes.
    /status      -> Check auto-post status for this server.
- Background loop sends one fresh quote every 10 minutes to all subscribed servers.

Note: Unlike GitHub Actions webhooks, a public Discord bot needs to stay connected
to Discord 24/7 (run it on Railway, Fly.io, Render, a VPS, or your PC).
"""

from __future__ import annotations

import asyncio
import io
import json
import os
import threading
import urllib.error
import urllib.request
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import discord
from discord import app_commands
from discord.ext import tasks
from dotenv import load_dotenv

from generator import generate_quote
from image_generator import generate_image
from main import FALLBACK_PATH, POSTED_PATH, load_posted
from storage import append_post, is_supabase_enabled, load_config

BASE_DIR = Path(__file__).resolve().parent
CHANNELS_PATH = BASE_DIR / "discord_channels.json"

load_dotenv(BASE_DIR / ".env")


def load_channels() -> dict[str, int]:
    """Load {guild_id_str: channel_id_int} subscriptions."""
    if not CHANNELS_PATH.exists():
        return {}
    raw = CHANNELS_PATH.read_text(encoding="utf-8").strip()
    if not raw:
        return {}
    data = json.loads(raw)
    return {str(k): int(v) for k, v in data.items()} if isinstance(data, dict) else {}


def save_channels(channels: dict[str, int]) -> None:
    """Persist subscribed channels."""
    CHANNELS_PATH.write_text(json.dumps(channels, indent=2) + "\n", encoding="utf-8")


def _build_quote_payload() -> tuple[str, bytes | None, dict]:
    """Run the synchronous quote + verified image pipeline (no music for Discord)."""
    history = load_posted(POSTED_PATH)
    quote, theme, source = generate_quote(history, FALLBACK_PATH)
    cfg = load_config()
    if cfg.get("include_image", True):
        try:
            image_bytes, image_source, _image_alt, has_overlay = generate_image(quote, theme)
        except Exception as exc:
            print(f"Image generation failed ({exc}); posting text-only.")
            image_bytes, image_source, has_overlay = None, None, False
    else:
        print("Image generation disabled in Prompt Studio (text-only mode).")
        image_bytes, image_source, has_overlay = None, None, False

    record = {
        "quote": quote,
        "theme": theme,
        "last_theme": theme,
        "source": source,
        "image_source": image_source,
        "image_overlay": has_overlay,
        "posted_to": ["discord-bot"],
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    return quote, image_bytes, record


async def generate_payload_async() -> tuple[str, bytes | None, dict]:
    """Run generation in a worker thread so the Discord event loop stays responsive."""
    return await asyncio.to_thread(_build_quote_payload)


def make_file(image_bytes: bytes | None) -> discord.File | None:
    if not image_bytes:
        return None
    return discord.File(io.BytesIO(image_bytes), filename="quote.png")


def build_embed(post_text: str, genre: str, has_image: bool) -> discord.Embed:
    """Style the post cleanly as a dark Discord embed."""
    clean_genre = genre.split("(", 1)[0].strip().title()
    embed = discord.Embed(description=post_text, color=discord.Color.from_rgb(38, 42, 54))
    embed.set_footer(text=clean_genre)
    if has_image:
        embed.set_image(url="attachment://quote.png")
    return embed


class QuotesBot(discord.Client):
    def __init__(self) -> None:
        intents = discord.Intents.default()
        super().__init__(intents=intents)
        self.tree = app_commands.CommandTree(self)

    async def setup_hook(self) -> None:
        synced = await self.tree.sync()
        print(f"Synced {len(synced)} slash command(s): {', '.join(c.name for c in synced)}")
        token_name = _get_github_token_name()
        print(
            f"Scheduler diagnostics -> supabase={'ON' if is_supabase_enabled() else 'OFF'}, "
            f"github_token={token_name or 'MISSING'}, "
            f"bluesky_direct={'ON' if (os.environ.get('BSKY_HANDLE') and os.environ.get('BSKY_APP_PASSWORD')) else 'OFF'}"
        )
        if not auto_post_loop.is_running():
            auto_post_loop.start()
        if not bluesky_trigger_loop.is_running():
            bluesky_trigger_loop.start()

    async def on_ready(self) -> None:
        print(f"Logged in as {self.user} (in {len(self.guilds)} server(s))")


bot = QuotesBot()


@bot.tree.command(name="quote", description="Generate and post a fresh quote with an image")
async def quote_command(interaction: discord.Interaction) -> None:
    await interaction.response.defer(thinking=True)
    try:
        post_text, image_bytes, record = await generate_payload_async()
        embed = build_embed(post_text, record["theme"], image_bytes is not None)
        file = make_file(image_bytes)
        if file:
            await interaction.followup.send(embed=embed, file=file)
        else:
            await interaction.followup.send(embed=embed)

        history = load_posted(POSTED_PATH)
        append_post(record, history)
    except Exception as exc:
        await interaction.followup.send(f"Failed to generate quote: {exc}", ephemeral=True)


@bot.tree.command(
    name="setchannel",
    description="Set this channel to receive automatic quotes every 10 minutes",
)
@app_commands.checks.has_permissions(manage_guild=True)
async def setchannel_command(interaction: discord.Interaction) -> None:
    if interaction.guild_id is None or interaction.channel_id is None:
        await interaction.response.send_message(
            "Use this command inside a server text channel.", ephemeral=True
        )
        return

    channels = load_channels()
    channels[str(interaction.guild_id)] = interaction.channel_id
    save_channels(channels)
    await interaction.response.send_message(
        f"Subscribed <#{interaction.channel_id}> to automatic quotes every 10 minutes!"
    )


@bot.tree.command(
    name="stop",
    description="Stop automatic quote posting in this server",
)
@app_commands.checks.has_permissions(manage_guild=True)
async def stop_command(interaction: discord.Interaction) -> None:
    if interaction.guild_id is None:
        await interaction.response.send_message("Use this command inside a server.", ephemeral=True)
        return

    channels = load_channels()
    removed = channels.pop(str(interaction.guild_id), None)
    save_channels(channels)
    if removed:
        await interaction.response.send_message("Stopped automatic quotes for this server.")
    else:
        await interaction.response.send_message(
            "This server wasn't subscribed to automatic quotes.", ephemeral=True
        )


@bot.tree.command(name="status", description="Show auto-post status for this server")
async def status_command(interaction: discord.Interaction) -> None:
    channels = load_channels()
    channel_id = channels.get(str(interaction.guild_id)) if interaction.guild_id else None
    total = len(load_posted(POSTED_PATH))
    if channel_id:
        await interaction.response.send_message(
            f"Auto-posting every **10 minutes** to <#{channel_id}>. "
            f"Total quotes posted: **{total}**.",
            ephemeral=True,
        )
    else:
        await interaction.response.send_message(
            f"Auto-posting is not set up here yet. An admin can run `/setchannel`. "
            f"Total quotes posted: **{total}**.",
            ephemeral=True,
        )


@setchannel_command.error
@stop_command.error
async def admin_command_error(
    interaction: discord.Interaction, error: app_commands.AppCommandError
) -> None:
    if isinstance(error, app_commands.MissingPermissions):
        await interaction.response.send_message(
            "You need the **Manage Server** permission to use this command.", ephemeral=True
        )
    else:
        await interaction.response.send_message(f"Error: {error}", ephemeral=True)


@tasks.loop(minutes=10)
async def auto_post_loop() -> None:
    channels = load_channels()
    if not channels:
        return

    print(f"Auto-post tick: broadcasting to {len(channels)} server(s)...")
    try:
        post_text, image_bytes, record = await generate_payload_async()
    except Exception as exc:
        print(f"Failed to generate scheduled quote: {exc}")
        return

    delivered: list[str] = []
    for guild_id, channel_id in list(channels.items()):
        channel = bot.get_channel(channel_id)
        if channel is None:
            try:
                channel = await bot.fetch_channel(channel_id)
            except Exception as exc:
                print(f"Skipping guild {guild_id} channel {channel_id}: {exc}")
                continue

        if not isinstance(channel, (discord.TextChannel, discord.Thread)):
            continue

        try:
            embed = build_embed(post_text, record["theme"], image_bytes is not None)
            file = make_file(image_bytes)
            if file:
                await channel.send(embed=embed, file=file)
            else:
                await channel.send(embed=embed)
            delivered.append(guild_id)
        except Exception as exc:
            print(f"Failed to send to guild {guild_id} channel {channel_id}: {exc}")

    if delivered:
        record["posted_to"] = [f"discord-bot:{len(delivered)}-servers"]
        history = load_posted(POSTED_PATH)
        append_post(record, history)
        print(f"Auto-posted to {len(delivered)} server(s).")


@auto_post_loop.before_loop
async def before_auto_post() -> None:
    await bot.wait_until_ready()


BLUESKY_INTERVAL_SECONDS = 10 * 60
# Start GitHub Actions 60s early (runs average 40-60s) so the quote + image
# are pre-generated and waiting to post right at the exact 10-minute mark.
# Must stay >= main.should_skip_run's 60s dedupe margin: dispatching at
# 10min-60s means the run reaches main.py at >= 540s elapsed and passes the
# dedupe gate (a 90s lead would race it and get skipped).
BLUESKY_PRE_TRIGGER_LEAD_SECONDS = 60

# Consecutive failed "last post" checks before we dispatch blindly instead of
# skipping forever. main.py's dedupe gate makes a blind dispatch safe.
BLUESKY_MAX_CHECK_FAILURES = 3
_check_failure_streak = 0


def _seconds_since_last_post(repo: str) -> float | None:
    """Return seconds elapsed since the latest Bluesky post (Supabase first, then posted.json)."""
    try:
        from storage import get_latest_post_timestamp

        sb_ts = get_latest_post_timestamp(platform="bluesky") or get_latest_post_timestamp()
        if sb_ts:
            dt = datetime.fromisoformat(sb_ts.replace("Z", "+00:00"))
            return max(0.0, (datetime.now(timezone.utc) - dt).total_seconds())
    except Exception as exc:
        print(f"Supabase timestamp check skipped: {exc}")

    url = f"https://raw.githubusercontent.com/{repo}/main/posted.json?t={int(datetime.now(timezone.utc).timestamp())}"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "hollow-wisdom-discord-bot/1.0", "Cache-Control": "no-cache"},
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if not isinstance(data, list) or not data:
        return None
    latest = data[-1]
    if not isinstance(latest, dict) or not latest.get("timestamp"):
        return None
    dt = datetime.fromisoformat(str(latest["timestamp"]).replace("Z", "+00:00"))
    return max(0.0, (datetime.now(timezone.utc) - dt).total_seconds())


def _seconds_since_last_workflow_run(repo: str, gh_token: str) -> float | None:
    """Return seconds elapsed since the most recent post.yml run started (or 0 if active)."""
    url = f"https://api.github.com/repos/{repo}/actions/workflows/post.yml/runs?per_page=1"
    base_headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "hollow-wisdom-discord-bot/1.0",
    }
    headers = dict(base_headers)
    if gh_token:
        headers["Authorization"] = f"Bearer {gh_token}"

    try:
        req = urllib.request.Request(url, headers=headers, method="GET")
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        # Repo is public: retry unauthenticated if the token is rejected for read access.
        if exc.code in (401, 403) and gh_token:
            req = urllib.request.Request(url, headers=base_headers, method="GET")
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        else:
            raise

    runs = data.get("workflow_runs") or []
    if not runs:
        return None
    latest = runs[0]
    status = latest.get("status", "")
    if status in ("queued", "in_progress", "waiting", "requested"):
        return 0.0
    created_at = latest.get("created_at") or latest.get("run_started_at")
    if not created_at:
        return None
    dt = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
    return max(0.0, (datetime.now(timezone.utc) - dt).total_seconds())


def _get_github_token_name() -> str | None:
    for name in ("GITHUB_ACTION_TOKEN", "GITHUB_TOKEN", "GH_TOKEN", "GITHUB_CONTENT_TOKEN"):
        if os.environ.get(name, "").strip():
            return name
    return None


def _get_github_token_candidates() -> list[tuple[str, str]]:
    seen: set[str] = set()
    out: list[tuple[str, str]] = []
    for name in ("GITHUB_ACTION_TOKEN", "GITHUB_TOKEN", "GH_TOKEN", "GITHUB_CONTENT_TOKEN"):
        val = os.environ.get(name, "").strip()
        if val and val not in seen:
            seen.add(val)
            out.append((name, val))
    return out


def _get_github_token() -> str:
    cands = _get_github_token_candidates()
    return cands[0][1] if cands else ""


def _trigger_github_bluesky_workflow() -> str:
    """Trigger post.yml in exact sync with the latest Bluesky post (+10 min)."""
    global _check_failure_streak
    token_candidates = _get_github_token_candidates()
    gh_token = token_candidates[0][1] if token_candidates else ""
    repo = os.environ.get("GITHUB_REPO", "bigem-hub/bluesky_quote_generation").strip()

    try:
        # 1. Never overlap an active run or trigger right after another run started.
        run_elapsed = _seconds_since_last_workflow_run(repo, gh_token)
        if run_elapsed is not None and run_elapsed < 120:
            _check_failure_streak = 0
            return f"SKIP (active/recent run {int(run_elapsed)}s ago)"

        # 2. Match docs/index.html (last post + 10 min), starting 60s early so the
        #    quote + image are ready and post right when the timer hits 00:00.
        post_elapsed = _seconds_since_last_post(repo)
        trigger_at = BLUESKY_INTERVAL_SECONDS - BLUESKY_PRE_TRIGGER_LEAD_SECONDS
        if post_elapsed is not None:
            if post_elapsed < trigger_at:
                remaining = int(trigger_at - post_elapsed)
                _check_failure_streak = 0
                return f"SKIP (last post {int(post_elapsed)}s ago, pre-trigger in {remaining}s)"
        elif run_elapsed is not None and run_elapsed < trigger_at:
            remaining = int(trigger_at - run_elapsed)
            _check_failure_streak = 0
            return f"SKIP (last run {int(run_elapsed)}s ago, pre-trigger in {remaining}s)"
        _check_failure_streak = 0
    except Exception as exc:
        # Self-heal: never skip forever. After 3 consecutive failed checks the
        # timestamps are unknowable, so dispatch blindly — main.py's dedupe
        # gate (should_skip_run) is the safety net against double-posting.
        _check_failure_streak += 1
        print(f"Could not check last post/run time ({exc}); skipping to avoid double-post.")
        if _check_failure_streak < BLUESKY_MAX_CHECK_FAILURES:
            return "SKIP (check failed)"
        print(
            f"Check failed {_check_failure_streak}x in a row — dispatching blindly "
            "(main.py dedupe gate will skip if a post is still fresh)."
        )
        _check_failure_streak = 0

    url = f"https://api.github.com/repos/{repo}/actions/workflows/post.yml/dispatches"
    payload = json.dumps({"ref": "main"}).encode("utf-8")
    errors: list[str] = []
    for env_name, token in token_candidates:
        req = urllib.request.Request(
            url,
            data=payload,
            headers={
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "Content-Type": "application/json",
                "User-Agent": "hollow-wisdom-discord-bot/1.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                return f"TRIGGERED via {env_name} (HTTP {resp.status})"
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")[:200]
            errors.append(f"{env_name} HTTP {exc.code}: {detail}")
        except Exception as exc:
            errors.append(f"{env_name}: {exc}")

    raise RuntimeError(" | ".join(errors) or "No GitHub token available")


@tasks.loop(seconds=15)
async def bluesky_trigger_loop() -> None:
    """Check every 15s and trigger Bluesky right when the website timer hits 00:00."""
    gh_token = _get_github_token()
    if gh_token:
        try:
            result = await asyncio.to_thread(_trigger_github_bluesky_workflow)
            if not result.startswith("SKIP"):
                print(f"Bluesky scheduler: {result}")
            return
        except Exception as exc:
            print(f"Failed to trigger Bluesky workflow: {exc}")
            # Fall through to direct Bluesky posting only if BSKY creds are configured.

    bsky_handle = os.environ.get("BSKY_HANDLE", "").strip()
    bsky_password = os.environ.get("BSKY_APP_PASSWORD", "").strip()
    if bsky_handle and bsky_password:
        try:
            repo = os.environ.get("GITHUB_REPO", "bigem-hub/bluesky_quote_generation").strip()
            post_elapsed = await asyncio.to_thread(_seconds_since_last_post, repo)
            if post_elapsed is not None and post_elapsed < BLUESKY_INTERVAL_SECONDS:
                return

            from posters import BlueskyPoster

            post_text, image_bytes, record = await generate_payload_async()
            poster = BlueskyPoster(max_retries=3)
            await asyncio.to_thread(
                poster.post,
                post_text,
                image=image_bytes,
                image_alt=f"Minimalist moody illustration for the quote: {post_text}",
            )
            await asyncio.to_thread(poster.engage_with_interactions, 10)
            record["posted_to"] = ["bluesky-render"]
            history = load_posted(POSTED_PATH)
            append_post(record, history)
            print("Posted directly to Bluesky from Render.")
        except Exception as exc:
            print(f"Direct Bluesky post failed: {exc}")


@bluesky_trigger_loop.before_loop
async def before_bluesky_trigger() -> None:
    await bot.wait_until_ready()


class _HealthHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/plain")
        self.end_headers()
        self.wfile.write(b"OK")

    def log_message(self, format: str, *args: object) -> None:
        # Suppress noisy health-check access logs.
        return


def _start_health_server_if_needed() -> None:
    """Bind a tiny HTTP server when PORT is set (lets Render Free Web Service stay healthy)."""
    port_raw = os.environ.get("PORT", "").strip()
    if not port_raw:
        return
    port = int(port_raw)
    server = HTTPServer(("0.0.0.0", port), _HealthHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    print(f"Health-check server listening on port {port}.")


def main() -> None:
    token = os.environ.get("DISCORD_BOT_TOKEN", "").strip()
    if not token:
        raise EnvironmentError(
            "Missing DISCORD_BOT_TOKEN. Set it in .env or your hosting environment."
        )
    _start_health_server_if_needed()
    bot.run(token)


if __name__ == "__main__":
    main()
