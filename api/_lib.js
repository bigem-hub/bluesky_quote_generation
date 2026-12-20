const crypto = require("crypto");

const COOKIE_NAME = "hw_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

function getSecret() {
  return (
    process.env.SESSION_SECRET ||
    process.env.GITHUB_CONTENT_TOKEN ||
    process.env.GITHUB_ACTION_TOKEN ||
    process.env.GITHUB_TOKEN ||
    process.env.ACCESS_PIN ||
    ""
  );
}

function parseCookies(header = "") {
  const cookies = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function signSession(pin) {
  const secret = getSecret();
  const payload = JSON.stringify({
    ok: true,
    exp: Date.now() + SESSION_MAX_AGE_SEC * 1000,
    v: crypto.createHash("sha256").update(String(pin)).digest("hex").slice(0, 12),
  });
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifySession(token) {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  const secret = getSecret();
  if (!secret) return false;

  const expectedSig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload || !payload.ok || Date.now() > payload.exp) return false;
    const expectedPin = process.env.ACCESS_PIN || "";
    const pinHash = crypto.createHash("sha256").update(String(expectedPin)).digest("hex").slice(0, 12);
    return payload.v === pinHash;
  } catch {
    return false;
  }
}

function isRequestAuthenticated(req) {
  const cookies = parseCookies(req.headers.cookie || "");
  return verifySession(cookies[COOKIE_NAME]);
}

function safePinEqual(inputPin, expectedPin) {
  const a = Buffer.from(String(inputPin || ""), "utf8");
  const b = Buffer.from(String(expectedPin || ""), "utf8");
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  COOKIE_NAME,
  SESSION_MAX_AGE_SEC,
  signSession,
  isRequestAuthenticated,
  safePinEqual,
};
