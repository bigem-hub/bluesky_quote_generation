const { isRequestAuthenticated } = require("./_lib");

const REPO = process.env.GITHUB_REPO || "bigem-hub/bluesky_quote_generation";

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

async function fetchFromSupabase(sb) {
  const headers = {
    apikey: sb.key,
    Authorization: `Bearer ${sb.key}`,
    Accept: "application/json",
  };

  let [latestRes, countRes, cfgRes] = await Promise.all([
    fetch(
      `${sb.url}/rest/v1/posts?select=quote,theme,last_theme,source,image_source,image_overlay,posted_to,timestamp&order=timestamp.desc&limit=15`,
      { headers }
    ),
    fetch(`${sb.url}/rest/v1/posts?select=id`, {
      headers: { ...headers, Prefer: "count=exact", Range: "0-0" },
    }),
    fetch(
      `${sb.url}/rest/v1/bot_config?id=eq.1&select=mode,selected_theme,custom_prompt,include_image,updated_at`,
      { headers }
    ),
  ]);

  if (!cfgRes.ok) {
    cfgRes = await fetch(
      `${sb.url}/rest/v1/bot_config?id=eq.1&select=mode,selected_theme,custom_prompt,updated_at`,
      { headers }
    );
  }

  if (!latestRes.ok) {
    throw new Error(`Supabase posts HTTP ${latestRes.status}`);
  }

  const latestRows = await latestRes.json();
  const recent = Array.isArray(latestRows) ? latestRows : [];
  const latest = recent.length ? recent[0] : null;

  let total = recent.length;
  const contentRange = countRes.headers.get("content-range") || "";
  const match = contentRange.match(/\/(\d+)$/);
  if (match) total = Number(match[1]);

  let config = { mode: "random", selected_theme: "", custom_prompt: "", include_image: true, updated_at: "" };
  if (cfgRes.ok) {
    const cfgRows = await cfgRes.json();
    if (Array.isArray(cfgRows) && cfgRows.length) {
      config = { include_image: true, ...cfgRows[0] };
    }
  }

  return { source: "supabase", total, latest, recent, config };
}

async function fetchFromGitHub() {
  const t = Date.now();
  const [postsRes, cfgRes] = await Promise.all([
    fetch(`https://raw.githubusercontent.com/${REPO}/main/posted.json?t=${t}`),
    fetch(`https://raw.githubusercontent.com/${REPO}/main/bot_config.json?t=${t}`),
  ]);

  const posts = postsRes.ok ? await postsRes.json() : [];
  const list = Array.isArray(posts) ? posts : [];
  const total = list.length;
  const latest = total ? list[total - 1] : null;
  const recent = list.slice(-15).reverse();
  const config = cfgRes.ok
    ? { include_image: true, ...(await cfgRes.json()) }
    : { mode: "random", selected_theme: "", custom_prompt: "", include_image: true, updated_at: "" };

  return { source: "github", total, latest, recent, config };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const sb = getSupabase();
  try {
    const payload = sb ? await fetchFromSupabase(sb) : await fetchFromGitHub();
    return res.status(200).json(payload);
  } catch (err) {
    try {
      const fallback = await fetchFromGitHub();
      return res.status(200).json({ ...fallback, fallbackReason: err.message });
    } catch (fallbackErr) {
      return res.status(502).json({ error: fallbackErr.message || err.message });
    }
  }
};
