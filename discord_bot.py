"""Public Discord bot that shares the same quote, music, and image pipeline.

Features:
- Can be invited to any Discord server using a standard OAuth2 invite link.
- Slash commands:
    /quote       -> Instantly generate and post a quote + music + verified image.
    /setchannel  -> Subscribe this channel to automatic quotes every 15 minutes.
    /stop        -> Unsubscribe this server from automatic quotes.
    /status      -> Check auto-post status for this server.
- Background loop sends one fresh quote every 15 minutes to all subscribed servers.

Note: Unlike GitHub Actions webhooks, a public Discord bot needs to stay connected
to Discord 24/7 (run it on Railway, Fly.io, Render, a VPS, or your PC).
"""

from __future__ import annotations

import asyncio
import io
import json
import os
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import discord
from discord import app_commands
from discord.ext import tasks
from dotenv import load_dotenv

from generator import generate_music_pick, generate_quote
from image_generator import generate_image
from main import FALLBACK_PATH, POSTED_PATH, format_post_text, load_posted, save_posted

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
    """Run the synchronous quote + music + verified image pipeline."""
    history = load_posted(POSTED_PATH)
    quote, theme, source = generate_quote(history, FALLBACK_PATH)
    song_title, artist, music_source = generate_music_pick(quote, theme)
    image_bytes, image_source, _image_alt, has_overlay = generate_image(quote, theme)
    post_text = format_post_text(quote, song_title, artist)

    record = {
        "quote": quote,
        "theme": theme,
        "source": source,
        "music": f"{song_title} — {artist}",
        "music_source": music_source,
        "image_source": image_source,
        "image_overlay": has_overlay,
        "posted_to": ["discord-bot"],
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    return post_text, image_bytes, record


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
        await self.tree.sync()
        if not auto_post_loop.is_running():
            auto_post_loop.start()

    async def on_ready(self) -> None:
        print(f"Logged in as {self.user} (in {len(self.guilds)} server(s))")


bot = QuotesBot()


@bot.tree.command(name="quote", description="Generate and post a fresh quote with music and image")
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
        history.append(record)
        save_posted(POSTED_PATH, history)
    except Exception as exc:
        await interaction.followup.send(f"Failed to generate quote: {exc}", ephemeral=True)


@bot.tree.command(
    name="setchannel",
    description="Set this channel to receive automatic quotes every 15 minutes",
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
        f"Subscribed <#{interaction.channel_id}> to automatic quotes every 15 minutes!"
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
            f"Auto-posting every **15 minutes** to <#{channel_id}>. "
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


@tasks.loop(minutes=15)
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
        history.append(record)
        save_posted(POSTED_PATH, history)
        print(f"Auto-posted to {len(delivered)} server(s).")


@auto_post_loop.before_loop
async def before_auto_post() -> None:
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
