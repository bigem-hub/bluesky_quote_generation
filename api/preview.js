const { isRequestAuthenticated } = require("./_lib");

const SYSTEM_PROMPT = `You create short, relatable, emotionally resonant one-liners and quotes like authentic X (Twitter) / Bluesky posts.
Casual, natural, punchy, emotionally honest, occasionally lowercase or darkly funny. Never cliché, never corporate motivational fluff.
Output ONLY ONE standalone post text (no quotes around it, no hashtags, no links, max 1 emoji, 1 or 2 sentences, strictly under 140 characters).`;

async function callGemini(prompt) {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  if (!key) return null;
  const model = (process.env.GEMINI_MODEL || "").trim() || "gemini-3.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 1.0, maxOutputTokens: 100 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  return text.trim().replace(/^["'“]|["'”]$/g, "").trim() ? { text: text.trim().replace(/^["'“]|["'”]$/g, "").trim(), provider: "gemini" } : null;
}

async function callGroq(prompt) {
  const key = (process.env.GROQ_API_KEY || "").trim();
  if (!key) return null;
  const model = (process.env.GROQ_MODEL || "").trim() || "llama-3.3-70b-versatile";
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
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
  if (!res.ok) throw new Error(`Groq HTTP ${res.status}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || "";
  return text.trim().replace(/^["'“]|["'”]$/g, "").trim() ? { text: text.trim().replace(/^["'“]|["'”]$/g, "").trim(), provider: "groq" } : null;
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
