# Bluesky Quotes Bot

A free bot that generates an original, darkly funny quote every **10 minutes** with **multiple AI providers** (Gemini, Groq, OpenRouter, DeepSeek, Cloudflare, Ollama) plus a 50-quote fallback, and posts it **with an image** to **Bluesky** via **GitHub Actions**.

- Optional Supabase backend (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`); otherwise `posted.json` history is committed back to the repo
- Modular poster design (`posters/bluesky.py`) so you can add X/Twitter or Threads later without touching `main.py`
- Discord bot (`discord_bot.py`) for slash commands + a Render/Railway-hosted auto-trigger loop
- Dashboard (`docs/index.html` + `api/`) with a live countdown timer, Prompt Studio, and a **Post Now** button

---

## How posting stays on schedule (and never double-posts)

Four trigger layers, all funneled through one dedupe gate:

1. **Self-dispatch chain** (`chain.yml` + `scripts/chain_next.py`) — the primary
   driver. When a post run completes, the chain sleeps until `last_post + 600s`
   and dispatches the next run with a PAT (`DISPATCH_TOKEN` secret). GitHub's
   `schedule` cron is heavily throttled for this repo (~7 runs in 21h), so the
   chain keeps the 10-minute cadence without relying on it.
2. **GitHub cron** — two offset schedules (`*/10` and `4-59/10`) kept as a backup,
   so a broken chain can't kill a slot.
3. **Discord bot dispatcher** (`discord_bot.py`) — optional; fires 60s before each
   10-minute mark; dispatches blindly after 3 failed checks.
4. **Website watchdog** (`docs/index.html`) — while the dashboard is open, auto-retriggers
   `/api/trigger` once the bot is 15+ minutes overdue (5-minute cooldown), plus a
   one-click **Force Post** button when the System badge shows `delayed`.

Safety nets applied to **every** trigger (`schedule`, `workflow_dispatch`, bot,
chain, watchdog):

- `scripts/post_due.py` — stdlib-only gate that skips redundant runs *before* `pip install`
  (cheap CI).
- `main.should_skip_run()` — skips any run whose last Bluesky post is < 8 minutes old.
  Set `FORCE_POST=true` (or the workflow's **force** input / the dashboard's **Post Now**) to bypass.
  Even forced posts respect a 120s minimum cooldown so overlapping triggers can't double-post.
- Workflow `concurrency: bluesky-quote-bot` serializes runs.

---

## Project Structure

```text
.
├── .github/workflows/post.yml   # Two offset crons (backup) + manual trigger + force/dry_run inputs
├── .github/workflows/chain.yml  # Self-dispatch chain: keeps the 10-minute cadence alive
├── .github/workflows/bot-config.yml  # Admin: set Supabase bot_config (e.g. include_image)
├── scripts/post_due.py          # Stdlib-only "is a post due?" gate for CI
├── scripts/chain_next.py        # Stdlib-only waiter/dispatcher for chain.yml
├── scripts/set_config.py        # Stdlib-only Supabase bot_config upsert
├── posters/
│   ├── __init__.py
│   └── bluesky.py               # BlueskyPoster + 1MB image upload guard
├── generator.py                 # Multi-provider quote drafting + AI judge
├── image_generator.py           # AI images with quote-card fallback
├── storage.py                   # Supabase or posted.json history
├── main.py                      # Orchestration + dedupe gate + DRY_RUN
├── discord_bot.py               # Slash commands + auto-trigger loop (Render/Railway)
├── api/ + docs/                 # Dashboard (Vercel/Netlify)
├── fallback.json                # 50 pre-written backup quotes
├── posted.json                  # History of posted quotes + timestamps
├── requirements.txt
├── .gitignore
└── README.md
```

---

## 1. Create a Gemini API Key (Free Tier)

1. Go to [Google AI Studio](https://aistudio.google.com/apikey).
2. Sign in with your Google account.
3. Click **Create API key**.
4. Copy the key and keep it private. Never paste it into code.

---

## 2. Create a Bluesky App Password

Never use your main Bluesky login password.

1. Log in to [bsky.app](https://bsky.app).
2. Open **Settings** → **Privacy and security** → **App passwords**.
3. Click **Add App Password**, name it something like `quotes-bot`, and create it.
4. Copy the generated password (format: `xxxx-xxxx-xxxx-xxxx`).
5. Note your handle (e.g. `yourname.bsky.social` — without the `@`).

---

## 3. Test Locally with `DRY_RUN=true`

Make sure you have Python 3.12 installed, then install dependencies:

```bash
pip install -r requirements.txt
```

### Windows (PowerShell)

```powershell
$env:GEMINI_API_KEY="your_gemini_api_key"
$env:DRY_RUN="true"
python main.py
```

### macOS / Linux

```bash
export GEMINI_API_KEY="your_gemini_api_key"
export DRY_RUN="true"
python main.py
```

With `DRY_RUN=true`, the bot generates and prints one quote, does **not** post to Bluesky, and does **not** modify `posted.json`. (Even without `GEMINI_API_KEY`, it will test the `fallback.json` path.)

---

## 4. Push to GitHub

1. Create a new repository on [GitHub](https://github.com/new) (public or private).
2. In this folder, run:

```bash
git init
git add .
git commit -m "Initial commit: Bluesky quotes bot"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

---

## 5. Add GitHub Secrets

1. Open your repository on GitHub.
2. Go to **Settings** → **Secrets and variables** → **Actions**.
3. Click **New repository secret** and add these three secrets:
   - `GEMINI_API_KEY` — your Google AI Studio API key
   - `BSKY_HANDLE` — your Bluesky handle (e.g. `yourname.bsky.social`, no `@`)
   - `BSKY_APP_PASSWORD` — your Bluesky app password (`xxxx-xxxx-xxxx-xxxx`)

> Tip: The workflow already declares `permissions: contents: write`, so `GITHUB_TOKEN` can commit and push `posted.json` automatically.

---

## 6. Run It Manually for the First Time

1. Open your repository on GitHub and click the **Actions** tab.
2. Select **Bluesky Quote Bot** on the left sidebar.
3. Click **Run workflow** (leave `dry_run` unchecked to post for real, or check it for a test run).
   Tick **force** to bypass the 10-minute dedupe gate and post immediately.
4. Watch the logs to confirm it generated a quote, posted to Bluesky, and committed `posted.json`.

From then on the **Post Chain** workflow keeps the 10-minute cadence: each completed
post run sleeps until the next slot and dispatches the following run itself. The two
offset crons stay as a backup, and the dashboard watchdog picks up the slack if the
chain ever breaks — the dedupe gate guarantees at most one post per 10 minutes.

---

## Adding Another Platform Later (e.g. X/Twitter)

Create `posters/x.py` with a class exposing `post(self, text: str)`, export it in `posters/__init__.py`, and call it right after `BlueskyPoster().post(quote)` in `main.py`.
