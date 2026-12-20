const { isRequestAuthenticated } = require("./_lib");

const REPO = process.env.GITHUB_REPO || "bigem-hub/bluesky_quote_generation";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({ error: "Session expired. Please sign in again." });
  }

  // Try GITHUB_ACTION_TOKEN first, then GITHUB_CONTENT_TOKEN, then GITHUB_TOKEN.
  const candidates = [
    ["GITHUB_ACTION_TOKEN", (process.env.GITHUB_ACTION_TOKEN || "").trim()],
    ["GITHUB_CONTENT_TOKEN", (process.env.GITHUB_CONTENT_TOKEN || "").trim()],
    ["GITHUB_TOKEN", (process.env.GITHUB_TOKEN || "").trim()],
  ].filter(([, val]) => Boolean(val));

  const seen = new Set();
  const tokens = candidates.filter(([, val]) => {
    if (seen.has(val)) return false;
    seen.add(val);
    return true;
  });

  if (!tokens.length) {
    return res.status(503).json({
      error: "Set GITHUB_ACTION_TOKEN (Actions: Read & write) in Vercel/Netlify env vars.",
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  const force = Boolean(body && (body.force === true || body.force === "true"));

  const url = `https://api.github.com/repos/${REPO}/actions/workflows/post.yml/dispatches`;
  const errors = [];

  for (const [envName, token] of tokens) {
    try {
      const ghRes = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
          "User-Agent": "hollow-wisdom-dashboard/1.0",
        },
        // force=true bypasses main.py's 10-minute dedupe gate (Post Now button).
        body: JSON.stringify(
          force ? { ref: "main", inputs: { force: true } } : { ref: "main" }
        ),
      });

      if (ghRes.ok) {
        return res.status(200).json({
          ok: true,
          message: "Triggered! Posting to Bluesky in ~30s.",
          used: envName,
        });
      }

      const errText = await ghRes.text();
      let detail = errText.slice(0, 140);
      try {
        const parsed = JSON.parse(errText);
        if (parsed && parsed.message) detail = parsed.message;
      } catch (_) {}
      errors.push(`${envName} HTTP ${ghRes.status}: ${detail}`);
    } catch (err) {
      errors.push(`${envName}: ${err.message || "request failed"}`);
    }
  }

  return res.status(403).json({
    error: errors.join(" | "),
  });
};
