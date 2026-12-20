const { isRequestAuthenticated } = require("./_lib");

const DEFAULT_QUERY = "quotes";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const rawQuery = String((req.query && req.query.q) || DEFAULT_QUERY).trim();
  const query = rawQuery.slice(0, 80) || DEFAULT_QUERY;
  const rawLimit = Number((req.query && req.query.limit) || 8);
  const limit = Number.isFinite(rawLimit) ? Math.min(20, Math.max(1, Math.floor(rawLimit))) : 8;

  const apiUrl = `https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${encodeURIComponent(query)}&limit=${limit}`;

  try {
    const response = await fetch(apiUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "hollow-wisdom-discover/1.0",
      },
    });
    if (!response.ok) {
      const errText = await response.text();
      return res.status(502).json({
        error: `Bluesky search HTTP ${response.status}: ${errText.slice(0, 140)}`,
      });
    }

    const data = await response.json();
    const actors = Array.isArray(data && data.actors) ? data.actors : [];
    const results = actors
      .filter((a) => a && a.handle)
      .map((a) => ({
        handle: String(a.handle),
        displayName: String(a.displayName || a.handle),
        description: String(a.description || "").replace(/\s+/g, " ").trim().slice(0, 120),
        avatar: typeof a.avatar === "string" ? a.avatar : "",
        profileUrl: `https://bsky.app/profile/${encodeURIComponent(String(a.handle))}`,
      }));

    return res.status(200).json({ query, actors: results });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Failed to search Bluesky." });
  }
};
