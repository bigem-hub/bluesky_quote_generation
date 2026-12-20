const {
  COOKIE_NAME,
  SESSION_MAX_AGE_SEC,
  signSession,
  isRequestAuthenticated,
  safePinEqual,
} = require("./_lib");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    if (!process.env.ACCESS_PIN) {
      return res.status(503).json({
        authenticated: false,
        error: "ACCESS_PIN is not configured in Vercel Environment Variables.",
      });
    }
    const ok = isRequestAuthenticated(req);
    return res.status(ok ? 200 : 401).json({
      authenticated: ok,
      tokenReady: Boolean(
        process.env.SUPABASE_URL ||
          process.env.GITHUB_CONTENT_TOKEN ||
          process.env.GITHUB_ACTION_TOKEN ||
          process.env.GITHUB_TOKEN
      ),
    });
  }

  if (req.method === "DELETE") {
    res.setHeader(
      "Set-Cookie",
      `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
    );
    return res.status(200).json({ authenticated: false });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const expectedPin = (process.env.ACCESS_PIN || "").trim();
  if (!expectedPin) {
    return res.status(503).json({
      error: "Set ACCESS_PIN in Vercel → Settings → Environment Variables first.",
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
  const pin = String((body && body.pin) || "").trim();

  if (!/^\d{6}$/.test(pin)) {
    return res.status(400).json({ error: "Enter a 6-digit code." });
  }

  if (!safePinEqual(pin, expectedPin)) {
    return res.status(401).json({ error: "Incorrect 6-digit code." });
  }

  const session = signSession(expectedPin);
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${encodeURIComponent(session)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SEC}`
  );
  return res.status(200).json({
    authenticated: true,
    tokenReady: Boolean(
      process.env.SUPABASE_URL ||
        process.env.GITHUB_CONTENT_TOKEN ||
        process.env.GITHUB_ACTION_TOKEN ||
        process.env.GITHUB_TOKEN
    ),
  });
};
