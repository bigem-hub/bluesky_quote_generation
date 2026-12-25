const { isRequestAuthenticated } = require("./_lib");

const DEFAULT_QUERY = "quotes";
const PUBLIC_API = "https://public.api.bsky.app/xrpc";
const BSKY_HEADERS = {
  Accept: "application/json",
  "User-Agent": "hollow-wisdom-discover/1.0",
};
// Handles, domains and DIDs are all accepted by the public API's actor param.
const ACTOR_RE = /^[a-z0-9][a-z0-9.:-]{0,252}$/i;

function cleanActor(raw) {
  let value = String(raw || "").trim();
  const profileUrl = value.match(/^(?:https?:\/\/)?(?:www\.)?bsky\.app\/profile\/([^/?#]+)/i);
  if (profileUrl) {
    try {
      value = decodeURIComponent(profileUrl[1]);
    } catch (_) {
      value = profileUrl[1];
    }
  }
  return value.replace(/^@+/, "").trim().toLowerCase();
}

function mapActor(actor) {
  const handle = String(actor.handle);
  return {
    handle,
    displayName: String(actor.displayName || handle),
    description: String(actor.description || "").replace(/\s+/g, " ").trim().slice(0, 160),
    avatar: typeof actor.avatar === "string" ? actor.avatar : "",
    profileUrl: `https://bsky.app/profile/${encodeURIComponent(handle)}`,
  };
}

function upstreamMessage(text) {
  try {
    const parsed = JSON.parse(text || "");
    return String(parsed.message || parsed.error || "").trim().slice(0, 140);
  } catch (_) {
    return String(text || "").trim().slice(0, 140);
  }
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const params = req.query || {};
  const mode = String(params.mode || "search").trim().toLowerCase();

  if (mode === "following") {
    const actor = cleanActor(params.handle || params.actor);
    if (!actor) {
      return res.status(400).json({
        error: "Enter a Bluesky account handle, like @name.bsky.social.",
      });
    }
    if (!ACTOR_RE.test(actor)) {
      return res.status(400).json({
        error: "That doesn't look like a Bluesky handle. Try @name.bsky.social.",
      });
    }

    const rawLimit = Number(params.limit || 25);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(50, Math.max(1, Math.floor(rawLimit)))
      : 25;
    const cursor = String(params.cursor || "").trim().slice(0, 200);

    const followsUrl =
      `${PUBLIC_API}/app.bsky.graph.getFollows?actor=${encodeURIComponent(actor)}` +
      `&limit=${limit}` +
      (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
    const profileUrl = `${PUBLIC_API}/app.bsky.actor.getProfile?actor=${encodeURIComponent(actor)}`;

    try {
      const [followsRes, profileRes] = await Promise.all([
        fetch(followsUrl, { headers: BSKY_HEADERS }),
        fetch(profileUrl, { headers: BSKY_HEADERS }).catch(() => null),
      ]);

      if (!followsRes.ok) {
        const errText = await followsRes.text().catch(() => "");
        const detail = upstreamMessage(errText);
        return res.status(502).json({
          error:
            `Could not load @${actor}'s following list` +
            (detail ? `: ${detail}` : ". Check the handle and try again."),
        });
      }

      const data = await followsRes.json().catch(() => ({}));
      let profile = null;
      if (profileRes && profileRes.ok) {
        profile = await profileRes.json().catch(() => null);
      }

      const follows = Array.isArray(data && data.follows) ? data.follows : [];
      const actors = follows.filter((a) => a && a.handle).map(mapActor);

      const rawSubject = Object.assign({}, (data && data.subject) || {}, profile || {});
      const subjectHandle = String(rawSubject.handle || actor);
      const followsCount = Number(rawSubject.followsCount);
      const followersCount = Number(rawSubject.followersCount);
      const subject = {
        handle: subjectHandle,
        displayName: String(rawSubject.displayName || subjectHandle),
        description: String(rawSubject.description || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 160),
        avatar: typeof rawSubject.avatar === "string" ? rawSubject.avatar : "",
        profileUrl: `https://bsky.app/profile/${encodeURIComponent(subjectHandle)}`,
        followsCount: Number.isFinite(followsCount) && followsCount >= 0 ? followsCount : null,
        followersCount: Number.isFinite(followersCount) && followersCount >= 0 ? followersCount : null,
      };

      return res.status(200).json({
        mode: "following",
        handle: subjectHandle,
        subject,
        actors,
        cursor: typeof (data && data.cursor) === "string" ? data.cursor : "",
      });
    } catch (err) {
      return res.status(502).json({
        error: err.message || `Failed to load @${actor}'s following list.`,
      });
    }
  }

  const rawQuery = String(params.q || DEFAULT_QUERY).trim();
  const query = rawQuery.slice(0, 80) || DEFAULT_QUERY;
  const rawLimit = Number(params.limit || 8);
  const limit = Number.isFinite(rawLimit) ? Math.min(20, Math.max(1, Math.floor(rawLimit))) : 8;

  const apiUrl = `${PUBLIC_API}/app.bsky.actor.searchActors?q=${encodeURIComponent(query)}&limit=${limit}`;

  try {
    const response = await fetch(apiUrl, { headers: BSKY_HEADERS });
    if (!response.ok) {
      const errText = await response.text();
      return res.status(502).json({
        error: `Bluesky search HTTP ${response.status}: ${errText.slice(0, 140)}`,
      });
    }

    const data = await response.json();
    const actors = Array.isArray(data && data.actors) ? data.actors : [];
    const results = actors.filter((a) => a && a.handle).map(mapActor);

    return res.status(200).json({ query, actors: results });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Failed to search Bluesky." });
  }
};
