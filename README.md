# Daily Bluesky Quotes Bot

A free, serverless bot that generates one original, darkly funny quote a day with **Google Gemini (`gemini-3.5-flash-lite`)** and posts it to **Bluesky** via **GitHub Actions** at `09:00 UTC`.

- No server required
- No database required (`posted.json` is committed back to the repo, which also keeps GitHub Actions from pausing)
- Modular poster design (`posters/bluesky.py`) so you can add X/Twitter or Threads later without touching `main.py`
- 50 built-in fallback quotes in `fallback.json` if Gemini ever fails

---

## Project Structure

```text
.
├── .github/workflows/post.yml   # Daily 09:00 UTC schedule + manual trigger
├── posters/
│   ├── __init__.py
│   └── bluesky.py               # BlueskyPoster with post(text) method
├── generator.py                 # Gemini API, 10 themes, validation, fallback
├── main.py                      # Orchestration + DRY_RUN handling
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
2. Select **Daily Bluesky Quote Bot** on the left sidebar.
3. Click **Run workflow** (leave `dry_run` unchecked to post for real, or check it for a test run).
4. Watch the logs to confirm it generated a quote, posted to Bluesky, and committed `posted.json`.

From then on, it runs automatically every day at **09:00 UTC**.

---

## Adding Another Platform Later (e.g. X/Twitter)

Create `posters/x.py` with a class exposing `post(self, text: str)`, export it in `posters/__init__.py`, and call it right after `BlueskyPoster().post(quote)` in `main.py`.
