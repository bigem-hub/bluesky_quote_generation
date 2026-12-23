const { isRequestAuthenticated } = require("./_lib");

/**
 * LemoQuote 2.0 AI endpoint.
 * Additive endpoint: powers personalities, mood generation, AI quote chat,
 * transforms/remixes and voice-to-quote polishing. Existing /api/preview and
 * every other endpoint stay untouched.
 */

const PERSONALITIES = {
  philosopher: {
    name: "The Philosopher",
    style:
      "calm, contemplative, examines existence and human nature with elegant paradoxes and restrained depth. Uses words like meaning, absurd, silence, time, truth. Thoughtful, never preachy or academic.",
  },
  "heartbroken-poet": {
    name: "The Heartbroken Poet",
    style:
      "lyrical, aching, intimate; uses imagery of rain, ghosts, empty rooms, unsent messages. Tender and raw, never melodramatic or cliché.",
  },
  "midnight-thinker": {
    name: "The Midnight Thinker",
    style:
      "quiet 2-3am honesty, reflective, lonely but self-aware. Plainspoken with sudden gut-punch clarity, like a note typed in the dark.",
  },
  stoic: {
    name: "The Stoic",
    style:
      "restrained, grounded, accepts what cannot be controlled. Short declarative lines, calm resilience, no self-pity, no motivational poster fluff.",
  },
  cynic: {
    name: "The Cynic",
    style:
      "sharp, skeptical, dryly funny about people, systems and expectations. Punchy, unsentimental, clever without trying too hard.",
  },
  romantic: {
    name: "The Romantic",
    style:
      "warm, devoted, wonderstruck. Notices small gestures, light, seasons and memory. Hopeful and sincere without greeting-card clichés.",
  },
  overthinker: {
    name: "The Overthinker",
    style:
      "spiraling, self-interrupting, hyper-specific anxious observations with dry humor. Relatable mental loops, over-explains then lands one honest line.",
  },
  "brutally-honest": {
    name: "The Brutally Honest One",
    style:
      "blunt, unfiltered, cuts through excuses with concise hard truths. Direct and memorable, never abusive or hateful.",
  },
};

const MOODS = {
  nostalgic: "nostalgic — tender ache for a past that may be softer in memory than it was",
  heartbroken: "heartbroken — grief over love that ended or never fully arrived",
  peaceful: "peaceful — quiet, steady, content, room to breathe",
  motivated: "motivated — forward motion, quiet fire, starting before feeling ready",
  lonely: "lonely — missing company, feeling unseen, solitude with a sharp edge",
  ambitious: "ambitious — hungry for more, impatient with average, driven",
  empty: "empty — numb, hollow, flat, running on autopilot",
  hopeful: "hopeful — tired but stubborn hope, small light still on",
  angry: "angry — frustrated, fed up, sharp edges, refusing to swallow it",
  romantic: "romantic — soft, adoring, butterflies, devotion in small details",
  confused: "confused — unsure, tangled, second-guessing, no clean answers",
  overthinking: "overthinking — replaying every detail, looping thoughts, anxious analysis",
};

const OPERATION_RULES = {
  refine:
    "Tighten the rhythm and word choice so it hits harder while keeping the same meaning and point of view.",
  shorten:
    "Make it shorter and punchier (target under 90 characters). Keep the core image or punchline, remove filler.",
  expand:
    "Add a little depth or a second beat (1-2 sentences, under 220 characters). Keep the original voice and core meaning.",
  tone:
    "Rewrite the same sentiment in the requested personality/tone. Keep the core meaning intact.",
  remix:
    "Remix the quote into a fresh angle in the requested style. It should feel like a new original line inspired by the original, not a synonym swap.",
  polish:
    "Turn the raw spoken thought into a polished, shareable original quote. Keep the speaker's intent and emotional truth, remove filler words, make it sound natural and human.",
};

