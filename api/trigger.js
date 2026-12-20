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

  const token = (process.env.GITHUB_TOKEN || process.env.GITHUB_CONTENT_TOKEN || "").trim();
  if (!token) {
    return res.status(503).json({
      error: "Set GITHUB_TOKEN (Actions: Read & write) in Netlify/Vercel env vars.",
    });
  }

  const url = `https://api.github.com/repos/${REPO}/actions/workflows/post.yml/dispatches`;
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
      body: JSON.stringify({ ref: "main" }),
    });

    if (!ghRes.ok) {
      const errText = await ghRes.text();
      return res.status(ghRes.status === 403 ? 403 : 502).json({
        error:
          ghRes.status === 403
            ? "Token needs Actions: Read & write permission to trigger Post Now."
            : `GitHub dispatch HTTP ${ghRes.status}: ${errText.slice(0, 140)}`,
      });
    }

    return res.status(200).json({ ok: true, message: "Triggered! Posting to Bluesky in ~30s." });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Failed to trigger workflow." });
  }
};
