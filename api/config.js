const { isRequestAuthenticated } = require("./_lib");

const REPO = process.env.GITHUB_REPO || "bigem-hub/bluesky_quote_generation";
const ALLOWED_MODES = new Set(["random", "theme", "prompt"]);

function getSupabase() {
  let url = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  url = url.replace(/\/rest(\/v1)?$/, "");
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_KEY ||
    ""
  ).trim();
  return url && key ? { url, key } : null;
}

async function saveToSupabase(sb, config) {
  const headers = {
    apikey: sb.key,
    Authorization: `Bearer ${sb.key}`,
    "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates,return=representation",
  };
  let res = await fetch(`${sb.url}/rest/v1/bot_config?on_conflict=id`, {
    method: "POST",
    headers,
    body: JSON.stringify({ id: 1, ...config }),
  });
  if (!res.ok) {
    const errText = await res.text();
    if (errText.includes("include_image")) {
      const { include_image, ...legacyConfig } = config;
      res = await fetch(`${sb.url}/rest/v1/bot_config?on_conflict=id`, {
        method: "POST",
        headers,
        body: JSON.stringify({ id: 1, ...legacyConfig }),
      });
      if (!res.ok) {
        const retryErr = await res.text();
        throw new Error(`Supabase HTTP ${res.status}: ${retryErr.slice(0, 160)}`);
      }
      return { missingColumn: true };
    }
    throw new Error(`Supabase HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }
  return { missingColumn: false };
}

async function commitFile(path, contentStr, message, token) {
  const apiUrl = `https://api.github.com/repos/${REPO}/contents/${path}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "hollow-wisdom-vercel/1.0",
  };

  let sha = undefined;
  const getRes = await fetch(apiUrl, { headers });
  if (getRes.ok) {
    const existing = await getRes.json();
    sha = existing.sha;
  }

  const content = Buffer.from(contentStr, "utf8").toString("base64");
  const putRes = await fetch(apiUrl, {
    method: "PUT",
    headers,
    body: JSON.stringify({ message, content, sha, branch: "main" }),
  });
  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`GitHub API HTTP ${putRes.status}: ${errText.slice(0, 160)}`);
  }
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({ error: "Session expired. Please sign in again." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }

  const mode = ALLOWED_MODES.has(body?.mode) ? body.mode : "random";
  const selected_theme = mode === "theme" ? String(body?.selected_theme || "").trim() : "";
  const custom_prompt = String(body?.custom_prompt || "").trim().slice(0, 800);
  const include_image = body?.include_image !== false;

  if (mode === "prompt" && !custom_prompt) {
    return res.status(400).json({ error: "Write a custom prompt first." });
  }

  const config = {
    mode,
    selected_theme,
    custom_prompt,
    include_image,
    updated_at: new Date().toISOString(),
  };

  const sb = getSupabase();
  if (sb) {
    try {
      const result = await saveToSupabase(sb, config);
      return res.status(200).json({
        ok: true,
        backend: "supabase",
        needsMigration: result.missingColumn,
        config,
      });
    } catch (err) {
      return res.status(502).json({ error: err.message || "Failed to save to Supabase." });
    }
  }

  const token = (process.env.GITHUB_CONTENT_TOKEN || process.env.GITHUB_TOKEN || "").trim();
  if (!token) {
    return res.status(503).json({
      error: "Set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (or GITHUB_CONTENT_TOKEN) in Vercel.",
    });
  }

  const jsonStr = JSON.stringify(config, null, 2) + "\n";

  try {
    await commitFile("bot_config.json", jsonStr, "Update bot_config.json from Prompt Studio [skip ci] [vercel skip]", token);
    await commitFile("docs/bot_config.json", jsonStr, "Sync docs/bot_config.json from Prompt Studio [skip ci] [vercel skip]", token);
    return res.status(200).json({ ok: true, backend: "github", config });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Failed to save to GitHub." });
  }
};