const SYSTEM_PROMPT = `You are LemoQuote's senior quote writer. You write original, emotionally resonant, shareable one-to-two sentence quotes and micro-posts.
Quality bar: specific, human, memorable, fresh. Avoid clichés, corporate motivational fluff, hashtags, links, and long preambles.
Lowercase is welcome when it feels natural. At most one emoji per quote, and only when it genuinely helps.
You always reply with ONLY valid JSON, no markdown fences, no commentary outside the JSON.`;

function cleanString(value, maxLen) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function sanitizeQuote(text) {
  let out = String(text == null ? "" : text).trim();
  out = out.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  out = out.replace(/^[-*•\d.)\s]+/, "");
  out = out.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "");
  out = out.replace(/\s+/g, " ").trim();
  if (out.length > 280) out = out.slice(0, 277).trimEnd() + "…";
  return out;
}

function parseProviderText(raw) {
  let text = String(raw || "").trim();
  text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {}
  const firstBrace = text.indexOf("{");
  const firstBracket = text.indexOf("[");
  const starts = [firstBrace, firstBracket].filter((i) => i >= 0);
  if (starts.length) {
    const start = Math.min(...starts);
    const endChar = text[start] === "{" ? "}" : "]";
    const end = text.lastIndexOf(endChar);
    if (end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch (_) {}
    }
  }
  return text;
}

function quotesFromRaw(raw, count) {
  const parsed = parseProviderText(raw);
  let list = [];
  if (Array.isArray(parsed)) {
    list = parsed.map((item) => (typeof item === "string" ? item : item && (item.text || item.quote)));
  } else if (parsed && typeof parsed === "object") {
    const arr = parsed.quotes || parsed.variations || parsed.results || parsed.lines;
    if (Array.isArray(arr)) {
      list = arr.map((item) => (typeof item === "string" ? item : item && (item.text || item.quote)));
    }
  } else if (typeof parsed === "string") {
    list = parsed
      .split(/\n+/)
      .map((line) => line.replace(/^\s*["'“-]?\s*\d+[.)\-:]\s*/, "").trim())
      .filter((line) => line && !/^[\[{}\]"]+$/.test(line));
  }
  const seen = new Set();
  const cleaned = [];
  for (const item of list) {
    const q = sanitizeQuote(item);
    if (!q || q.length < 4) continue;
    const key = q.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(q);
    if (cleaned.length >= count) break;
  }
  return cleaned;
}

function replyFromRaw(raw) {
  const parsed = parseProviderText(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "";
  return cleanString(parsed.reply || parsed.message || parsed.note || "", 220);
}

/* ---------------- Providers (server-side keys only) ---------------- */

// Model IDs change/retire often (Gemini retires old models, Groq drops
// deprecated ones, OpenRouter free routes come and go). Each provider tries
// the configured env model first, then falls back through known-working
// models so a dead/overloaded default never breaks the whole endpoint.
const PROVIDER_MODELS = {
  gemini: [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.1-flash-lite-preview",
    "gemini-flash-lite-latest",
  ],
  groq: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"],
  openrouter: [
    "openrouter/auto",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    "recursive/flint-v1.1:free",
  ],
};

// Per-request timeout plus a per-provider deadline so a hung free route can
// never stall the whole endpoint (Vercel/Netlify have function time limits).
const PROVIDER_TIMEOUT_MS = 10000;
const PROVIDER_DEADLINE_MS = 16000;

function modelCandidates(envName, defaults) {
  const configured = (process.env[envName] || "").trim();
  const list = [];
  if (configured) list.push(configured);
  for (const model of defaults) {
    if (!list.includes(model)) list.push(model);
  }
  return list;
}

function fetchWithTimeout(url, options, timeoutMs) {
  const ms = Math.max(1000, Number(timeoutMs) || PROVIDER_TIMEOUT_MS);
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return fetch(url, Object.assign({}, options, { signal: AbortSignal.timeout(ms) }));
  }
  return fetch(url, options);
}

function makeHttpError(provider, model, status, detail) {
  const extra = detail ? ` (${detail})` : "";
  const err = new Error(`${provider} HTTP ${status}${extra}`);
  err.status = status;
  err.model = model;
  return err;
}

async function describeHttpError(res, provider, model) {
  let detail = "";
  try {
    if (typeof res.text === "function") {
      const raw = await res.text();
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          const msg = parsed && parsed.error && (parsed.error.message || parsed.error);
          detail = typeof msg === "string" ? msg : "";
        } catch (_) {
          detail = raw;
        }
      }
    }
  } catch (_) {}
  detail = String(detail || "").replace(/\s+/g, " ").trim().slice(0, 110);
  return makeHttpError(provider, model, res.status, detail);
}

// Try each candidate model for one provider. Returns the first usable result,
// otherwise throws a compact error listing what failed.
async function tryProviderModels(provider, envName, attempt, extract) {
  const candidates = modelCandidates(envName, PROVIDER_MODELS[provider] || []);
  const failures = [];
  const deadline = Date.now() + PROVIDER_DEADLINE_MS;
  for (const model of candidates) {
    const remaining = deadline - Date.now();
    if (remaining < 1200) {
      failures.push(`${provider}: time budget reached`);
      break;
    }
    const timeoutMs = Math.min(PROVIDER_TIMEOUT_MS, remaining);
    try {
      const res = await attempt(model, timeoutMs);
      if (!res.ok) {
        await describeHttpError(res, provider, model);
        failures.push(`${model}: HTTP ${res.status}`);
        // Auth/permission problems affect every model — stop early.
        if (res.status === 401 || res.status === 403) break;
        continue;
      }
      const data = await res.json();
      const text = extract(data);
      if (text && text.trim()) return { text, provider, model };
      failures.push(`${model}: empty response`);
    } catch (err) {
      const msg = (err && err.message) || String(err);
      failures.push(`${model}: ${msg}`);
      // A single slow/hung model shouldn't sink the provider; try the next one.
      const isTimeout = err && (err.name === "TimeoutError" || err.name === "AbortError");
      // Plain network errors (DNS/offline) are unlikely to be model-specific.
      if (!(err && err.status) && !isTimeout) break;
    }
  }
  const summary = failures.join("; ").slice(0, 220);
  throw new Error(`${provider} failed${summary ? ` (${summary})` : ""}`);
}

async function callGemini(systemPrompt, userPrompt, maxOutputTokens) {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  if (!key) return null;
  return tryProviderModels(
    "gemini",
    "GEMINI_MODEL",
    (model, timeoutMs) =>
      fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0.95,
              maxOutputTokens,
              responseMimeType: "application/json",
            },
          }),
        },
        timeoutMs
      ),
    (data) => data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || ""
  );
}

