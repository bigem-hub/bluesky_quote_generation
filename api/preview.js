const { isRequestAuthenticated } = require("./_lib");

const SYSTEM_PROMPT = `You create short, relatable, emotionally resonant one-liners and quotes like authentic X (Twitter) / Bluesky posts.
Casual, natural, punchy, emotionally honest, occasionally lowercase or darkly funny. Never cliché, never corporate motivational fluff.
Output ONLY ONE standalone post text (no quotes around it, no hashtags, no links, max 1 emoji, 1 or 2 sentences, strictly under 140 characters).`;

const PROVIDER_MODELS = {
  gemini: [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.1-flash-lite-preview",
    "gemini-flash-lite-latest",
  ],
  groq: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"],
};

function modelCandidates(envName, defaults) {
  const configured = (process.env[envName] || "").trim();
  const list = [];
  if (configured) list.push(configured);
  for (const model of defaults) {
    if (!list.includes(model)) list.push(model);
  }
  return list;
}

function fetchWithTimeout(url, options) {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return fetch(url, Object.assign({}, options, { signal: AbortSignal.timeout(25000) }));
  }
  return fetch(url, options);
}

function stripWrapper(text) {
  return String(text || "").trim().replace(/^["'“]|["'”]$/g, "").trim();
}

async function callGemini(prompt) {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  if (!key) return null;
  const failures = [];
  for (const model of modelCandidates("GEMINI_MODEL", PROVIDER_MODELS.gemini)) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
      const res = await fetchWithTimeout(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 1.0, maxOutputTokens: 100 },
        }),
      });
      if (!res.ok) {
        failures.push(`${model}: HTTP ${res.status}`);
        if (res.status === 401 || res.status === 403) break;
        continue;
      }
      const data = await res.json();
      const text = stripWrapper(data?.candidates?.[0]?.content?.parts?.[0]?.text || "");
      if (text) return { text, provider: "gemini" };
      failures.push(`${model}: empty response`);
    } catch (err) {
      failures.push(`${model}: ${(err && err.message) || err}`);
      const isTimeout = err && (err.name === "TimeoutError" || err.name === "AbortError");
      if (!isTimeout) break;
    }
  }
  throw new Error(`Gemini failed (${failures.join("; ").slice(0, 180)})`);
}

async function callGroq(prompt) {
  const key = (process.env.GROQ_API_KEY || "").trim();
  if (!key) return null;
  const failures = [];
  for (const model of modelCandidates("GROQ_MODEL", PROVIDER_MODELS.groq)) {
    try {
      const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: prompt },
          ],
          temperature: 1.0,
          max_tokens: 100,
        }),
      });
      if (!res.ok) {
        failures.push(`${model}: HTTP ${res.status}`);
        if (res.status === 401 || res.status === 403) break;
        continue;
      }
      const data = await res.json();
      const text = stripWrapper(data?.choices?.[0]?.message?.content || "");
      if (text) return { text, provider: "groq" };
      failures.push(`${model}: empty response`);
    } catch (err) {
      failures.push(`${model}: ${(err && err.message) || err}`);
      const isTimeout = err && (err.name === "TimeoutError" || err.name === "AbortError");
      if (!isTimeout) break;
    }
  }
  throw new Error(`Groq failed (${failures.join("; ").slice(0, 180)})`);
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

  const mode = String(body?.mode || "random").trim();
  const theme = String(body?.selected_theme || "life").trim() || "life";
  const customPrompt = String(body?.custom_prompt || "").trim().slice(0, 600);

  let prompt = `Write one original post clearly about "${theme}". Under 140 characters.`;
  if (mode === "prompt" && customPrompt) {
    prompt = `User instruction:\n${customPrompt}\n\nWrite one standalone post following this. Under 140 characters.`;
  } else if (customPrompt) {
    prompt += `\nAdditional direction: ${customPrompt}`;
  }

  const errors = [];
  for (const fn of [callGemini, callGroq]) {
    try {
      const result = await fn(prompt);
      if (result) return res.status(200).json(result);
    } catch (err) {
      errors.push(err.message);
    }
  }

  if (!process.env.GEMINI_API_KEY && !process.env.GROQ_API_KEY) {
    return res.status(503).json({
      error: "Add GEMINI_API_KEY or GROQ_API_KEY in Vercel/Netlify env vars to preview drafts.",
    });
  }

  return res.status(502).json({ error: errors.join(" | ") || "Preview failed." });
};