async function callGroq(systemPrompt, userPrompt, maxOutputTokens) {
  const key = (process.env.GROQ_API_KEY || "").trim();
  if (!key) return null;
  return tryProviderModels(
    "groq",
    "GROQ_MODEL",
    (model, timeoutMs) =>
      fetchWithTimeout(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
            temperature: 0.95,
            max_tokens: maxOutputTokens,
          }),
        },
        timeoutMs
      ),
    (data) => data?.choices?.[0]?.message?.content || ""
  );
}

async function callOpenRouter(systemPrompt, userPrompt, maxOutputTokens) {
  const key = (process.env.OPENROUTER_API_KEY || "").trim();
  if (!key) return null;
  return tryProviderModels(
    "openrouter",
    "OPENROUTER_MODEL",
    (model, timeoutMs) =>
      fetchWithTimeout(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
            temperature: 0.95,
            // Free reasoning routes spend tokens on hidden reasoning before
            // writing the JSON answer, so give OpenRouter extra headroom.
            max_tokens: Math.max(Number(maxOutputTokens) || 0, 2000),
          }),
        },
        timeoutMs
      ),
    (data) => data?.choices?.[0]?.message?.content || ""
  );
}

async function generateWithFallback(systemPrompt, userPrompt, maxOutputTokens) {
  const providers = [callGemini, callGroq, callOpenRouter];
  const errors = [];
  for (const fn of providers) {
    try {
      const result = await fn(systemPrompt, userPrompt, maxOutputTokens);
      if (result) return result;
    } catch (err) {
      errors.push(err.message || String(err));
    }
  }
  const hasAnyKey = Boolean(
    (process.env.GEMINI_API_KEY || "").trim() ||
      (process.env.GROQ_API_KEY || "").trim() ||
      (process.env.OPENROUTER_API_KEY || "").trim()
  );
  if (!hasAnyKey) {
    const err = new Error(
      "Add GEMINI_API_KEY or GROQ_API_KEY in Vercel/Netlify env vars to use AI features."
    );
    err.code = "NO_PROVIDER";
    throw err;
  }
  const err = new Error(errors.join(" | ") || "AI providers failed.");
  err.code = "PROVIDER_FAILED";
  throw err;
}

/* ---------------- Prompt builders ---------------- */

function personalityBlock(personalityId) {
  const p = PERSONALITIES[personalityId];
  if (!p) return "";
  return `\nWrite in the voice of "${p.name}": ${p.style}`;
}

function moodBlock(moods) {
  if (!moods.length) return "";
  const parts = moods.map((m) => MOODS[m]).filter(Boolean);
  return `\nEmotional mood mixture: ${parts.join("; ")}. Blend these moods naturally, do not list them.`;
}

function sanitizePersonality(value) {
  const id = cleanString(value, 40).toLowerCase();
  return PERSONALITIES[id] ? id : "";
}

function sanitizeMoods(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const item of value) {
    const id = cleanString(item, 30).toLowerCase();
    if (MOODS[id] && !out.includes(id)) out.push(id);
    if (out.length >= 4) break;
  }
  return out;
}

function clampCount(value, fallback = 4) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(6, Math.round(n)));
}

function buildGeneratePrompt({ personality, moods, topic, count, extra }) {
  const sys = `${SYSTEM_PROMPT}${personalityBlock(personality)}${moodBlock(moods)}`;
  const lines = [
    `Write ${count} original quote variations.`,
    topic
      ? `Topic / situation / instruction: ${topic}`
      : "Topic: open — pick a fresh, emotionally specific human moment.",
    extra ? `Extra direction: ${extra}` : "",
    "Each quote must be 1-2 sentences, under 220 characters, standalone (no numbering, no quotation marks around the quote, no hashtags, no links).",
    "Make the variations meaningfully different in angle or wording, all in the same voice and mood.",
    `Return ONLY JSON in this exact shape: {"quotes":["...","..."]}`,
  ].filter(Boolean);
  return { sys, user: lines.join("\n") };
}

function buildChatPrompt({ personality, moods, message, history, count }) {
  const sys = `${SYSTEM_PROMPT}${personalityBlock(personality)}${moodBlock(moods)}`;
  const historyLines = [];
  if (Array.isArray(history)) {
    for (const turn of history.slice(-6)) {
      if (!turn || typeof turn !== "object") continue;
      const role = turn.role === "assistant" ? "assistant" : "user";
      const content = cleanString(turn.content, 360);
      if (content) historyLines.push(`${role}: ${content}`);
    }
  }
  const lines = [
    historyLines.length ? `Conversation so far:\n${historyLines.join("\n")}` : "",
    `User's new message: ${message}`,
    "",
    `Respond like a thoughtful creative writing partner: one short conversational reply (max 24 words), then ${count} original quote variations that answer the user's request.`,
    "Each quote must be 1-2 sentences, under 220 characters, standalone (no numbering, no quotation marks, no hashtags, no links).",
    "Quotes must be original — never reproduce existing song lyrics or famous quotes verbatim.",
    `Return ONLY JSON in this exact shape: {"reply":"...","quotes":["...","..."]}`,
  ].filter((x) => x !== "");
  return { sys, user: lines.join("\n") };
}

function buildTransformPrompt({ operation, text, personality, moods, count }) {
  const rule = OPERATION_RULES[operation] || OPERATION_RULES.refine;
  const sys = `${SYSTEM_PROMPT}${personalityBlock(personality)}${moodBlock(moods)}`;
  const label = personality ? `Target style: ${PERSONALITIES[personality].name}.` : "Keep the original voice and point of view unless the operation asks otherwise.";
  const lines = [
    `Original quote: "${text}"`,
    `Task: ${rule}`,
    label,
    `Produce ${count} meaningfully different variations. Each 1-2 sentences, under 220 characters, no numbering, no surrounding quotes, no hashtags, no links.`,
    `Return ONLY JSON in this exact shape: {"quotes":["...","..."]}`,
  ];
  return { sys, user: lines.join("\n") };
}

/* ---------------- Handler ---------------- */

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
  if (!body || typeof body !== "object") body = {};

  const action = cleanString(body.action || "generate", 24).toLowerCase();
  const count = clampCount(body.count, action === "chat" ? 4 : 4);
  const personality = sanitizePersonality(body.personality);
  const moods = sanitizeMoods(body.moods);
  const topic = cleanString(body.topic || body.prompt || "", 500);
  const text = cleanString(body.text || "", 500);

  try {
    if (action === "generate") {
      if (!topic && !personality && !moods.length) {
        return res.status(400).json({ error: "Pick a mood, a personality, or add a topic first." });
      }
      const { sys, user } = buildGeneratePrompt({
        personality,
        moods,
        topic,
        count,
        extra: cleanString(body.extra || "", 300),
      });
      const result = await generateWithFallback(sys, user, 900);
      const quotes = quotesFromRaw(result.text, count);
      if (!quotes.length) return res.status(502).json({ error: "The AI returned no usable quotes. Try again." });
      return res.status(200).json({
        action,
        personality,
        moods,
        provider: result.provider,
        model: result.model || "",
        quotes: quotes.map((q) => ({ text: q, provider: result.provider })),
      });
    }

    if (action === "chat") {
      const message = cleanString(body.message || "", 600);
      if (!message) return res.status(400).json({ error: "Write a thought, feeling, or situation first." });
      const { sys, user } = buildChatPrompt({
        personality,
        moods,
        message,
        history: body.history,
        count,
      });
      const result = await generateWithFallback(sys, user, 900);
      const quotes = quotesFromRaw(result.text, count);
      if (!quotes.length) return res.status(502).json({ error: "The AI returned no usable quotes. Try again." });
      return res.status(200).json({
        action,
        personality,
        moods,
        provider: result.provider,
        model: result.model || "",
        reply: replyFromRaw(result.text) || "Here are a few directions:",
        quotes: quotes.map((q) => ({ text: q, provider: result.provider })),
      });
    }

    if (action === "transform") {
      const operation = cleanString(body.operation || "refine", 20).toLowerCase();
      if (!OPERATION_RULES[operation]) {
        return res.status(400).json({ error: "Unknown transform operation." });
      }
      if (!text) return res.status(400).json({ error: "No quote text provided." });
      const { sys, user } = buildTransformPrompt({
        operation,
        text,
        personality,
        moods,
        count: operation === "shorten" ? Math.min(count, 4) : count,
      });
      const result = await generateWithFallback(sys, user, 900);
      const quotes = quotesFromRaw(result.text, count);
      if (!quotes.length) return res.status(502).json({ error: "The AI returned no usable quotes. Try again." });
      return res.status(200).json({
        action,
        operation,
        personality,
        provider: result.provider,
        model: result.model || "",
        quotes: quotes.map((q) => ({ text: q, provider: result.provider })),
      });
    }

    return res.status(400).json({ error: "Unknown action." });
  } catch (err) {
    if (err && err.code === "NO_PROVIDER") {
      return res.status(503).json({ error: err.message });
    }
    return res.status(502).json({ error: (err && err.message) || "AI request failed." });
  }
};

module.exports.PERSONALITIES = PERSONALITIES;
module.exports.MOODS = MOODS;
