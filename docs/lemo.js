/* ==========================================================================
   LemoQuote 2.0 — additive studio layer
   Loaded BEFORE the existing dashboard script. It registers window.lemoBoot,
   which the dashboard calls instead of checkSession(). Existing functions,
   timers, watchdog, auth, API endpoints and localStorage keys are untouched;
   this layer only wraps showApp/applyLatestAndCount to hook in.
   ========================================================================== */
(function () {
  "use strict";

  /* ------------------------------ Constants ------------------------------ */
  const LS = {
    drafts: "lemo_drafts_v1",
    generated: "lemo_generated_archive_v1",
    settings: "lemo_settings_v1",
    chat: "lemo_chat_v1",
    challenge: "lemo_daily_challenge_v1",
    designs: "lemo_designs_v1",
    designCurrent: "lemo_design_current_v1",
    duel: "lemo_duel_v1",
    archiveFull: "lemo_archive_cache_v1",
  };

  const PERSONALITIES = [
    { id: "philosopher", name: "The Philosopher", icon: "🦉", accent: "#a78bfa", tag: "Existence, paradoxes, quiet depth" },
    { id: "heartbroken-poet", name: "The Heartbroken Poet", icon: "🥀", accent: "#fb7185", tag: "Lyrical, aching, unsent messages" },
    { id: "midnight-thinker", name: "The Midnight Thinker", icon: "🌙", accent: "#93c5fd", tag: "2am honesty, sudden clarity" },
    { id: "stoic", name: "The Stoic", icon: "🏛️", accent: "#94a3b8", tag: "Calm, grounded, no self-pity" },
    { id: "cynic", name: "The Cynic", icon: "🗡️", accent: "#fbbf24", tag: "Dry, sharp, unsentimental" },
    { id: "romantic", name: "The Romantic", icon: "🌹", accent: "#f472b6", tag: "Warm, devoted, small wonders" },
    { id: "overthinker", name: "The Overthinker", icon: "🌀", accent: "#60a5fa", tag: "Loops, tangents, anxious humor" },
    { id: "brutally-honest", name: "The Brutally Honest One", icon: "⚡", accent: "#f97316", tag: "Blunt, concise, cuts through" },
  ];

  const MOODS = [
    { id: "nostalgic", name: "Nostalgic", icon: "🕰️", color: "#fbbf24" },
    { id: "heartbroken", name: "Heartbroken", icon: "💔", color: "#fb7185" },
    { id: "peaceful", name: "Peaceful", icon: "🕊️", color: "#6ee7b7" },
    { id: "motivated", name: "Motivated", icon: "🔥", color: "#f97316" },
    { id: "lonely", name: "Lonely", icon: "🌫️", color: "#93c5fd" },
    { id: "ambitious", name: "Ambitious", icon: "🏔️", color: "#facc15" },
    { id: "empty", name: "Empty", icon: "🫥", color: "#94a3b8" },
    { id: "hopeful", name: "Hopeful", icon: "🌱", color: "#34d399" },
    { id: "angry", name: "Angry", icon: "⚡", color: "#ef4444" },
    { id: "romantic", name: "Romantic", icon: "🌹", color: "#f472b6" },
    { id: "confused", name: "Confused", icon: "🌀", color: "#a78bfa" },
    { id: "overthinking", name: "Overthinking", icon: "🔁", color: "#60a5fa" },
  ];

  const FONTS = [
    { id: "serif", label: "Instrument Serif", css: "'Instrument Serif', Georgia, serif" },
    { id: "inter", label: "Inter", css: "'Inter', -apple-system, sans-serif" },
    { id: "mono", label: "JetBrains Mono", css: "'JetBrains Mono', Consolas, monospace" },
    { id: "georgia", label: "Georgia", css: "Georgia, 'Times New Roman', serif" },
    { id: "impact", label: "Impact", css: "Impact, 'Arial Black', sans-serif" },
    { id: "palatino", label: "Palatino", css: "'Palatino Linotype', Palatino, serif" },
  ];

  const NAV = [
    { id: "home", label: "Home", icon: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" },
    { id: "create", label: "Create", icon: "M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" },
    { id: "chat", label: "AI Studio", icon: "M21 12a8 8 0 0 1-8 8H6l-4 2 1.5-5A8 8 0 1 1 21 12z" },
    { id: "designer", label: "Designer Studio", icon: "M4 20h4l11-11-4-4L4 16zM14 5l4 4" },
    { id: "universe", label: "Quote Universe", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" },
    { id: "explore", label: "Explore", icon: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM16 8l-2.5 5.5L8 16l2.5-5.5z" },
    { id: "analytics", label: "Analytics", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
    { id: "archive", label: "Archive", icon: "M3 5h18v4H3zM5 9v11h14V9M9 13h6" },
    { id: "settings", label: "Settings", icon: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" },
  ];

  /* ------------------------------ Helpers ------------------------------ */
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const readLS = (k, d) => {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : d;
    } catch (_) {
      return d;
    }
  };
  const writeLS = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch (_) {
      return false;
    }
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const nowISO = () => new Date().toISOString();

  function toast(msg) {
    if (typeof window.showToast === "function") window.showToast(msg);
  }
  async function copy(text, btn) {
    if (!text) return;
    if (typeof window.copyTextWithFeedback === "function" && btn) {
      try {
        await window.copyTextWithFeedback(text, btn);
        return;
      } catch (_) {}
    }
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied to clipboard");
    } catch (_) {
      toast("Copy failed");
    }
  }
  function downloadBlob(blob, filename) {
    const a = document.createElement("a");
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function safeJson(str) {
    try {
      return JSON.parse(str);
    } catch (_) {
      return null;
    }
  }
  function icon(path, size) {
    const s = size || 14;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"/></svg>';
  }

  /* ------------------------------ State ------------------------------ */
  const settings = Object.assign(
    { defaultPersonality: "", defaultMoods: [] },
    readLS(LS.settings, {})
  );

  const state = {
    initialized: false,
    view: "home",
    total: 0,
    latest: null,
    recent: [],
    archive: [],
    archiveLoaded: false,
    archiveLoading: false,
    create: {
      personality: settings.defaultPersonality || "",
      moods: Array.isArray(settings.defaultMoods) ? settings.defaultMoods.slice() : [],
      topic: "",
      results: [],
      busy: false,
      lastProvider: "",
      error: "",
    },
    chat: {
      personality: settings.defaultPersonality || "",
      moods: [],
      messages: readLS(LS.chat, []),
      busy: false,
      pending: null,
    },
    design: {
      state: null,
      undo: [],
      redo: [],
      img: null,
      drawing: false,
      drag: null,
      name: "",
    },
    universe: {
      selected: null,
      clusterFilter: null,
      layout: [],
      edges: [],
      zoom: 1,
      panX: 0,
      panY: 0,
      hover: null,
      drag: null,
      tooltip: null,
      raf: 0,
      t0: 0,
    },
    explore: {
      tab: "roulette",
      roulette: null,
      rouletteSeen: [],
      duel: readLS(LS.duel, { a: null, b: null, votes: {}, history: [] }),
      remixText: "",
      remixPersonality: "",
      remixResults: [],
      remixBusy: false,
      remixError: "",
      origText: "",
      origResult: null,
      voiceSupported: false,
      voiceListening: false,
      voiceTranscript: "",
      voiceResults: [],
      voiceBusy: false,
      voiceError: "",
      challengeDone: {},
    },
    arch: {
      query: "",
      from: "",
      to: "",
      theme: "",
      media: "all",
      visible: 24,
      expanded: {},
    },
    analytics: {
      period: 14,
    },
  };

  function saveSettings() {
    settings.defaultPersonality = state.create.personality || "";
    settings.defaultMoods = state.create.moods.slice();
    writeLS(LS.settings, settings);
  }

  /* ------------------------------ Data store ------------------------------ */
  const DRAFTS = {
    all: () => readLS(LS.drafts, []),
    save(arr) {
      writeLS(LS.drafts, arr.slice(0, 300));
    },
    add(text, meta) {
      const t = String(text || "").trim();
      if (!t) return null;
      const arr = DRAFTS.all();
      if (arr.some((d) => d.text.trim().toLowerCase() === t.toLowerCase())) {
        toast("Already in drafts");
        return arr.find((d) => d.text.trim().toLowerCase() === t.toLowerCase());
      }
      const item = {
        id: uid(),
        text: t,
        meta: meta || {},
        createdAt: nowISO(),
        updatedAt: nowISO(),
        versions: [{ text: t, at: nowISO() }],
      };
      arr.unshift(item);
      DRAFTS.save(arr);
      return item;
    },
    remove(id) {
      DRAFTS.save(DRAFTS.all().filter((d) => d.id !== id));
    },
    update(id, text) {
      const arr = DRAFTS.all();
      const item = arr.find((d) => d.id === id);
      if (!item) return null;
      const t = String(text || "").trim();
      if (!t || t === item.text) return item;
      item.text = t;
      item.updatedAt = nowISO();
      item.versions = (item.versions || []).concat([{ text: t, at: nowISO() }]).slice(-12);
      DRAFTS.save(arr);
      return item;
    },
  };

  const GENERATED = {
    all: () => readLS(LS.generated, []),
    addMany(list, meta) {
      const arr = GENERATED.all();
      const seen = new Set(arr.map((x) => String(x.text || "").toLowerCase()));
      let added = 0;
      (list || []).forEach((text) => {
        const t = String(text || "").trim();
        if (!t) return;
        arr.unshift({
          id: uid(),
          text: t,
          meta: meta || {},
          createdAt: nowISO(),
          versions: [{ text: t, at: nowISO() }],
        });
        seen.add(t.toLowerCase());
        added += 1;
      });
      writeLS(LS.generated, arr.slice(0, 500));
      return added;
    },
  };

  function normalizePost(p) {
    if (!p || typeof p !== "object") return null;
    const quote = String(p.quote || "").trim();
    if (!quote) return null;
    const ts = p.timestamp ? Date.parse(p.timestamp) : NaN;
    return {
      quote,
      theme: String(p.theme || p.last_theme || "quote"),
      source: String(p.source || ""),
      image_source: p.image_source || "",
      posted_to: Array.isArray(p.posted_to) ? p.posted_to : [],
      timestamp: Number.isNaN(ts) ? null : new Date(ts).toISOString(),
      ts: Number.isNaN(ts) ? 0 : ts,
    };
  }

  function mergedArchive() {
    const map = new Map();
    const add = (p) => {
      const n = normalizePost(p);
      if (!n) return;
      const key = n.quote.toLowerCase() + "|" + (n.timestamp || "");
      if (!map.has(key)) map.set(key, n);
    };
    state.archive.forEach(add);
    state.recent.forEach(add);
    return Array.from(map.values()).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  }

  function allQuotePool() {
    const pool = mergedArchive().map((p) => ({ text: p.quote, meta: { theme: p.theme, source: p.source, ts: p.ts } }));
    const seen = new Set(pool.map((x) => x.text.toLowerCase()));
    DRAFTS.all().forEach((d) => {
      if (!seen.has(d.text.toLowerCase())) {
        pool.push({ text: d.text, meta: { theme: (d.meta && d.meta.personality) || "draft", source: "draft", ts: Date.parse(d.createdAt) || 0 } });
      }
    });
    GENERATED.all().forEach((g) => {
      if (!seen.has(g.text.toLowerCase())) {
        pool.push({ text: g.text, meta: { theme: (g.meta && g.meta.personality) || "generated", source: "generated", ts: Date.parse(g.createdAt) || 0 } });
      }
    });
    return pool;
  }

  async function ensureArchive(force) {
    if (state.archiveLoaded && !force) return state.archive;
    if (state.archiveLoading) return state.archive;
    state.archiveLoading = true;
    const sources = [
      "./posted.json",
      "https://raw.githubusercontent.com/bigem-hub/bluesky_quote_generation/main/posted.json",
    ];
    let best = null;
    await Promise.all(
      sources.map(async (url) => {
        try {
          const res = await fetch(url + (url.includes("?") ? "&" : "?") + "t=" + Date.now(), { cache: "no-store" });
          if (!res.ok) return;
          const data = await res.json();
          if (!Array.isArray(data)) return;
          const items = data.map(normalizePost).filter(Boolean);
          if (!best || items.length > best.length) best = items;
        } catch (_) {}
      })
    );
    if (!best || !best.length) {
      const cached = readLS(LS.archiveFull, null);
      if (Array.isArray(cached) && cached.length) best = cached;
    }
    if (best && best.length) {
      state.archive = best;
      state.archiveLoaded = true;
      writeLS(LS.archiveFull, best.slice(-400));
      buildUniverse();
    }
    state.archiveLoading = false;
    return state.archive;
  }

  /* ------------------------------ AI bridge ------------------------------ */
  async function lemoAI(payload) {
    let res;
    try {
      res = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (_) {
      throw new Error("Could not reach the AI endpoint. Check your connection.");
    }
    let data = {};
    try {
      data = await res.json();
    } catch (_) {}
    if (!res.ok) {
      if (res.status === 401) throw new Error("Session expired. Lock and sign in again.");
      throw new Error(data.error || "AI request failed (" + res.status + ").");
    }
    if (!data || !Array.isArray(data.quotes)) throw new Error("The AI endpoint returned an unexpected response.");
    return data;
  }

  /* ------------------------------ Boot + shell injection ------------------------------ */
  let els = {};
  let onViewHooks = {};

  function navHtml() {
    return NAV.map(
      (n) =>
        '<button type="button" class="lq-nav-btn" data-lq-nav="' +
        n.id +
        '" title="' +
        esc(n.label) +
        '">' +
        icon(n.icon) +
        "<span>" +
        esc(n.label) +
        "</span></button>"
    ).join("");
  }

  function buildViewShell() {
    return (
      '<section class="lq-view" data-lq-view="home">' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow">LemoQuote 2.0</span><h1>Studio shelf</h1><p>Your generator, designer and exploration tools — the live bot dashboard above is untouched.</p></div>' +
      '    <div class="lq-head-actions"><button type="button" class="lq-btn lq-btn-primary" data-lq-nav="create">New quote</button><button type="button" class="lq-btn" data-lq-nav="designer">Open Designer</button></div></div>' +
      '  <div class="lq-grid-2">' +
      '    <div class="lq-panel"><div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Quick start</span><span class="lq-panel-sub" id="lqHomeCounts">—</span></div>' +
      '      <div class="lq-chip-row">' +
      '        <button type="button" class="lq-chip" data-lq-nav="create">🎭 Mood generator</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="chat">💬 AI quote chat</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="designer">🎨 Designer Studio</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="universe">🌌 Quote Universe</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="explore">🎲 Explore tools</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="analytics">📈 Analytics</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="archive">🕰️ Time Machine</button>' +
      "      </div>" +
      '      <div class="lq-empty" id="lqHomeTip">Pick a mood and a personality in Create, or ask the AI quote chat for something specific.</div>' +
      "    </div>" +
      '    <div class="lq-panel"><div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Drafts</span><span class="lq-panel-sub" id="lqHomeDraftCount">0 saved</span></div>' +
      '      <div class="lq-drafts" id="lqHomeDrafts"></div>' +
      "    </div>" +
      "  </div>" +
      "</section>" +
      '<section class="lq-view" data-lq-view="create" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow">Create</span><h1>Mood generator</h1><p>Choose one or more emotions, pick a personality, and generate original quotes in that voice. Switching personality never clears your prompt or results.</p></div></div>' +
      '  <div class="lq-split">' +
      '    <div class="lq-panel">' +
      '      <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Mood mix</span><span class="lq-panel-sub" id="lqMoodSelectedCount">0 selected</span></div>' +
      '      <div class="lq-mood-grid" id="lqMoodGrid"></div>' +
      '      <div class="lq-field"><label class="lq-label" for="lqCreateTopic">Topic, situation or direction (optional)</label>' +
      '        <textarea id="lqCreateTopic" class="lq-textarea" maxlength="500" placeholder="e.g. missing someone you know you will never meet again…"></textarea></div>' +
      '      <div class="lq-field-inline">' +
      '        <div class="lq-field"><label class="lq-label" for="lqCreateCount">Variations</label><select id="lqCreateCount" class="lq-select"><option value="2">2</option><option value="4" selected>4</option><option value="6">6</option></select></div>' +
      '        <div class="lq-field" style="flex:2 1 200px;"><span class="lq-label">Quick topics</span><div class="lq-chip-row" style="margin-top:6px;">' +
      '          <button type="button" class="lq-chip" data-lq-topic="missing someone I will never see again">Missing someone</button>' +
      '          <button type="button" class="lq-chip" data-lq-topic="a quiet Sunday evening alone">Quiet Sunday</button>' +
      '          <button type="button" class="lq-chip" data-lq-topic="starting over after a bad year">Starting over</button>' +
      '          <button type="button" class="lq-chip" data-lq-topic="the gap between who I am and who I pretend to be">Impostor feeling</button>' +
      "        </div></div>" +
      "      </div>" +
      '      <div class="lq-actions"><button type="button" class="lq-btn lq-btn-primary" id="lqCreateGenerate">Generate quotes</button>' +
      '        <button type="button" class="lq-btn" id="lqCreateClear">Clear moods</button>' +
      '        <span class="lq-status" id="lqCreateStatus"></span></div>' +
      "    </div>" +
      '    <div class="lq-panel">' +
      '      <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Personality engine</span><span class="lq-panel-sub" id="lqCreatePersonaNote">No personality — neutral voice</span></div>' +
      '      <div class="lq-persona-grid" id="lqCreatePersonas"></div>' +
      '      <div class="lq-note">Each personality changes tone, vocabulary and emotional depth. Pick again anytime — your prompt and generated quotes stay exactly where they are.</div>' +
      "    </div>" +
      "  </div>" +
      '  <div class="lq-panel">' +
      '    <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Generated variations</span><span class="lq-panel-sub" id="lqCreateProvider"></span></div>' +
      '    <div class="lq-quote-list" id="lqCreateResults"><div class="lq-empty">Your generated variations will appear here. Each one can be refined, shortened, expanded, sent to the Designer Studio, or saved to drafts.</div></div>' +
      "  </div>" +
      "</section>" +
      "<!--LQ_VIEWS-->"
    );
  }

  function markHomeBlocks(shell) {
    const keep = new Set([els.nav, els.viewRoot, els.footer]);
    Array.from(shell.children).forEach((child) => {
      if (keep.has(child)) return;
      if (child.classList.contains("header")) return;
      if (child.classList.contains("fun-bar")) return;
      if (child.classList.contains("lq-home-block")) return;
      child.classList.add("lq-home-block");
    });
  }

  function injectShell() {
    const shell = $("appShell");
    if (!shell) return false;
    const header = shell.querySelector(".header");
    const footer = shell.querySelector(".footer");
    const funBar = shell.querySelector(".fun-bar");
    els.footer = footer;

    const nav = document.createElement("nav");
    nav.className = "lq-nav";
    nav.id = "lqNav";
    nav.setAttribute("aria-label", "LemoQuote sections");
    nav.innerHTML = navHtml();
    if (funBar && funBar.nextSibling) shell.insertBefore(nav, funBar.nextSibling);
    else if (header && header.nextSibling) shell.insertBefore(nav, header.nextSibling);
    else shell.insertBefore(nav, shell.firstChild);
    els.nav = nav;

    const viewRoot = document.createElement("div");
    viewRoot.id = "lqViews";
    viewRoot.className = "lq-views";
    viewRoot.innerHTML = buildViewShell() + viewsRemainingA() + viewsRemainingB();
    if (footer) shell.insertBefore(viewRoot, footer);
    else shell.appendChild(viewRoot);
    els.viewRoot = viewRoot;

    markHomeBlocks(shell);

    nav.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lq-nav]");
      if (btn) setView(btn.dataset.lqNav);
    });
    viewRoot.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lq-nav]");
      if (btn) setView(btn.dataset.lqNav);
    });

    window.addEventListener("hashchange", () => {
      const v = (location.hash || "").replace(/^#\/?/, "");
      if (NAV.some((n) => n.id === v) && v !== state.view) setView(v, true);
    });

    // Additive manual entries in the existing Guide modal.
    const guide = $("guideContent");
    if (guide && !$("lqGuideGroup")) {
      const group = document.createElement("div");
      group.className = "guide-group";
      group.id = "lqGuideGroup";
      group.innerHTML =
        '<div class="guide-group-title">LemoQuote 2.0 Studio</div>' +
        '<div class="guide-row"><span class="guide-key">Nav bar</span><span>Switch between Home, Create, AI Studio, Designer Studio, Quote Universe, Explore, Analytics, Archive and Settings. Home keeps every original dashboard card.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Create</span><span>Pick multiple moods and an AI personality to generate quote variations. Personality switches never clear your prompt or results.</span></div>' +
        '<div class="guide-row"><span class="guide-key">AI Studio</span><span>Chat naturally about a feeling or situation. Refine, shorten, expand, change tone, regenerate, save to drafts or send to the Designer.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Designer Studio</span><span>Visual quote editor with fonts, sizing, gradients, images, drag positioning, shadows, watermarks, templates, 1:1 / 9:16 / 16:9, undo/redo and PNG export.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Quote Universe</span><span>Interactive clustered map of quotes. Drag to pan, scroll to zoom, click a node to see its details and similar quotes.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Explore</span><span>Roulette, Daily Challenge, Quote vs Quote, Hall of Fame, Quote DNA, Remix, Originality Checker and Voice-to-Quote.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Analytics</span><span>Charts built only from real data available here: published archive, posting frequency, categories and your local favourites/votes.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Archive</span><span>Searchable chronological Time Machine with date, theme and media filters, plus publication details.</span></div>';
      guide.appendChild(group);
    }
    return true;
  }

  function setView(view, fromHash) {
    if (!NAV.some((n) => n.id === view)) view = "home";
    state.view = view;
    document.body.dataset.lemoView = view;
    const navBtns = els.nav ? els.nav.querySelectorAll("[data-lq-nav]") : [];
    navBtns.forEach((b) => b.classList.toggle("active", b.dataset.lqNav === view));
    if (els.viewRoot) {
      els.viewRoot.querySelectorAll("[data-lq-view]").forEach((sec) => {
        sec.hidden = sec.dataset.lqView !== view;
      });
    }
    if (!fromHash) {
      const target = "#/" + view;
      if (location.hash !== target) {
        try {
          history.replaceState(null, "", target);
        } catch (_) {
          location.hash = target;
        }
      }
    }
    if (onViewHooks[view]) {
      try {
        onViewHooks[view]();
      } catch (err) {
        console.error("[lemo] view hook failed:", err);
      }
    }
  }

  function viewsRemainingA() {
    return (
      '<section class="lq-view" data-lq-view="chat" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow">AI Studio</span><h1>AI quote chat</h1><p>Describe an emotion, situation or half-formed thought in plain language. The assistant replies and returns original variations you can refine, shorten, expand, change tone, save or design.</p></div>' +
      '    <div class="lq-head-actions"><button type="button" class="lq-btn" id="lqChatClear">New conversation</button></div></div>' +
      '  <div class="lq-split">' +
      '    <div class="lq-panel lq-chat-panel">' +
      '      <div class="lq-chat-top"><span class="lq-panel-title"><span class="lq-dot"></span>Conversation</span><span class="lq-panel-sub" id="lqChatProvider"></span></div>' +
      '      <div class="lq-chat-log" id="lqChatLog"></div>' +
      '      <div class="lq-chat-composer">' +
      '        <textarea id="lqChatInput" class="lq-textarea" maxlength="600" placeholder="Write something about missing someone you know you will never meet again…" aria-label="Message for AI quote chat"></textarea>' +
      '        <div class="lq-suggestions">' +
      '          <button type="button" class="lq-suggestion" data-lq-suggest="Write something about missing someone you know you will never meet again.">Missing someone</button>' +
      '          <button type="button" class="lq-suggestion" data-lq-suggest="I feel like I am doing fine on paper but hollow when I am alone.">Hollow but fine</button>' +
      '          <button type="button" class="lq-suggestion" data-lq-suggest="A funny but honest line about pretending to be an adult.">Fake adulting</button>' +
      '          <button type="button" class="lq-suggestion" data-lq-suggest="Something gentle about starting over without punishing yourself.">Gentle restart</button>' +
      "        </div>" +
      '        <div class="lq-chat-composer-row">' +
      '          <div class="lq-voice-row"><button type="button" class="lq-btn lq-btn-sm lq-mic-btn" id="lqChatMic" title="Dictate a thought">🎙 Voice</button><span class="lq-status" id="lqChatStatus">Enter to send · Shift+Enter for a new line</span></div>' +
      '          <button type="button" class="lq-btn lq-btn-primary" id="lqChatSend">Generate</button>' +
      "        </div>" +
      "      </div>" +
      "    </div>" +
      '    <div class="lq-panel">' +
      '      <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Voice settings</span><span class="lq-panel-sub" id="lqChatPersonaNote">Neutral voice</span></div>' +
      '      <div class="lq-persona-grid" id="lqChatPersonas"></div>' +
      '      <div class="lq-chip-row" id="lqChatMoods"></div>' +
      '      <div class="lq-note">Voice settings apply to your next message and are remembered for the conversation. They do not erase chat history.</div>' +
      "    </div>" +
      "  </div>" +
      "</section>" +
      '<section class="lq-view" data-lq-view="designer" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow">Designer Studio</span><h1>Visual quote editor</h1><p>Typography, gradients, images, text placement, shadows, watermark and export — with live preview, undo/redo and saved designs.</p></div>' +
      '    <div class="lq-head-actions">' +
      '      <button type="button" class="lq-btn lq-btn-sm" id="lqDesignUndo" title="Undo">↶ Undo</button>' +
      '      <button type="button" class="lq-btn lq-btn-sm" id="lqDesignRedo" title="Redo">↷ Redo</button>' +
      '      <button type="button" class="lq-btn lq-btn-accent" id="lqDesignExport">Export PNG</button>' +
      "    </div></div>" +
      '  <div class="lq-designer-grid">' +
      '    <div class="lq-panel lq-stage-panel">' +
      '      <div class="lq-canvas-wrap" id="lqCanvasWrap"><canvas id="lqDesignCanvas" width="1080" height="1080" aria-label="Quote card preview"></canvas><span class="lq-canvas-hint">Drag the quote to position it</span></div>' +
      '      <div class="lq-designer-toolbar">' +
      '        <div class="lq-seg" id="lqRatioSeg" role="group" aria-label="Aspect ratio"><button type="button" data-ratio="1:1" class="active">1:1</button><button type="button" data-ratio="9:16">9:16</button><button type="button" data-ratio="16:9">16:9</button></div>' +
      '        <span class="lq-status" id="lqDesignDims">1080 × 1080</span>' +
      "      </div>" +
      '      <div class="lq-field"><label class="lq-label" for="lqDesignQuote">Quote text</label><textarea id="lqDesignQuote" class="lq-textarea" maxlength="420"></textarea></div>' +
      '      <div class="lq-field"><span class="lq-label">Templates</span><div class="lq-template-row" id="lqTemplateRow"></div></div>' +
      '      <div class="lq-field-inline">' +
      '        <div class="lq-field" style="flex:2 1 180px;"><label class="lq-label" for="lqDesignName">Design name</label><input type="text" id="lqDesignName" class="lq-input" maxlength="60" placeholder="e.g. Rainy window card" /></div>' +
      '        <button type="button" class="lq-btn" id="lqDesignSave">Save design</button>' +
      "      </div>" +
      '      <div class="lq-saved-designs" id="lqDesignsList"></div>' +
      "    </div>" +
      '    <div class="lq-panel lq-designer-controls">' +
      '      <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Typography</span></div>' +
      '      <div class="lq-control-grid">' +
      '        <div class="lq-field full"><label class="lq-label" for="lqFontSelect">Font</label><select id="lqFontSelect" class="lq-select"></select></div>' +
      '        <div class="lq-field"><label class="lq-label" for="lqWeight">Weight</label><select id="lqWeight" class="lq-select"><option value="300">Light</option><option value="400">Regular</option><option value="500">Medium</option><option value="600">Semibold</option><option value="700">Bold</option></select></div>' +
      '        <div class="lq-field"><span class="lq-label">Alignment</span><div class="lq-align-group lq-seg" id="lqAlignSeg"><button type="button" data-align="left">Left</button><button type="button" data-align="center">Center</button><button type="button" data-align="right">Right</button></div></div>' +
      '        <div class="lq-field full"><label class="lq-label" for="lqFontSize">Font size</label><div class="lq-control-row"><input type="range" id="lqFontSize" class="lq-range" min="28" max="120" step="1" /><output id="lqFontSizeOut"></output></div></div>' +
      '        <div class="lq-field"><label class="lq-label" for="lqLetterSpacing">Letter spacing</label><div class="lq-control-row"><input type="range" id="lqLetterSpacing" class="lq-range" min="-2" max="10" step="0.5" /><output id="lqLetterSpacingOut"></output></div></div>' +
      '        <div class="lq-field"><label class="lq-label" for="lqLineHeight">Line height</label><div class="lq-control-row"><input type="range" id="lqLineHeight" class="lq-range" min="1" max="1.8" step="0.05" /><output id="lqLineHeightOut"></output></div></div>' +
      "      </div>" +
      '      <hr class="lq-divider" />' +
      '      <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Colors &amp; background</span></div>' +
      '      <div class="lq-control-grid">' +
      '        <div class="lq-field"><span class="lq-label">Text color</span><div class="lq-control-row"><input type="color" id="lqTextColor" class="lq-color" /><span class="lq-status" id="lqTextColorOut"></span></div></div>' +
      '        <div class="lq-field"><span class="lq-label">Background</span><div class="lq-seg" id="lqBgTypeSeg"><button type="button" data-bg="solid">Solid</button><button type="button" data-bg="gradient">Gradient</button><button type="button" data-bg="image">Image</button></div></div>' +
      '        <div class="lq-field" id="lqSolidField"><span class="lq-label">Solid color</span><input type="color" id="lqBgColor" class="lq-color" /></div>' +
      '        <div class="lq-field" id="lqGradField"><span class="lq-label">Gradient</span><div class="lq-control-row"><input type="color" id="lqGradA" class="lq-color" /><input type="color" id="lqGradB" class="lq-color" /><span class="lq-status">↔</span></div></div>' +
      '        <div class="lq-field" id="lqGradAngleField"><label class="lq-label" for="lqGradAngle">Gradient angle</label><div class="lq-control-row"><input type="range" id="lqGradAngle" class="lq-range" min="0" max="360" step="5" /><output id="lqGradAngleOut"></output></div></div>' +
      '        <div class="lq-field full" id="lqImageField"><span class="lq-label">Image background</span><div class="lq-image-drop"><label class="lq-btn lq-btn-sm lq-file-btn">Choose image<input type="file" id="lqBgImageFile" accept="image/*" /></label><button type="button" class="lq-btn lq-btn-sm" id="lqBgImageClear">Remove</button><div class="lq-control-row" style="flex:1 1 140px;"><span class="lq-label">Dim</span><input type="range" id="lqImgDim" class="lq-range" min="0" max="0.85" step="0.05" /></div></div></div>' +
      "      </div>" +
      '      <hr class="lq-divider" />' +
      '      <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Effects &amp; branding</span></div>' +
      '      <div class="lq-control-grid">' +
      '        <div class="lq-field"><label class="lq-label" for="lqShadow"><input type="checkbox" id="lqShadow" /> Text shadow</label><div class="lq-control-row"><input type="range" id="lqShadowBlur" class="lq-range" min="0" max="50" step="1" /><output id="lqShadowBlurOut"></output></div></div>' +
      '        <div class="lq-field"><label class="lq-label" for="lqWatermarkOn"><input type="checkbox" id="lqWatermarkOn" /> Watermark</label><input type="text" id="lqWatermark" class="lq-input" maxlength="40" placeholder="@yourhandle" /></div>' +
      '        <div class="lq-field"><span class="lq-label">Watermark color</span><input type="color" id="lqWatermarkColor" class="lq-color" /></div>' +
      '        <div class="lq-field"><label class="lq-label" for="lqWatermarkOpacity">Watermark opacity</label><div class="lq-control-row"><input type="range" id="lqWatermarkOpacity" class="lq-range" min="0.15" max="1" step="0.05" /><output id="lqWatermarkOpacityOut"></output></div></div>' +
      '        <div class="lq-field full"><div class="lq-actions"><button type="button" class="lq-btn lq-btn-sm" id="lqDesignCenter">Center text</button><button type="button" class="lq-btn lq-btn-sm" id="lqDesignReset">Reset all</button><button type="button" class="lq-btn lq-btn-sm" id="lqDesignFromLatest">Use latest post</button></div></div>' +
      "      </div>" +
      "    </div>" +
      "  </div>" +
      "</section>"
    );
  }

  function viewsRemainingB() {
    return (
      '<section class="lq-view" data-lq-view="universe" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow">Quote Universe</span><h1>Every quote is a star</h1><p>Quotes cluster by mood, topic and shared meaning. Drag to pan, scroll or pinch to zoom, hover for a preview and click a node to explore its neighbours.</p></div>' +
      '    <div class="lq-head-actions"><button type="button" class="lq-btn lq-btn-sm" id="lqUniverseReset">Reset view</button><button type="button" class="lq-btn lq-btn-sm" id="lqUniverseReload">Reload archive</button></div></div>' +
      '  <div class="lq-universe-layout">' +
      '    <div class="lq-universe-stage" id="lqUniverseStage">' +
      '      <canvas id="lqUniverseCanvas" aria-label="Interactive quote universe"></canvas>' +
      '      <div class="lq-universe-overlay" id="lqUniverseFilters"></div>' +
      '      <div class="lq-universe-legend" id="lqUniverseLegend"></div>' +
      '      <div class="lq-universe-tooltip" id="lqUniverseTooltip"></div>' +
      "    </div>" +
      '    <div class="lq-panel lq-universe-detail" id="lqUniverseDetail"><div class="lq-empty">Loading quote universe…</div></div>' +
      "  </div>" +
      "</section>" +
      '<section class="lq-view" data-lq-view="explore" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow">Explore</span><h1>Discovery &amp; play</h1><p>Eight small tools built on your real archive and the AI endpoint — no fabricated metrics or placeholder results.</p></div></div>' +
      '  <div class="lq-subtabs" id="lqExploreTabs">' +
      '    <button type="button" class="lq-chip active" data-lq-tab="roulette">🎲 Roulette</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="challenge">📝 Daily Challenge</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="duel">⚔️ Quote vs Quote</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="hall">🏆 Hall of Fame</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="dna">🧬 Quote DNA</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="remix">🎛️ Remix</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="originality">🔍 Originality</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="voice">🎙️ Voice-to-Quote</button>' +
      "  </div>" +
      '  <div class="lq-panel lq-tool-panel" data-lq-tool="roulette">' +
      '    <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Quote Roulette</span><span class="lq-panel-sub" id="lqRouletteMeta">—</span></div>' +
      '    <div class="lq-quote-card" style="border-style:dashed;"><div class="lq-quote-text" id="lqRouletteQuote">Tap spin to pull a random quote from your archive, drafts and generated library.</div></div>' +
      '    <div class="lq-actions"><button type="button" class="lq-btn lq-btn-primary" id="lqRouletteSpin">Spin</button><button type="button" class="lq-btn" id="lqRouletteCopy">Copy</button><button type="button" class="lq-btn" id="lqRouletteSave">Save draft</button><button type="button" class="lq-btn" id="lqRouletteDesign">Design</button></div>' +
      "  </div>" +
      '  <div class="lq-panel lq-tool-panel" data-lq-tool="challenge" hidden>' +
      '    <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Daily Quote Challenge</span><span class="lq-panel-sub" id="lqChallengeStreak">—</span></div>' +
      '    <div class="lq-note" id="lqChallengePrompt">Loading today\'s challenge…</div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqChallengeInput">Your response</label><textarea id="lqChallengeInput" class="lq-textarea" maxlength="500" placeholder="Write your take on today\'s prompt…"></textarea></div>' +
      '    <div class="lq-actions"><button type="button" class="lq-btn lq-btn-primary" id="lqChallengeSave">Save challenge entry</button><button type="button" class="lq-btn" id="lqChallengeDesign">Send to Designer</button><span class="lq-status" id="lqChallengeStatus"></span></div>' +
      '    <div class="lq-saved-designs" id="lqChallengeHistory"></div>' +
      "  </div>" +
      '  <div class="lq-panel lq-tool-panel" data-lq-tool="duel" hidden>' +
      '    <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Quote vs Quote</span><span class="lq-panel-sub" id="lqDuelStatus">Pick the line that hits harder</span></div>' +
      '    <div class="lq-duel-grid"><button type="button" class="lq-duel-card" id="lqDuelA"><span class="lq-quote-text">—</span><span class="lq-tag">A</span></button><button type="button" class="lq-duel-card" id="lqDuelB"><span class="lq-quote-text">—</span><span class="lq-tag">B</span></button></div>' +
      '    <div class="lq-actions"><button type="button" class="lq-btn" id="lqDuelNext">New matchup</button><button type="button" class="lq-btn lq-btn-ghost" id="lqDuelReset">Reset local votes</button></div>' +
      '    <div class="lq-saved-designs" id="lqDuelStats"></div>' +
      "  </div>" +
      '  <div class="lq-panel lq-tool-panel" data-lq-tool="hall" hidden>' +
      '    <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Quote Hall of Fame</span><span class="lq-panel-sub">ranked by your local signals</span></div>' +
      '    <div class="lq-quote-list" id="lqHallList"></div>' +
      "  </div>" +
      '  <div class="lq-panel lq-tool-panel" data-lq-tool="dna" hidden>' +
      '    <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Quote DNA</span><span class="lq-panel-sub">local text analysis — no AI call needed</span></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqDnaInput">Quote to analyse</label><textarea id="lqDnaInput" class="lq-textarea" maxlength="500" placeholder="Paste or type a quote…"></textarea></div>' +
      '    <div class="lq-actions"><button type="button" class="lq-btn lq-btn-primary" id="lqDnaAnalyze">Analyse DNA</button><button type="button" class="lq-btn" id="lqDnaLatest">Use latest post</button></div>' +
      '    <div id="lqDnaResult"></div>' +
      "  </div>" +
      '  <div class="lq-panel lq-tool-panel" data-lq-tool="remix" hidden>' +
      '    <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Quote Remix</span><span class="lq-panel-sub">rewrite an existing line in a new style</span></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqRemixInput">Original quote</label><textarea id="lqRemixInput" class="lq-textarea" maxlength="500" placeholder="Paste a quote to remix…"></textarea></div>' +
      '    <div class="lq-field"><span class="lq-label">Target personality</span><div class="lq-persona-grid" id="lqRemixPersonas"></div></div>' +
      '    <div class="lq-actions"><button type="button" class="lq-btn lq-btn-primary" id="lqRemixRun">Remix</button><button type="button" class="lq-btn" id="lqRemixLatest">Use latest post</button><span class="lq-status" id="lqRemixStatus"></span></div>' +
      '    <div class="lq-quote-list" id="lqRemixResults"></div>' +
      "  </div>" +
      '  <div class="lq-panel lq-tool-panel" data-lq-tool="originality" hidden>' +
      '    <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>AI Originality Checker</span><span class="lq-panel-sub">compares against your archive, drafts and generated quotes</span></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqOrigInput">Quote to check</label><textarea id="lqOrigInput" class="lq-textarea" maxlength="500" placeholder="Type a line to check for duplicates or near-duplicates…"></textarea></div>' +
      '    <div class="lq-actions"><button type="button" class="lq-btn lq-btn-primary" id="lqOrigCheck">Check originality</button><button type="button" class="lq-btn" id="lqOrigLatest">Use latest post</button></div>' +
      '    <div id="lqOrigResult"></div>' +
      "  </div>" +
      '  <div class="lq-panel lq-tool-panel" data-lq-tool="voice" hidden>' +
      '    <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Voice-to-Quote</span><span class="lq-panel-sub" id="lqVoiceSupport">Checking microphone support…</span></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqVoiceInput">Spoken thought transcript</label><textarea id="lqVoiceInput" class="lq-textarea" maxlength="600" placeholder="Tap Record and speak, or type a rough thought here…"></textarea></div>' +
      '    <div class="lq-actions"><button type="button" class="lq-btn lq-mic-btn" id="lqVoiceBtn">🎙 Record</button><button type="button" class="lq-btn lq-btn-primary" id="lqVoicePolish">Polish into quote</button><span class="lq-status" id="lqVoiceStatus"></span></div>' +
      '    <div class="lq-quote-list" id="lqVoiceResults"></div>' +
      "  </div>" +
      "</section>" +
      '<section class="lq-view" data-lq-view="analytics" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow">Analytics</span><h1>Real signals only</h1><p>Every number below is computed from your published archive, the live data feed and your local activity. Engagement telemetry (likes, reposts) is not available, so it is never invented.</p></div>' +
      '    <div class="lq-head-actions"><div class="lq-seg" id="lqPeriodSeg"><button type="button" data-period="7">7d</button><button type="button" data-period="14" class="active">14d</button><button type="button" data-period="30">30d</button><button type="button" data-period="90">90d</button></div><button type="button" class="lq-btn lq-btn-sm" id="lqAnalyticsRefresh">Refresh</button></div></div>' +
      '  <div class="lq-kpi-grid" id="lqKpiGrid"></div>' +
      '  <div class="lq-grid-2">' +
      '    <div class="lq-chart-card"><div class="lq-chart-head"><span class="lq-chart-title">Posting frequency</span><span class="lq-chart-sub" id="lqFreqSub">—</span></div><div id="lqFreqChart"></div></div>' +
      '    <div class="lq-chart-card"><div class="lq-chart-head"><span class="lq-chart-title">Publishing cadence</span><span class="lq-chart-sub">gaps between posts (minutes)</span></div><div id="lqCadenceChart"></div><div class="lq-note" id="lqCadenceStats" style="margin-top:10px;"></div></div>' +
      "  </div>" +
      '  <div class="lq-grid-2">' +
      '    <div class="lq-chart-card"><div class="lq-chart-head"><span class="lq-chart-title">Performance by category</span><span class="lq-chart-sub">published quotes per theme</span></div><div id="lqCategoryChart"></div></div>' +
      '    <div class="lq-chart-card"><div class="lq-chart-head"><span class="lq-chart-title">Weekly &amp; monthly activity</span><span class="lq-chart-sub">from archive timestamps</span></div><div id="lqActivityTable"></div></div>' +
      "  </div>" +
      '  <div class="lq-chart-card"><div class="lq-chart-head"><span class="lq-chart-title">Best-performing content</span><span class="lq-chart-sub">local favourites + battle votes</span></div><div id="lqBestList"></div><div class="lq-note">No engagement API is connected. Ranking uses quotes you saved as favourites and Quote vs Quote votes stored in this browser.</div></div>' +
      "</section>" +
      '<section class="lq-view" data-lq-view="archive" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow">Archive</span><h1>Quote Time Machine</h1><p>Browse every published quote in chronological order. Search, filter by date, theme or media, and open any entry for its publication history and versions.</p></div>' +
      '    <div class="lq-head-actions"><button type="button" class="lq-btn lq-btn-sm" id="lqArchReload">Reload archive</button></div></div>' +
      '  <div class="lq-filter-bar">' +
      '    <div class="lq-field lq-search-field"><label class="lq-label" for="lqArchSearch">Search</label><input type="search" id="lqArchSearch" class="lq-input" placeholder="Word, phrase, theme or source…" /></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqArchFrom">From date</label><input type="date" id="lqArchFrom" class="lq-input" /></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqArchTo">To date</label><input type="date" id="lqArchTo" class="lq-input" /></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqArchTheme">Theme</label><select id="lqArchTheme" class="lq-select"></select></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqArchMedia">Media</label><select id="lqArchMedia" class="lq-select"><option value="all">All</option><option value="image">With image</option><option value="text">Text only</option></select></div>' +
      "  </div>" +
      '  <div class="lq-panel-head" style="padding:0 2px;"><span class="lq-status" id="lqArchSummary">Loading archive…</span><button type="button" class="lq-btn lq-btn-sm lq-btn-ghost" id="lqArchClear">Clear filters</button></div>' +
      '  <div class="lq-archive-list" id="lqArchList"></div>' +
      '  <div class="lq-actions"><button type="button" class="lq-btn" id="lqArchMore" hidden>Load more</button></div>' +
      "</section>" +
      '<section class="lq-view" data-lq-view="settings" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow">Settings</span><h1>Studio preferences</h1><p>Appearance, defaults and local data tools. Existing dashboard settings and server configuration are unchanged.</p></div></div>' +
      '  <div class="lq-settings-grid">' +
      '    <div class="lq-panel"><div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Appearance</span><span class="lq-panel-sub">uses the existing theme system</span></div>' +
      '      <div class="lq-chip-row" id="lqThemeChoices"><button type="button" class="lq-chip" data-lq-theme="midnight">Midnight</button><button type="button" class="lq-chip" data-lq-theme="ocean">Ocean</button><button type="button" class="lq-chip" data-lq-theme="paper">Paper</button><button type="button" class="lq-chip" data-lq-theme="sunset">Sunset</button><button type="button" class="lq-chip" data-lq-theme="forest">Forest</button></div>' +
      '      <div class="lq-note">Theme changes also sync with the swatches in the header above the dashboard.</div>' +
      '      <div class="lq-actions"><button type="button" class="lq-btn" id="lqOpenGuideBtn">Open site guide</button></div>' +
      "    </div>" +
      '    <div class="lq-panel"><div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Generation defaults</span><span class="lq-panel-sub" id="lqSetStatus"></span></div>' +
      '      <div class="lq-field"><label class="lq-label" for="lqSetPersonality">Default personality</label><select id="lqSetPersonality" class="lq-select"></select></div>' +
      '      <div class="lq-field"><span class="lq-label">Default moods</span><div class="lq-chip-row" id="lqSetMoods"></div></div>' +
      '      <div class="lq-actions"><button type="button" class="lq-btn lq-btn-primary" id="lqSetSave">Save defaults</button></div>' +
      "    </div>" +
      '    <div class="lq-panel"><div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Local data</span><span class="lq-panel-sub">stored in this browser only</span></div>' +
      '      <div class="lq-storage-list" id="lqStorageList"></div>' +
      '      <div class="lq-actions"><button type="button" class="lq-btn lq-btn-sm" id="lqExportAll">Export backup (JSON)</button><label class="lq-btn lq-btn-sm lq-file-btn">Import backup<input type="file" id="lqImportFile" accept="application/json,.json" /></label></div>' +
      '      <div class="lq-actions"><button type="button" class="lq-btn lq-btn-sm lq-btn-danger" id="lqClearGenerated">Clear generated library</button><button type="button" class="lq-btn lq-btn-sm lq-btn-danger" id="lqClearDrafts">Clear drafts</button></div>' +
      '      <div class="lq-note">Published posts, Supabase data, bot config and your existing favourites/achievements are never touched by these buttons.</div>' +
      "    </div>" +
      '    <div class="lq-panel"><div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>About this layer</span></div>' +
      '      <div class="lq-note">LemoQuote 2.0 adds an AI endpoint at <span class="lq-mono">/api/quote</span> (mirrored for Netlify) and this external <span class="lq-mono">lemo.js</span> + <span class="lq-mono">lemo.css</span> layer. Existing dashboard logic, auth, automation, watchdog and timers are preserved.</div>' +
      '      <div class="lq-note">AI features use the same server-side provider keys as the bot: <span class="lq-mono">GEMINI_API_KEY</span>, <span class="lq-mono">GROQ_API_KEY</span> or <span class="lq-mono">OPENROUTER_API_KEY</span>. Keys never reach the browser.</div>' +
      "    </div>" +
      "  </div>" +
      "</section>"
    );
  }

  /* ------------------------------ Shared builders ------------------------------ */
  function personalityById(id) {
    return PERSONALITIES.find((p) => p.id === id) || null;
  }
  function moodById(id) {
    return MOODS.find((m) => m.id === id) || null;
  }

  function personaGridHtml(selected, includeNeutral) {
    let html = "";
    if (includeNeutral) {
      html +=
        '<button type="button" class="lq-persona' +
        (!selected ? " active" : "") +
        '" data-persona="" style="--lq-accent:#94a3b8"><span class="lq-persona-icon">✨</span><span><span class="lq-persona-name">Neutral voice</span><span class="lq-persona-tag">Let the mood and topic lead</span></span></button>';
    }
    html += PERSONALITIES.map(
      (p) =>
        '<button type="button" class="lq-persona' +
        (selected === p.id ? " active" : "") +
        '" data-persona="' +
        p.id +
        '" style="--lq-accent:' +
        p.accent +
        '"><span class="lq-persona-icon">' +
        p.icon +
        '</span><span><span class="lq-persona-name">' +
        esc(p.name) +
        '</span><span class="lq-persona-tag">' +
        esc(p.tag) +
        "</span></span></button>"
    ).join("");
    return html;
  }

  function bindPersonaGrid(container, onPick) {
    if (!container) return;
    container.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-persona]");
      if (!btn) return;
      onPick(btn.dataset.persona || "");
    });
  }

  function optionsHtml(list, selected, placeholder) {
    let html = placeholder != null ? '<option value="">' + esc(placeholder) + "</option>" : "";
    html += list
      .map(
        (o) =>
          '<option value="' +
          esc(o.value) +
          '"' +
          (String(o.value) === String(selected == null ? "" : selected) ? " selected" : "") +
          ">" +
          esc(o.label) +
          "</option>"
      )
      .join("");
    return html;
  }

  /* ------------------------------ Home shelf ------------------------------ */
  function renderHome() {
    if (!els.viewRoot) return;
    const drafts = DRAFTS.all();
    const gen = GENERATED.all();
    const favs = typeof window.loadSavedFavorites === "function" ? window.loadSavedFavorites() : [];
    const counts = $("lqHomeCounts");
    if (counts) counts.textContent = (state.total || 0) + " published · " + drafts.length + " drafts · " + gen.length + " generated";
    const dc = $("lqHomeDraftCount");
    if (dc) dc.textContent = drafts.length + " saved";
    const list = $("lqHomeDrafts");
    if (!list) return;
    if (!drafts.length) {
      list.innerHTML = '<div class="lq-empty">No drafts yet. Generate a quote in Create or AI Studio and tap “Save draft”.</div>';
    } else {
      list.innerHTML = drafts
        .slice(0, 8)
        .map(
          (d) =>
            '<div class="lq-draft-row"><div><div class="lq-quote-text" style="font-size:15px;">' +
            esc(d.text) +
            '</div><div class="lq-draft-meta"><span>' +
            esc(new Date(d.createdAt).toLocaleString()) +
            "</span>" +
            (d.meta && d.meta.personality ? "<span>" + esc(d.meta.personality) + "</span>" : "") +
            "</div></div>" +
            '<div class="lq-draft-actions">' +
            '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="copy" data-lq-text="' + esc(d.text) + '">Copy</button>' +
            '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="design" data-lq-text="' + esc(d.text) + '">Design</button>' +
            '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="draft-edit" data-lq-id="' + d.id + '">Edit</button>' +
            '<button type="button" class="lq-btn lq-btn-sm lq-btn-danger" data-lq-act="draft-delete" data-lq-id="' + d.id + '">Delete</button>' +
            "</div></div>"
        )
        .join("");
    }
    const tip = $("lqHomeTip");
    if (tip) {
      tip.textContent =
        "Featured: " + (favs.length ? favs.length + " favourite quote" + (favs.length === 1 ? "" : "s") + " saved locally." : "the live timer, Prompt Studio and Recent Posts above still run exactly as before.") ;
    }
  }

  function openDraftEditor(id) {
    const d = DRAFTS.all().find((x) => x.id === id);
    if (!d) return;
    if (state.view !== "create") setView("create");
    const ta = $("lqCreateTopic");
    if (ta) {
      ta.value = d.text;
      state.create.topic = d.text;
      ta.focus();
    }
    toast("Draft loaded into the topic box — edit and save a new version from Create");
  }

  /* ------------------------------ Create view ------------------------------ */
  function renderCreateMoods() {
    const grid = $("lqMoodGrid");
    if (!grid) return;
    grid.innerHTML = MOODS.map(
      (m) =>
        '<button type="button" class="lq-mood-chip' +
        (state.create.moods.includes(m.id) ? " active" : "") +
        '" data-mood="' +
        m.id +
        '" style="--lq-mood:' +
        m.color +
        '" aria-pressed="' +
        (state.create.moods.includes(m.id) ? "true" : "false") +
        '"><span class="lq-mood-dot"></span>' +
        m.icon +
        " " +
        esc(m.name) +
        "</button>"
    ).join("");
    const c = $("lqMoodSelectedCount");
    if (c) c.textContent = state.create.moods.length + " selected";
  }

  function renderCreatePersonas() {
    const grid = $("lqCreatePersonas");
    if (!grid) return;
    grid.innerHTML = personaGridHtml(state.create.personality, true);
    const p = personalityById(state.create.personality);
    const note = $("lqCreatePersonaNote");
    if (note) note.textContent = p ? p.name : "No personality — neutral voice";
  }

  function createQuoteCardHtml(text, opts) {
    const o = opts || {};
    const small = o.small ? " sm" : "";
    const cid = o.id || uid();
    return (
      '<div class="lq-quote-card' +
      small +
      '" data-lq-card="' +
      cid +
      '">' +
      '<div class="lq-quote-text">' +
      esc(text) +
      "</div>" +
      '<div class="lq-actions">' +
      '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="copy" data-lq-text="' +
      esc(text) +
      '">Copy</button>' +
      '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="draft" data-lq-text="' +
      esc(text) +
      '"' +
      (o.personality ? ' data-lq-persona-meta="' + esc(o.personality) + '"' : "") +
      ">Save draft</button>" +
      '<button type="button" class="lq-btn lq-btn-sm lq-btn-accent" data-lq-act="design" data-lq-text="' +
      esc(text) +
      '">Design</button>' +
      (o.transform === false
        ? ""
        : '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="transform" data-lq-op="refine" data-lq-text="' +
          esc(text) +
          '">Refine</button>' +
          '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="transform" data-lq-op="shorten" data-lq-text="' +
          esc(text) +
          '">Shorten</button>' +
          '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="transform" data-lq-op="expand" data-lq-text="' +
          esc(text) +
          '">Expand</button>' +
          '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="transform" data-lq-op="remix" data-lq-text="' +
          esc(text) +
          '">Remix</button>') +
      "</div>" +
      '<div class="lq-transform-slot" data-lq-slot="' +
      cid +
      '"></div>' +
      "</div>"
    );
  }

  function renderCreateResults() {
    const box = $("lqCreateResults");
    if (!box) return;
    const prov = $("lqCreateProvider");
    if (prov) prov.textContent = state.create.lastProvider ? "via " + state.create.lastProvider : "";
    if (!state.create.results.length) {
      box.innerHTML =
        '<div class="lq-empty">Your generated variations will appear here. Each one can be refined, shortened, expanded, sent to the Designer Studio, or saved to drafts.</div>';
      return;
    }
    box.innerHTML = state.create.results
      .map((r) =>
        createQuoteCardHtml(r.text, {
          id: r.id,
          personality: state.create.personality,
        })
      )
      .join("");
  }

  function setCreateStatus(msg, cls) {
    const s = $("lqCreateStatus");
    if (!s) return;
    s.textContent = msg || "";
    s.className = "lq-status" + (cls ? " " + cls : "");
  }

  async function runCreate() {
    if (state.create.busy) return;
    const ta = $("lqCreateTopic");
    const topic = ta ? ta.value.trim() : state.create.topic;
    state.create.topic = topic;
    if (!topic && !state.create.personality && !state.create.moods.length) {
      setCreateStatus("Pick a mood, a personality, or add a topic first.", "err");
      return;
    }
    state.create.busy = true;
    const btn = $("lqCreateGenerate");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Generating…";
    }
    setCreateStatus("Asking the writer…");
    const countSel = $("lqCreateCount");
    const count = Number((countSel && countSel.value) || 4);
    try {
      const data = await lemoAI({
        action: "generate",
        personality: state.create.personality || undefined,
        moods: state.create.moods.slice(),
        topic,
        count,
      });
      const texts = data.quotes.map((q) => (typeof q === "string" ? q : q && q.text)).filter(Boolean);
      state.create.results = texts.map((t) => ({ id: uid(), text: t }));
      state.create.lastProvider = data.provider || "";
      GENERATED.addMany(texts, {
        kind: "generate",
        personality: state.create.personality || "neutral",
        moods: state.create.moods.slice(),
        topic,
      });
      renderCreateResults();
      renderHome();
      setCreateStatus("Got " + texts.length + " fresh variation" + (texts.length === 1 ? "" : "s") + ".", "ok");
    } catch (err) {
      setCreateStatus(err && err.message ? err.message : "Generation failed.", "err");
    } finally {
      state.create.busy = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Generate quotes";
      }
    }
  }

  function setupCreate() {
    const grid = $("lqMoodGrid");
    if (grid) {
      grid.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-mood]");
        if (!btn) return;
        const id = btn.dataset.mood;
        const idx = state.create.moods.indexOf(id);
        if (idx >= 0) state.create.moods.splice(idx, 1);
        else {
          if (state.create.moods.length >= 4) {
            toast("Up to 4 moods at once — deselect one first.");
            return;
          }
          state.create.moods.push(id);
        }
        renderCreateMoods();
      });
    }
    bindPersonaGrid($("lqCreatePersonas"), (id) => {
      state.create.personality = id;
      renderCreatePersonas();
    });
    const ta = $("lqCreateTopic");
    if (ta) {
      ta.value = state.create.topic || "";
      ta.addEventListener("input", () => {
        state.create.topic = ta.value;
      });
    }
    const countSel = $("lqCreateCount");
    if (countSel) {
      countSel.value = "4";
    }
    const gen = $("lqCreateGenerate");
    if (gen) gen.addEventListener("click", runCreate);
    const clr = $("lqCreateClear");
    if (clr) {
      clr.addEventListener("click", () => {
        state.create.moods = [];
        renderCreateMoods();
      });
    }
    const root = document.querySelector('[data-lq-view="create"]');
    if (root) {
      root.addEventListener("click", (e) => {
        const quick = e.target.closest("[data-lq-topic]");
        if (quick && ta) {
          ta.value = quick.dataset.lqTopic;
          state.create.topic = ta.value;
          ta.focus();
        }
      });
    }
    renderCreateMoods();
    renderCreatePersonas();
    renderCreateResults();
  }

  /* ------------------------------ Transform helper ------------------------------ */
  async function transformInto(btn, op, text, slot, personality, moods) {
    if (!text) return;
    if (!slot) return;
    const orig = btn ? btn.textContent : "";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "…";
    }
    slot.innerHTML = '<div class="lq-loading"><span class="lq-spinner"></span> Rewriting…</div>';
    try {
      const data = await lemoAI({
        action: "transform",
        operation: op,
        text,
        personality: personality || undefined,
        moods: Array.isArray(moods) ? moods : [],
        count: op === "shorten" ? 2 : 3,
      });
      const texts = data.quotes.map((q) => (typeof q === "string" ? q : q && q.text)).filter(Boolean);
      GENERATED.addMany(texts, { kind: "transform:" + op, personality: personality || "original", topic: text.slice(0, 120) });
      slot.innerHTML =
        '<div class="lq-quote-list">' +
        texts.map((t) => createQuoteCardHtml(t, { small: true, transform: false, personality })).join("") +
        "</div>";
      renderHome();
    } catch (err) {
      slot.innerHTML = '<div class="lq-status err">' + esc(err && err.message ? err.message : "Rewrite failed.") + "</div>";
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = orig;
      }
    }
  }

  /* ------------------------------ AI Studio chat ------------------------------ */
  function saveChat() {
    state.chat.messages = state.chat.messages.slice(-30);
    writeLS(LS.chat, state.chat.messages);
  }

  function renderChatPersonas() {
    const grid = $("lqChatPersonas");
    if (!grid) return;
    grid.innerHTML = personaGridHtml(state.chat.personality, true);
    const dep = personalityById(state.chat.personality);
    const note = $("lqChatPersonaNote");
    if (note) note.textContent = dep ? dep.name : "Neutral voice";
  }

  function renderChatMoods() {
    const box = $("lqChatMoods");
    if (!box) return;
    box.innerHTML = MOODS.map(
      (m) =>
        '<button type="button" class="lq-chip' +
        (state.chat.moods.includes(m.id) ? " active" : "") +
        '" data-lq-chat-mood="' +
        m.id +
        '">' +
        m.icon +
        " " +
        esc(m.name) +
        "</button>"
    ).join("");
  }

  function renderChatLog() {
    const log = $("lqChatLog");
    if (!log) return;
    if (!state.chat.messages.length) {
      log.innerHTML =
        '<div class="lq-empty">Say what you are feeling or the situation you are writing for. For example: “Write something about missing someone you know you will never meet again.” I will reply with a few original variations.</div>';
    } else {
      let html = "";
      state.chat.messages.forEach((m, idx) => {
        if (m.role === "user") {
          html +=
            '<div class="lq-msg user"><div class="lq-bubble">' +
            esc(m.content) +
            "</div></div>";
        } else {
          if (m.error) {
            html +=
              '<div class="lq-msg assistant"><div class="lq-bubble" style="color:#fca5a5;">⚠️ ' +
              esc(m.error) +
              '</div><div class="lq-actions"><button type="button" class="lq-btn lq-btn-sm" data-lq-act="chat-regen" data-lq-index="' +
              idx +
              '">Regenerate</button></div></div>';
          } else {
            const qs = (m.quotes || []).map((q) => (typeof q === "string" ? q : q.text)).filter(Boolean);
            html += '<div class="lq-msg assistant">';
            if (m.reply) html += '<div class="lq-bubble">' + esc(m.reply) + "</div>";
            qs.forEach((t, qi) => {
              const vid = "v" + idx + "_" + qi;
              html +=
                '<div class="lq-variation" data-lq-variation="' +
                vid +
                '"><div class="lq-variation-text">' +
                esc(t) +
                "</div>" +
                '<div class="lq-actions">' +
                '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="copy" data-lq-text="' + esc(t) + '">Copy</button>' +
                '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="draft" data-lq-text="' + esc(t) + '" data-lq-persona-meta="' + esc(state.chat.personality || "chat") + '">Save draft</button>' +
                '<button type="button" class="lq-btn lq-btn-sm lq-btn-accent" data-lq-act="design" data-lq-text="' + esc(t) + '">Design</button>' +
                '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="transform" data-lq-op="refine" data-lq-text="' + esc(t) + '">Refine</button>' +
                '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="transform" data-lq-op="shorten" data-lq-text="' + esc(t) + '">Shorten</button>' +
                '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="transform" data-lq-op="expand" data-lq-text="' + esc(t) + '">Expand</button>' +
                '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="regen-variation" data-lq-text="' + esc(t) + '">Regenerate</button>' +
                '<select class="lq-select" data-lq-tone-select aria-label="Change tone"><option value="">Change tone…</option>' +
                PERSONALITIES.map((p) => '<option value="' + p.id + '">' + esc(p.name) + "</option>").join("") +
                "</select>" +
                "</div>" +
                '<div class="lq-transform-slot" data-lq-slot="' + vid + '"></div>' +
                "</div>";
            });
            html +=
              '<div class="lq-actions"><button type="button" class="lq-btn lq-btn-sm lq-btn-ghost" data-lq-act="chat-regen" data-lq-index="' +
              idx +
              '">↻ Regenerate reply</button>' +
              (m.provider ? '<span class="lq-status">via ' + esc(m.provider) + "</span>" : "") +
              "</div>";
            html += "</div>";
          }
        }
      });
      if (state.chat.busy) {
        html += '<div class="lq-msg assistant"><div class="lq-bubble"><span class="lq-spinner"></span> Writing variations…</div></div>';
      }
      log.innerHTML = html;
    }
    log.scrollTop = log.scrollHeight;
    const prov = $("lqChatProvider");
    if (prov) {
      const last = state.chat.messages[state.chat.messages.length - 1];
      prov.textContent = last && last.provider ? "via " + last.provider : "";
    }
  }

  async function sendChat(message, replaceIndex) {
    const text = String(message || "").trim();
    if (!text || state.chat.busy) return;
    if (replaceIndex == null) {
      state.chat.messages.push({ role: "user", content: text, createdAt: nowISO() });
    }
    state.chat.busy = true;
    saveChat();
    renderChatLog();
    const status = $("lqChatStatus");
    if (status) status.textContent = "Thinking…";
    const sendBtn = $("lqChatSend");
    if (sendBtn) sendBtn.disabled = true;

    const cutoff = replaceIndex == null ? state.chat.messages.length : replaceIndex;
    const history = state.chat.messages
      .slice(0, cutoff)
      .filter((m) => m && !m.error)
      .slice(-8)
      .map((m) => ({
        role: m.role,
        content: m.role === "assistant" ? [m.reply || "", ...(m.quotes || []).map((q) => (typeof q === "string" ? q : q.text))].filter(Boolean).join("\n") : m.content || "",
      }));

    try {
      const data = await lemoAI({
        action: "chat",
        message: text,
        history,
        personality: state.chat.personality || undefined,
        moods: state.chat.moods.slice(),
        count: 4,
      });
      const quotes = data.quotes.map((q) => (typeof q === "string" ? q : q && q.text)).filter(Boolean);
      const assistant = {
        role: "assistant",
        reply: data.reply || "Here are a few directions:",
        quotes: quotes.map((t) => ({ text: t })),
        provider: data.provider || "",
        createdAt: nowISO(),
      };
      if (replaceIndex != null && state.chat.messages[replaceIndex] && state.chat.messages[replaceIndex].role === "assistant") {
        state.chat.messages[replaceIndex] = assistant;
      } else {
        state.chat.messages.push(assistant);
      }
      GENERATED.addMany(quotes, {
        kind: "chat",
        personality: state.chat.personality || "neutral",
        moods: state.chat.moods.slice(),
        topic: text.slice(0, 160),
      });
      saveChat();
      renderHome();
      if (status) status.textContent = "Got " + quotes.length + " variations.";
    } catch (err) {
      const fail = { role: "assistant", error: err && err.message ? err.message : "AI request failed.", quotes: [], createdAt: nowISO() };
      if (replaceIndex != null && state.chat.messages[replaceIndex] && state.chat.messages[replaceIndex].role === "assistant") {
        state.chat.messages[replaceIndex] = fail;
      } else {
        state.chat.messages.push(fail);
      }
      saveChat();
      if (status) status.textContent = "Request failed.";
    } finally {
      state.chat.busy = false;
      if (sendBtn) sendBtn.disabled = false;
      renderChatLog();
    }
  }

  function setupChat() {
    renderChatPersonas();
    renderChatMoods();
    renderChatLog();
    bindPersonaGrid($("lqChatPersonas"), (id) => {
      state.chat.personality = id;
      renderChatPersonas();
    });
    const moodsBox = $("lqChatMoods");
    if (moodsBox) {
      moodsBox.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-lq-chat-mood]");
        if (!btn) return;
        const id = btn.dataset.lqChatMood;
        const idx = state.chat.moods.indexOf(id);
        if (idx >= 0) state.chat.moods.splice(idx, 1);
        else {
          if (state.chat.moods.length >= 4) {
            toast("Up to 4 moods at once.");
            return;
          }
          state.chat.moods.push(id);
        }
        renderChatMoods();
      });
    }
    const input = $("lqChatInput");
    const sendBtn = $("lqChatSend");
    const doSend = () => {
      if (!input) return;
      const msg = input.value.trim();
      if (!msg) {
        input.focus();
        return;
      }
      input.value = "";
      state.chat.pending = "";
      sendChat(msg);
    };
    if (sendBtn) sendBtn.addEventListener("click", doSend);
    if (input) {
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          doSend();
        }
      });
    }
    const root = document.querySelector('[data-lq-view="chat"]');
    if (root) {
      root.addEventListener("click", (e) => {
        const sug = e.target.closest("[data-lq-suggest]");
        if (sug && input) {
          input.value = sug.dataset.lqSuggest;
          input.focus();
        }
      });
    }
    const clearBtn = $("lqChatClear");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        if (!state.chat.messages.length) return;
        if (!window.confirm("Start a new conversation? This clears the local chat history.")) return;
        state.chat.messages = [];
        saveChat();
        renderChatLog();
        const status = $("lqChatStatus");
        if (status) status.textContent = "New conversation started.";
      });
    }
    const micBtn = $("lqChatMic");
    if (micBtn && input) {
      micBtn.addEventListener("click", () => {
        toggleDictation({
          input,
          btn: micBtn,
          statusEl: $("lqChatStatus"),
          idleLabel: "🎙 Voice",
          onDone: () => {},
        });
      });
    }
  }

  /* ------------------------------ Dictation helper ------------------------------ */
  let activeDictation = null;
  function speechRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }
  function toggleDictation(opts) {
    const Rec = speechRecognitionCtor();
    const status = opts.statusEl;
    if (!Rec) {
      if (status) {
        status.textContent = "Voice input isn't supported in this browser — type instead.";
        status.className = "lq-status err";
      }
      toast("Voice input not supported in this browser");
      return;
    }
    if (activeDictation && activeDictation.btn === opts.btn) {
      try {
        activeDictation.rec.stop();
      } catch (_) {}
      return;
    }
    if (activeDictation) {
      try {
        activeDictation.rec.stop();
      } catch (_) {}
    }
    const rec = new Rec();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = false;
    const base = String(opts.input.value || "").trim();
    let finalText = "";
    const prevClass = status ? status.className : "";
    const prevText = status ? status.textContent : "";
    if (status) {
      status.textContent = "Listening… speak now";
      status.className = "lq-status";
    }
    opts.btn.classList.add("recording");
    opts.btn.textContent = "⏹ Stop";
    const session = { rec, btn: opts.btn };
    activeDictation = session;
    const cleanup = () => {
      if (activeDictation === session) activeDictation = null;
      opts.btn.classList.remove("recording");
      opts.btn.textContent = opts.idleLabel || "🎙 Record";
    };
    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const chunk = ev.results[i][0] ? ev.results[i][0].transcript : "";
        if (ev.results[i].isFinal) finalText += chunk;
        else interim += chunk;
      }
      opts.input.value = [base, (finalText + interim).trim()].filter(Boolean).join(" ");
    };
    rec.onerror = (ev) => {
      const code = ev && ev.error ? ev.error : "unknown";
      const msg =
        code === "not-allowed" || code === "service-not-allowed"
          ? "Microphone permission was denied."
          : code === "no-speech"
            ? "Didn't catch any speech — try again."
            : "Voice capture error (" + code + ").";
      if (status) {
        status.textContent = msg;
        status.className = "lq-status err";
      }
    };
    rec.onend = () => {
      cleanup();
      if (status && !(status.className || "").includes("err")) {
        status.textContent = opts.input.value.trim() ? "Transcript ready — edit it if needed." : prevText || "Stopped listening.";
        status.className = prevClass || "lq-status";
      }
      if (opts.onDone) opts.onDone();
    };
    try {
      rec.start();
    } catch (_) {
      cleanup();
      if (status) {
        status.textContent = "Could not start the microphone.";
        status.className = "lq-status err";
      }
    }
  }

  /* ------------------------------ Shared action delegation ------------------------------ */
  function findSlot(btn) {
    const card = btn.closest(".lq-quote-card, .lq-variation, .lq-msg");
    if (!card) return null;
    return card.querySelector(".lq-transform-slot");
  }

  function wireActions() {
    const root = els.viewRoot;
    if (!root) return;
    root.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lq-act]");
      if (!btn) return;
      const act = btn.dataset.lqAct;
      const text = btn.dataset.lqText || "";
      if (act === "copy") {
        copy(text, btn);
      } else if (act === "draft") {
        const item = DRAFTS.add(text, { personality: btn.dataset.lqPersonaMeta || state.create.personality || "studio" });
        if (item) {
          toast("Saved to drafts");
          renderHome();
        }
      } else if (act === "design") {
        loadDesignQuote(text);
        setView("designer");
      } else if (act === "transform") {
        const slot = findSlot(btn);
        transformInto(btn, btn.dataset.lqOp || "refine", text, slot, state.chat.personality || "", state.chat.moods);
      } else if (act === "regen-variation") {
        transformInto(btn, "remix", text, findSlot(btn), state.chat.personality || "", state.chat.moods);
      } else if (act === "draft-delete") {
        DRAFTS.remove(btn.dataset.lqId);
        renderHome();
        toast("Draft removed");
      } else if (act === "draft-edit") {
        openDraftEditor(btn.dataset.lqId);
      } else if (act === "fav") {
        if (typeof toggleFavorite === "function") {
          toggleFavorite(text, btn.dataset.lqTheme || "quote");
          let nowFav = false;
          try {
            nowFav = typeof isFavorited === "function" ? isFavorited(text) : false;
          } catch (_) {}
          toast(nowFav ? "⭐ Saved to favourites" : "Removed from favourites");
          btn.textContent = nowFav ? "★ Favourited" : "☆ Favourite";
          if (state.view === "universe" || state.view === "explore") {
            renderUniverseDetail();
            if (state.explore.tab === "hall") renderHall();
            drawUniverse(0);
          }
        }
      } else if (act === "chat-regen") {
        const idx = Number(btn.dataset.lqIndex);
        const msgs = state.chat.messages;
        let uIdx = Math.min(idx, msgs.length) - 1;
        while (uIdx >= 0 && msgs[uIdx].role !== "user") uIdx -= 1;
        if (uIdx >= 0) sendChat(msgs[uIdx].content, idx);
      }
    });
    root.addEventListener("change", (e) => {
      const sel = e.target.closest("[data-lq-tone-select]");
      if (!sel) return;
      const persona = sel.value;
      if (!persona) return;
      const variation = sel.closest(".lq-variation");
      const textEl = variation ? variation.querySelector(".lq-variation-text") : null;
      const slot = variation ? variation.querySelector(".lq-transform-slot") : null;
      sel.value = "";
      if (textEl) transformInto(null, "tone", textEl.textContent, slot, persona, state.chat.moods);
    });
  }

  /* ------------------------------ Designer Studio ------------------------------ */
  const TEMPLATES = [
    { id: "midnight", name: "Midnight Serif", patch: { fontId: "serif", fontSize: 62, weight: "400", spacing: 0, lineHeight: 1.28, align: "center", color: "#f3f4f6", bgType: "gradient", gradA: "#0b0d12", gradB: "#241436", gradAngle: 150, shadow: true, shadowBlur: 22, watermarkColor: "#ffffff" } },
    { id: "paper", name: "Paper Ink", patch: { fontId: "georgia", fontSize: 56, weight: "400", spacing: 0, lineHeight: 1.4, align: "left", color: "#18181b", bgType: "solid", bgColor: "#f5f2eb", shadow: false, shadowBlur: 0, watermarkColor: "#18181b" } },
    { id: "sunset", name: "Sunset Glow", patch: { fontId: "serif", fontSize: 64, weight: "400", spacing: 0, lineHeight: 1.25, align: "center", color: "#fff1e6", bgType: "gradient", gradA: "#1a0b12", gradB: "#7c2d12", gradAngle: 160, shadow: true, shadowBlur: 28, watermarkColor: "#ffd7ba" } },
    { id: "forest", name: "Forest Calm", patch: { fontId: "palatino", fontSize: 58, weight: "400", spacing: 0, lineHeight: 1.35, align: "center", color: "#ecfdf3", bgType: "gradient", gradA: "#07110c", gradB: "#14532d", gradAngle: 140, shadow: true, shadowBlur: 20, watermarkColor: "#bbf7d0" } },
    { id: "ocean", name: "Ocean Deep", patch: { fontId: "inter", fontSize: 54, weight: "300", spacing: 0.5, lineHeight: 1.45, align: "left", color: "#eef6ff", bgType: "gradient", gradA: "#060b14", gradB: "#0c2d5a", gradAngle: 120, shadow: true, shadowBlur: 18, watermarkColor: "#bfdbfe" } },
    { id: "terminal", name: "Mono Terminal", patch: { fontId: "mono", fontSize: 44, weight: "400", spacing: 0, lineHeight: 1.5, align: "left", color: "#d1fae5", bgType: "solid", bgColor: "#050807", shadow: false, shadowBlur: 0, watermarkColor: "#6ee7b7" } },
    { id: "rose", name: "Rose Poet", patch: { fontId: "serif", fontSize: 66, weight: "400", spacing: 0, lineHeight: 1.26, align: "center", color: "#fff1f2", bgType: "gradient", gradA: "#1c0a12", gradB: "#831843", gradAngle: 155, shadow: true, shadowBlur: 26, watermarkColor: "#fecdd3" } },
    { id: "bold", name: "Bold Statement", patch: { fontId: "impact", fontSize: 76, weight: "400", spacing: 0, lineHeight: 1.12, align: "left", color: "#ffffff", bgType: "gradient", gradA: "#0a0a0a", gradB: "#3f3f46", gradAngle: 135, shadow: false, shadowBlur: 0, watermarkColor: "#ffffff" } },
  ];

  function defaultDesign() {
    return {
      quote: "Some feelings only make sense at 2am, when the day stops asking you to be reasonable.",
      ratio: "1:1",
      w: 1080,
      h: 1080,
      template: "midnight",
      fontId: "serif",
      fontSize: 62,
      weight: "400",
      spacing: 0,
      lineHeight: 1.3,
      align: "center",
      color: "#f3f4f6",
      bgType: "gradient",
      bgColor: "#0b0d12",
      gradA: "#0b0d12",
      gradB: "#241436",
      gradAngle: 150,
      bgImage: null,
      imgDim: 0.45,
      x: 0.5,
      y: 0.5,
      shadow: true,
      shadowBlur: 22,
      shadowColor: "#000000",
      watermark: "",
      watermarkOn: false,
      watermarkColor: "#ffffff",
      watermarkOpacity: 0.65,
    };
  }

  function designSnapshot(st) {
    const c = {};
    Object.keys(st).forEach((k) => {
      c[k] = st[k];
    });
    if (c.bgImage && String(c.bgImage).length > 900000) {
      c.bgImage = null;
      if (c.bgType === "image") c.bgType = "gradient";
    }
    return c;
  }

  function loadDesignImage(dataUrl, cb) {
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
      state.design.img = img;
      drawDesign();
      if (cb) cb();
    };
    img.src = dataUrl;
  }

  function saveDesignCurrent() {
    const st = state.design.state;
    if (!st) return;
    writeLS(LS.designCurrent, { ...designSnapshot(st), bgImage: st.bgImage && String(st.bgImage).length < 900000 ? st.bgImage : null });
  }

  function drawDesign() {
    const canvas = $("lqDesignCanvas");
    const st = state.design.state;
    if (!canvas || !st) return;
    if (canvas.width !== st.w) canvas.width = st.w;
    if (canvas.height !== st.h) canvas.height = st.h;
    const ctx = canvas.getContext("2d");
    const W = st.w;
    const H = st.h;
    const scale = Math.min(W, H) / 1080;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    if (st.bgType === "image" && state.design.img) {
      const img = state.design.img;
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const ratio = Math.max(W / iw, H / ih);
      const dw = iw * ratio;
      const dh = ih * ratio;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      if (st.imgDim > 0) {
        ctx.fillStyle = "rgba(0,0,0," + st.imgDim + ")";
        ctx.fillRect(0, 0, W, H);
      }
    } else if (st.bgType === "solid") {
      ctx.fillStyle = st.bgColor || "#0b0d12";
      ctx.fillRect(0, 0, W, H);
    } else {
      const angle = ((Number(st.gradAngle) || 0) * Math.PI) / 180;
      const cx = W / 2;
      const cy = H / 2;
      const half = Math.max(W, H) / 2;
      const gx = Math.cos(angle) * half;
      const gy = Math.sin(angle) * half;
      const grad = ctx.createLinearGradient(cx - gx, cy - gy, cx + gx, cy + gy);
      grad.addColorStop(0, st.gradA || "#0b0d12");
      grad.addColorStop(1, st.gradB || "#241436");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    const fontDef = FONTS.find((f) => f.id === st.fontId) || FONTS[0];
    const px = Math.max(10, Number(st.fontSize) * scale);
    ctx.font = (st.weight || "400") + " " + px + "px " + fontDef.css;
    if ("letterSpacing" in ctx) ctx.letterSpacing = Number(st.spacing || 0) * scale + "px";
    ctx.textBaseline = "middle";
    ctx.textAlign = st.align || "center";

    const maxW = W * 0.84;
    const rawLines = String(st.quote || "").split(/\n/);
    const lines = [];
    rawLines.forEach((para) => {
      const words = para.trim().split(/\s+/).filter(Boolean);
      if (!words.length) {
        lines.push("");
        return;
      }
      let line = "";
      words.forEach((word) => {
        const test = line ? line + " " + word : word;
        if (ctx.measureText(test).width > maxW && line) {
          lines.push(line);
          line = word;
        } else {
          line = test;
        }
      });
      if (line) lines.push(line);
    });
    const lh = px * Number(st.lineHeight || 1.3);
    const totalH = lines.length * lh;
    const anchorX = W * Number(st.x == null ? 0.5 : st.x);
    const startY = H * Number(st.y == null ? 0.5 : st.y) - totalH / 2 + lh / 2;

    ctx.fillStyle = st.color || "#f3f4f6";
    if (st.shadow) {
      ctx.shadowColor = st.shadowColor || "rgba(0,0,0,0.75)";
      ctx.shadowBlur = Number(st.shadowBlur || 0) * scale;
      ctx.shadowOffsetY = 4 * scale;
    }
    lines.forEach((line, i) => {
      ctx.fillText(line, anchorX, startY + i * lh);
    });
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    if (st.watermarkOn && String(st.watermark || "").trim()) {
      const wpx = Math.max(12, 22 * scale);
      ctx.font = "500 " + wpx + "px 'Inter', -apple-system, sans-serif";
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.globalAlpha = Number(st.watermarkOpacity == null ? 0.65 : st.watermarkOpacity);
      ctx.fillStyle = st.watermarkColor || "#ffffff";
      ctx.fillText(String(st.watermark).trim(), W - 32 * scale, H - 28 * scale);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function updateDesignHistoryButtons() {
    const u = $("lqDesignUndo");
    const r = $("lqDesignRedo");
    if (u) u.disabled = !state.design.undo.length;
    if (r) r.disabled = !state.design.redo.length;
  }

  function pushDesignUndo(before) {
    if (!before) return;
    state.design.undo.push(before);
    if (state.design.undo.length > 40) state.design.undo.shift();
    state.design.redo = [];
    updateDesignHistoryButtons();
  }

  function afterDesignChange(refresh) {
    drawDesign();
    saveDesignCurrent();
    updateDesignHistoryButtons();
    if (refresh !== false) syncDesignerControls();
  }

  function designMutate(fn, refresh) {
    const st = state.design.state;
    if (!st) return;
    const before = designSnapshot(st);
    fn(st);
    pushDesignUndo(before);
    afterDesignChange(refresh);
  }

  function syncDesignerControls() {
    const st = state.design.state;
    if (!st) return;
    const setVal = (id, v) => {
      const el = $(id);
      if (el) el.value = v;
    };
    setVal("lqDesignQuote", st.quote);
    setVal("lqFontSelect", st.fontId);
    setVal("lqWeight", st.weight);
    setVal("lqFontSize", st.fontSize);
    setVal("lqLetterSpacing", st.spacing);
    setVal("lqLineHeight", st.lineHeight);
    setVal("lqTextColor", st.color);
    setVal("lqBgColor", st.bgColor);
    setVal("lqGradA", st.gradA);
    setVal("lqGradB", st.gradB);
    setVal("lqGradAngle", st.gradAngle);
    setVal("lqImgDim", st.imgDim);
    setVal("lqShadowBlur", st.shadowBlur);
    setVal("lqWatermark", st.watermark || "");
    setVal("lqWatermarkColor", st.watermarkColor);
    setVal("lqWatermarkOpacity", st.watermarkOpacity);
    const out = (id, v) => {
      const o = $(id);
      if (o) o.textContent = v;
    };
    out("lqFontSizeOut", st.fontSize + "px");
    out("lqLetterSpacingOut", st.spacing + "px");
    out("lqLineHeightOut", Number(st.lineHeight).toFixed(2));
    out("lqGradAngleOut", st.gradAngle + "°");
    out("lqShadowBlurOut", st.shadowBlur);
    out("lqWatermarkOpacityOut", Math.round(Number(st.watermarkOpacity) * 100) + "%");
    out("lqTextColorOut", st.color);
    const dims = $("lqDesignDims");
    if (dims) dims.textContent = st.w + " × " + st.h + " (" + st.ratio + ")";
    const sh = $("lqShadow");
    if (sh) sh.checked = Boolean(st.shadow);
    const wm = $("lqWatermarkOn");
    if (wm) wm.checked = Boolean(st.watermarkOn);
    document.querySelectorAll("#lqRatioSeg [data-ratio]").forEach((b) => b.classList.toggle("active", b.dataset.ratio === st.ratio));
    document.querySelectorAll("#lqAlignSeg [data-align]").forEach((b) => b.classList.toggle("active", b.dataset.align === st.align));
    document.querySelectorAll("#lqBgTypeSeg [data-bg]").forEach((b) => b.classList.toggle("active", b.dataset.bg === st.bgType));
    document.querySelectorAll("#lqTemplateRow .lq-template-card").forEach((b) => b.classList.toggle("active", b.dataset.template === st.template));
    const show = (id, on) => {
      const el = $(id);
      if (el) el.style.display = on ? "" : "none";
    };
    show("lqSolidField", st.bgType === "solid");
    show("lqGradField", st.bgType === "gradient");
    show("lqGradAngleField", st.bgType === "gradient");
    show("lqImageField", st.bgType === "image");
    updateDesignHistoryButtons();
  }

  function renderDesignerSaved() {
    const box = $("lqDesignsList");
    if (!box) return;
    const list = readLS(LS.designs, []);
    if (!list.length) {
      box.innerHTML = '<div class="lq-empty">No saved designs yet. Style a card and tap “Save design”.</div>';
      return;
    }
    box.innerHTML = list
      .map(
        (d) =>
          '<div class="lq-saved-design-row"><span><strong>' +
          esc(d.name) +
          "</strong> · " +
          esc(d.state && d.state.ratio ? d.state.ratio : "1:1") +
          " · " +
          esc(new Date(d.createdAt).toLocaleDateString()) +
          '</span><span class="lq-actions"><button type="button" class="lq-btn lq-btn-sm" data-lq-design-load="' +
          d.id +
          '">Load</button><button type="button" class="lq-btn lq-btn-sm lq-btn-danger" data-lq-design-delete="' +
          d.id +
          '">Delete</button></span></div>'
      )
      .join("");
  }

  function renderDesignerTemplates() {
    const row = $("lqTemplateRow");
    if (!row) return;
    row.innerHTML = TEMPLATES.map(
      (t) =>
        '<button type="button" class="lq-template-card" data-template="' +
        t.id +
        '"><span class="lq-template-swatch" style="background:linear-gradient(' +
        (t.patch.gradAngle || 135) +
        'deg,' +
        (t.patch.bgType === "solid" ? t.patch.bgColor : t.patch.gradA) +
        "," +
        (t.patch.bgType === "solid" ? t.patch.bgColor : t.patch.gradB) +
        ");color:" +
        t.patch.color +
        ';font-family:' +
        (FONTS.find((f) => f.id === t.patch.fontId) || FONTS[0]).css.replace(/"/g, "'") +
        '">Aa</span><span class="lq-template-name">' +
        esc(t.name) +
        "</span></button>"
    ).join("");
  }

  function loadDesignQuote(text) {
    const t = String(text || "").trim();
    if (!t) return;
    const st = state.design.state;
    if (!st) return;
    designMutate((s) => {
      s.quote = t;
      if (s.y == null) s.y = 0.5;
    });
    const ta = $("lqDesignQuote");
    if (ta) ta.value = t;
  }

  function applyTemplate(id) {
    const tpl = TEMPLATES.find((t) => t.id === id);
    if (!tpl) return;
    designMutate((s) => {
      Object.assign(s, tpl.patch, { template: id });
    });
  }

  function exportDesign() {
    const st = state.design.state;
    const canvas = $("lqDesignCanvas");
    if (!st || !canvas) return;
    drawDesign();
    const finish = (blob) => {
      if (!blob) {
        toast("Export failed — try again.");
        return;
      }
      downloadBlob(blob, "lemoquote-" + st.ratio.replace(":", "x") + "-" + Date.now() + ".png");
      try {
        localStorage.setItem("hw_card_made", "1");
      } catch (_) {}
      if (typeof window.evaluateAchievements === "function") {
        try {
          window.evaluateAchievements(false);
        } catch (_) {}
      }
      toast("PNG exported (" + st.w + "×" + st.h + ")");
    };
    if (canvas.toBlob) canvas.toBlob(finish, "image/png");
    else toast("PNG export isn't supported in this browser");
  }

  function designerUndo() {
    const st = state.design.state;
    const prev = state.design.undo.pop();
    if (!prev) return;
    state.design.redo.push(designSnapshot(st));
    state.design.state = Object.assign(defaultDesign(), prev);
    if (state.design.state.bgImage) loadDesignImage(state.design.state.bgImage);
    else state.design.img = null;
    afterDesignChange();
  }
  function designerRedo() {
    const st = state.design.state;
    const next = state.design.redo.pop();
    if (!next) return;
    state.design.undo.push(designSnapshot(st));
    state.design.state = Object.assign(defaultDesign(), next);
    if (state.design.state.bgImage) loadDesignImage(state.design.state.bgImage);
    else state.design.img = null;
    afterDesignChange();
  }

  function setupDesigner() {
    const saved = readLS(LS.designCurrent, null);
    state.design.state = Object.assign(defaultDesign(), saved && typeof saved === "object" ? saved : {});
    const st = state.design.state;
    if (st.ratio === "9:16") { st.w = 1080; st.h = 1920; }
    else if (st.ratio === "16:9") { st.w = 1920; st.h = 1080; }
    else { st.ratio = "1:1"; st.w = 1080; st.h = 1080; }
    if (st.bgImage) loadDesignImage(st.bgImage);

    const fontSel = $("lqFontSelect");
    if (fontSel) {
      fontSel.innerHTML = FONTS.map((f) => '<option value="' + f.id + '">' + esc(f.label) + "</option>").join("");
    }
    renderDesignerTemplates();
    renderDesignerSaved();

    const canvas = $("lqDesignCanvas");
    if (canvas) {
      canvas.addEventListener("pointerdown", (e) => {
        const s = state.design.state;
        if (!s) return;
        const rect = canvas.getBoundingClientRect();
        state.design.drag = {
          startX: e.clientX,
          startY: e.clientY,
          origX: Number(s.x),
          origY: Number(s.y),
          before: designSnapshot(s),
          moved: false,
          rect,
        };
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
      });
      canvas.addEventListener("pointermove", (e) => {
        const d = state.design.drag;
        if (!d) return;
        const s = state.design.state;
        const dx = (e.clientX - d.startX) / d.rect.width;
        const dy = (e.clientY - d.startY) / d.rect.height;
        if (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002) d.moved = true;
        s.x = clamp(d.origX + dx, 0.06, 0.94);
        s.y = clamp(d.origY + dy, 0.06, 0.94);
        drawDesign();
      });
      const endDrag = () => {
        const d = state.design.drag;
        if (!d) return;
        state.design.drag = null;
        if (d.moved) {
          pushDesignUndo(d.before);
          saveDesignCurrent();
        }
      };
      canvas.addEventListener("pointerup", endDrag);
      canvas.addEventListener("pointercancel", endDrag);
    }

    const qta = $("lqDesignQuote");
    if (qta) {
      let before = null;
      qta.addEventListener("focus", () => {
        before = designSnapshot(state.design.state);
      });
      qta.addEventListener("input", () => {
        state.design.state.quote = qta.value;
        drawDesign();
      });
      qta.addEventListener("change", () => {
        if (before) pushDesignUndo(before);
        before = null;
        saveDesignCurrent();
      });
    }

    const bindSelect = (id, key) => {
      const el = $(id);
      if (el) el.addEventListener("change", () => designMutate((s) => { s[key] = el.value; }));
    };
    bindSelect("lqFontSelect", "fontId");
    bindSelect("lqWeight", "weight");

    const bindRange = (id, key, parse, syncLive) => {
      const el = $(id);
      if (!el) return;
      let before = null;
      el.addEventListener("input", () => {
        if (!before) before = designSnapshot(state.design.state);
        state.design.state[key] = parse(el.value);
        afterDesignChange(false);
      });
      el.addEventListener("change", () => {
        if (before) pushDesignUndo(before);
        before = null;
        saveDesignCurrent();
        if (syncLive) syncDesignerControls();
      });
    };
    bindRange("lqFontSize", "fontSize", (v) => Number(v), true);
    bindRange("lqLetterSpacing", "spacing", (v) => Number(v), true);
    bindRange("lqLineHeight", "lineHeight", (v) => Number(v), true);
    bindRange("lqGradAngle", "gradAngle", (v) => Number(v), true);
    bindRange("lqImgDim", "imgDim", (v) => Number(v), true);
    bindRange("lqShadowBlur", "shadowBlur", (v) => Number(v), true);
    bindRange("lqWatermarkOpacity", "watermarkOpacity", (v) => Number(v), true);

    const bindColor = (id, key) => {
      const el = $(id);
      if (!el) return;
      let before = null;
      el.addEventListener("input", () => {
        if (!before) before = designSnapshot(state.design.state);
        state.design.state[key] = el.value;
        afterDesignChange(false);
      });
      el.addEventListener("change", () => {
        if (before) pushDesignUndo(before);
        before = null;
        saveDesignCurrent();
        syncDesignerControls();
      });
    };
    bindColor("lqTextColor", "color");
    bindColor("lqBgColor", "bgColor");
    bindColor("lqGradA", "gradA");
    bindColor("lqGradB", "gradB");
    bindColor("lqWatermarkColor", "watermarkColor");

    const shadowChk = $("lqShadow");
    if (shadowChk) shadowChk.addEventListener("change", () => designMutate((s) => { s.shadow = shadowChk.checked; }));
    const wmChk = $("lqWatermarkOn");
    if (wmChk) wmChk.addEventListener("change", () => designMutate((s) => { s.watermarkOn = wmChk.checked; }));
    const wmText = $("lqWatermark");
    if (wmText) {
      let before = null;
      wmText.addEventListener("focus", () => { before = designSnapshot(state.design.state); });
      wmText.addEventListener("input", () => {
        state.design.state.watermark = wmText.value;
        drawDesign();
      });
      wmText.addEventListener("change", () => {
        if (before) pushDesignUndo(before);
        before = null;
        saveDesignCurrent();
      });
    }

    const ratioSeg = $("lqRatioSeg");
    if (ratioSeg) {
      ratioSeg.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ratio]");
        if (!btn) return;
        const r = btn.dataset.ratio;
        designMutate((s) => {
          s.ratio = r;
          if (r === "9:16") { s.w = 1080; s.h = 1920; }
          else if (r === "16:9") { s.w = 1920; s.h = 1080; }
          else { s.w = 1080; s.h = 1080; }
        });
      });
    }
    const alignSeg = $("lqAlignSeg");
    if (alignSeg) {
      alignSeg.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-align]");
        if (btn) designMutate((s) => { s.align = btn.dataset.align; });
      });
    }
    const bgSeg = $("lqBgTypeSeg");
    if (bgSeg) {
      bgSeg.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-bg]");
        if (!btn) return;
        designMutate((s) => {
          s.bgType = btn.dataset.bg;
          s.template = "";
        });
      });
    }
    const tplRow = $("lqTemplateRow");
    if (tplRow) {
      tplRow.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-template]");
        if (btn) applyTemplate(btn.dataset.template);
      });
    }
    const fileInput = $("lqBgImageFile");
    if (fileInput) {
      fileInput.addEventListener("change", () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) {
          toast("Please choose an image file");
          return;
        }
        if (file.size > 8 * 1024 * 1024) {
          toast("Image is larger than 8 MB — pick a smaller one");
          fileInput.value = "";
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || "");
          const img = new Image();
          img.onload = () => {
            const before = designSnapshot(state.design.state);
            // Downscale stored copy so local storage stays light.
            try {
              const maxSide = 1600;
              const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
              const oc = document.createElement("canvas");
              oc.width = Math.round((img.naturalWidth || img.width) * scale);
              oc.height = Math.round((img.naturalHeight || img.height) * scale);
              oc.getContext("2d").drawImage(img, 0, 0, oc.width, oc.height);
              state.design.state.bgImage = oc.toDataURL("image/jpeg", 0.82);
            } catch (_) {
              state.design.state.bgImage = dataUrl;
            }
            state.design.img = img;
            state.design.state.bgType = "image";
            state.design.state.template = "";
            pushDesignUndo(before);
            afterDesignChange();
          };
          img.onerror = () => toast("Could not read that image");
          img.src = dataUrl;
        };
        reader.readAsDataURL(file);
        fileInput.value = "";
      });
    }
    const imgClear = $("lqBgImageClear");
    if (imgClear) {
      imgClear.addEventListener("click", () => {
        if (!state.design.state.bgImage && !state.design.img) {
          toast("No image background to remove");
          return;
        }
        designMutate((s) => {
          s.bgImage = null;
          state.design.img = null;
          if (s.bgType === "image") s.bgType = "gradient";
        });
      });
    }

    const undoBtn = $("lqDesignUndo");
    if (undoBtn) undoBtn.addEventListener("click", designerUndo);
    const redoBtn = $("lqDesignRedo");
    if (redoBtn) redoBtn.addEventListener("click", designerRedo);
    const exportBtn = $("lqDesignExport");
    if (exportBtn) exportBtn.addEventListener("click", exportDesign);

    const saveBtn = $("lqDesignSave");
    if (saveBtn) {
      saveBtn.addEventListener("click", () => {
        const stt = state.design.state;
        const nameField = $("lqDesignName");
        const name = (nameField && nameField.value.trim()) || String(stt.quote || "Untitled").slice(0, 38);
        const list = readLS(LS.designs, []);
        const entry = { id: uid(), name, state: designSnapshot(stt), createdAt: nowISO() };
        list.unshift(entry);
        const ok = writeLS(LS.designs, list.slice(0, 40));
        if (!ok) {
          toast("Local storage is full — design wasn't saved.");
          return;
        }
        if (nameField) nameField.value = "";
        renderDesignerSaved();
        toast("Design saved: " + name);
      });
    }
    const designsList = $("lqDesignsList");
    if (designsList) {
      designsList.addEventListener("click", (e) => {
        const loadBtn = e.target.closest("[data-lq-design-load]");
        const delBtn = e.target.closest("[data-lq-design-delete]");
        if (loadBtn) {
          const item = readLS(LS.designs, []).find((d) => d.id === loadBtn.dataset.lqDesignLoad);
          if (!item) return;
          const before = designSnapshot(state.design.state);
          state.design.undo.push(before);
          state.design.redo = [];
          state.design.state = Object.assign(defaultDesign(), item.state);
          state.design.img = null;
          if (state.design.state.bgImage) loadDesignImage(state.design.state.bgImage);
          afterDesignChange();
          toast("Loaded: " + item.name);
        } else if (delBtn) {
          const list = readLS(LS.designs, []).filter((d) => d.id !== delBtn.dataset.lqDesignDelete);
          writeLS(LS.designs, list);
          renderDesignerSaved();
          toast("Design deleted");
        }
      });
    }

    const centerBtn = $("lqDesignCenter");
    if (centerBtn) centerBtn.addEventListener("click", () => designMutate((s) => { s.x = 0.5; s.y = 0.5; }));
    const resetBtn = $("lqDesignReset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        if (!window.confirm("Reset all Designer styles to the default?")) return;
        const quote = state.design.state.quote;
        designMutate((s) => {
          Object.assign(s, defaultDesign(), { quote });
          state.design.img = null;
        });
      });
    }
    const latestBtn = $("lqDesignFromLatest");
    if (latestBtn) {
      latestBtn.addEventListener("click", () => {
        const q = (typeof latestRawQuote !== "undefined" && latestRawQuote) || (state.latest && state.latest.quote) || "";
        if (!q) {
          toast("No latest post available yet");
          return;
        }
        loadDesignQuote(q);
        toast("Latest post loaded into the canvas");
      });
    }

    syncDesignerControls();
    drawDesign();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => drawDesign()).catch(() => {});
    }
    onViewHooks.designer = () => {
      drawDesign();
      syncDesignerControls();
    };
  }

  /* ------------------------------ Quote Universe ------------------------------ */
  const CLUSTERS = [
    { id: "love", name: "Love & longing", color: "#fb7185", words: ["love", "heart", "miss", "missing", "kiss", "together", "romantic", "crush", "date", "hug", "hold", "dear", "sweet"] },
    { id: "melancholy", name: "Melancholy & grief", color: "#93c5fd", words: ["sad", "cry", "tears", "gone", "loss", "grief", "hurt", "broken", "break", "sorry", "goodbye", "alone", "ache"] },
    { id: "night", name: "Night & solitude", color: "#a78bfa", words: ["night", "midnight", "sleep", "3am", "2am", "dark", "moon", "stars", "quiet", "silence", "lonely", "bed", "insomnia"] },
    { id: "humor", name: "Dark humor", color: "#fbbf24", words: ["funny", "joke", "laugh", "coffee", "adult", "monday", "work", "boss", "dead", "dying", "kill", "hell", "chaos", "email"] },
    { id: "fire", name: "Drive & ambition", color: "#f97316", words: ["dream", "goal", "future", "start", "grind", "win", "success", "ambition", "motivat", "hustle", "strong", "chase", "build"] },
    { id: "hope", name: "Hope & healing", color: "#34d399", words: ["hope", "heal", "light", "morning", "sun", "grow", "bloom", "soft", "gentle", "tomorrow", "peace", "warm", "breathe"] },
    { id: "mind", name: "Overthinking", color: "#60a5fa", words: ["think", "overthink", "mind", "brain", "worry", "anxious", "question", "why", "maybe", "remember", "wonder", "loop", "again"] },
    { id: "exist", name: "Existential", color: "#94a3b8", words: ["meaning", "exist", "universe", "soul", "death", "time", "truth", "world", "nothing", "everything", "alive", "human"] },
    { id: "misc", name: "Everyday & other", color: "#8b909a", words: [] },
  ];

  function tokenize(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9'\s-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2);
  }

  function similarity(aTokens, bTokens) {
    if (!aTokens.length || !bTokens.length) return 0;
    const sa = new Set(aTokens);
    const sb = new Set(bTokens);
    let inter = 0;
    sa.forEach((w) => {
      if (sb.has(w)) inter += 1;
    });
    return inter / (sa.size + sb.size - inter);
  }

  function classifyQuote(text, theme) {
    const hay = (String(text || "") + " " + String(theme || "")).toLowerCase();
    let best = CLUSTERS[CLUSTERS.length - 1];
    let bestScore = 0;
    CLUSTERS.forEach((c) => {
      let score = 0;
      c.words.forEach((w) => {
        if (hay.includes(w)) score += 1;
      });
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    });
    return best.id;
  }

  function localVoteCounts() {
    const votes = (state.explore.duel && state.explore.duel.votes) || {};
    return votes;
  }

  function localFavSet() {
    let favs = [];
    try {
      if (typeof loadSavedFavorites === "function") favs = loadSavedFavorites() || [];
    } catch (_) {}
    const set = new Set();
    favs.forEach((f) => {
      if (f && f.quote) set.add(String(f.quote).toLowerCase());
    });
    return set;
  }

  function buildUniverse() {
    const pool = mergedArchive();
    let items = pool.slice(0, 140);
    if (pool.length > 140) {
      const step = pool.length / 140;
      items = [];
      for (let i = 0; i < 140; i++) items.push(pool[Math.floor(i * step)]);
    }
    const u = state.universe;
    u.selected = null;
    u.hover = null;
    if (u.clusterFilter && !CLUSTERS.some((c) => c.id === u.clusterFilter)) u.clusterFilter = null;

    const clusterIndex = {};
    CLUSTERS.forEach((c, i) => {
      clusterIndex[c.id] = i;
    });
    const present = CLUSTERS.filter((c) => items.some((it) => classifyQuote(it.quote, it.theme) === c.id));
    const totalC = Math.max(1, present.length);
    const clusterCounts = {};
    items.forEach((it) => {
      const cid = classifyQuote(it.quote, it.theme);
      clusterCounts[cid] = (clusterCounts[cid] || 0) + 1;
    });
    u.clusterCounts = clusterCounts;

    const centers = {};
    present.forEach((c, i) => {
      const angle = (i / totalC) * Math.PI * 2 - Math.PI / 2;
      const R = 0.6;
      centers[c.id] = { x: Math.cos(angle) * R, y: Math.sin(angle) * R, angle };
    });

    const clusterSeen = {};
    const nodes = items.map((item, i) => {
      const cid = classifyQuote(item.quote, item.theme);
      const idx = clusterSeen[cid] || 0;
      clusterSeen[cid] = idx + 1;
      const center = centers[cid] || { x: 0, y: 0, angle: 0 };
      const golden = 2.399963;
      const r = idx === 0 ? 0 : 0.055 + 0.052 * Math.sqrt(idx);
      const theta = idx * golden + (clusterIndex[cid] || 0);
      const tokens = tokenize(item.quote);
      return {
        i,
        quote: item.quote,
        theme: item.theme,
        source: item.source,
        image: Boolean(item.image_source),
        ts: item.ts,
        timestamp: item.timestamp,
        cluster: cid,
        tokens,
        x: center.x + Math.cos(theta) * r * 1.15,
        y: center.y + Math.sin(theta) * r * 0.92,
        neighbors: [],
      };
    });

    // Edges: nearest 2 within cluster by token similarity, fallback by order.
    const byCluster = {};
    nodes.forEach((n) => {
      (byCluster[n.cluster] = byCluster[n.cluster] || []).push(n);
    });
    const edges = [];
    const edgeKeys = new Set();
    Object.keys(byCluster).forEach((cid) => {
      const list = byCluster[cid];
      list.forEach((n) => {
        const ranked = list
          .filter((o) => o !== n)
          .map((o) => ({ o, sim: similarity(n.tokens, o.tokens) }))
          .sort((a, b) => b.sim - a.sim || Math.abs(a.o.i - n.i) - Math.abs(b.o.i - n.i))
          .slice(0, 2);
        ranked.forEach(({ o, sim }) => {
          const key = Math.min(n.i, o.i) + "-" + Math.max(n.i, o.i);
          if (edgeKeys.has(key)) return;
          edgeKeys.add(key);
          edges.push({ a: n.i, b: o.i, w: 0.25 + sim });
          n.neighbors.push({ i: o.i, sim });
        });
      });
    });
    // A few cross-cluster bridges between very similar quotes.
    for (let i = 0; i < nodes.length && edges.length < nodes.length * 2.2; i++) {
      const n = nodes[i];
      let bestO = -1;
      let bestSim = 0;
      for (let j = 0; j < nodes.length; j++) {
        const o = nodes[j];
        if (o.cluster === n.cluster) continue;
        const sim = similarity(n.tokens, o.tokens);
        if (sim > bestSim) {
          bestSim = sim;
          bestO = j;
        }
      }
      if (bestO >= 0 && bestSim >= 0.16) {
        const a = Math.min(n.i, bestO);
        const b = Math.max(n.i, bestO);
        const key = a + "-" + b;
        if (!edgeKeys.has(key)) {
          edgeKeys.add(key);
          edges.push({ a, b, w: bestSim });
          n.neighbors.push({ i: bestO, sim: bestSim });
          nodes[bestO].neighbors.push({ i: n.i, sim: bestSim });
        }
      }
    }
    nodes.forEach((n) => n.neighbors.sort((a, b) => b.sim - a.sim));
    u.layout = nodes;
    u.edges = edges;
    u.zoom = 1;
    u.panX = 0;
    u.panY = 0;
    renderUniverseFilters();
    renderUniverseLegend();
    renderUniverseDetail();
    resizeUniverseCanvas();
    drawUniverse(0);
  }

  function renderUniverseFilters() {
    const box = $("lqUniverseFilters");
    if (!box) return;
    const u = state.universe;
    let html = '<button type="button" class="lq-chip' + (!u.clusterFilter ? " active" : "") + '" data-cluster="">All (' + u.layout.length + ")</button>";
    CLUSTERS.forEach((c) => {
      const count = (u.clusterCounts && u.clusterCounts[c.id]) || 0;
      if (!count) return;
      html +=
        '<button type="button" class="lq-chip' +
        (u.clusterFilter === c.id ? " active" : "") +
        '" data-cluster="' +
        c.id +
        '"><span class="lq-legend-dot" style="background:' +
        c.color +
        '"></span>' +
        esc(c.name) +
        " (" +
        count +
        ")</button>";
    });
    box.innerHTML = html;
  }

  function renderUniverseLegend() {
    const box = $("lqUniverseLegend");
    if (!box) return;
    const counts = state.universe.clusterCounts || {};
    box.innerHTML = CLUSTERS.filter((c) => counts[c.id])
      .map(
        (c) =>
          '<span class="lq-legend-item"><span class="lq-legend-dot" style="background:' + c.color + '"></span>' + esc(c.name) + "</span>"
      )
      .join("");
  }

  function universeSimilar(node, limit) {
    const u = state.universe;
    const map = new Map(node.neighbors.map((n) => [n.i, n.sim]));
    return u.layout
      .filter((o) => o !== node && (o.cluster === node.cluster || map.has(o.i)))
      .map((o) => ({ o, sim: map.has(o.i) ? map.get(o.i) : similarity(node.tokens, o.tokens) * 0.6 }))
      .sort((a, b) => b.sim - a.sim)
      .slice(0, limit || 6);
  }

  function renderUniverseDetail() {
    const box = $("lqUniverseDetail");
    if (!box) return;
    const u = state.universe;
    if (!u.layout.length) {
      box.innerHTML = '<div class="lq-empty">' + (state.archiveLoading ? "Loading quote universe…" : "No archived quotes yet. Publish or load posts to populate the universe.") + "</div>";
      return;
    }
    const node = u.layout.find((n) => n.i === u.selected);
    if (!node) {
      box.innerHTML =
        '<div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Universe overview</span><span class="lq-panel-sub">' +
        u.layout.length +
        " quotes · " +
        u.edges.length +
        " links</span></div>" +
        '<div class="lq-empty">Click any star to read the quote and discover its closest relatives. Each node is a published quote from your archive; links join quotes that share meaning, words or mood.</div>' +
        '<div class="lq-similar-list">' +
        CLUSTERS.filter((c) => (u.clusterCounts || {})[c.id])
          .map(
            (c) =>
              '<div class="lq-hall-row"><span class="lq-legend-dot" style="background:' +
              c.color +
              ';margin-top:5px;"></span><div class="lq-hall-body"><strong style="font-size:12px;font-weight:500;">' +
              esc(c.name) +
              '</strong><span class="lq-status">' +
              u.clusterCounts[c.id] +
              " quotes</span></div></div>"
          )
          .join("") +
        "</div>";
      return;
    }
    const cluster = CLUSTERS.find((c) => c.id === node.cluster) || CLUSTERS[CLUSTERS.length - 1];
    const related = universeSimilar(node, 6);
    const when = node.ts ? new Date(node.ts).toLocaleString() : "unknown date";
    box.innerHTML =
      '<div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot" style="background:' +
      cluster.color +
      ';box-shadow:0 0 10px ' +
      cluster.color +
      ';"></span>Selected quote</span><span class="lq-panel-sub">' +
      esc(cluster.name) +
      "</span></div>" +
      '<div class="lq-quote-card"><div class="lq-quote-text">' +
      esc(node.quote) +
      "</div>" +
      '<div class="lq-quote-tags"><span class="lq-tag">' +
      esc(String(node.theme || "quote").split("(")[0].trim()) +
      "</span>" +
      (node.source ? '<span class="lq-tag">' + esc(node.source) + "</span>" : "") +
      (node.image ? '<span class="lq-tag live">image</span>' : '<span class="lq-tag">text</span>') +
      "</div>" +
      '<div class="lq-quote-meta"><span>' +
      esc(when) +
      "</span></div>" +
      '<div class="lq-actions">' +
      '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="copy" data-lq-text="' + esc(node.quote) + '">Copy</button>' +
      '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="draft" data-lq-text="' + esc(node.quote) + '">Save draft</button>' +
      '<button type="button" class="lq-btn lq-btn-sm lq-btn-accent" data-lq-act="design" data-lq-text="' + esc(node.quote) + '">Design</button>' +
      '<button type="button" class="lq-btn lq-btn-sm" data-lq-uni-remix="' + esc(node.quote) + '">Remix</button>' +
      "</div></div>" +
      '<div class="lq-panel-head" style="margin-top:4px;"><span class="lq-panel-title">Closest relatives</span><span class="lq-panel-sub">' +
      related.length +
      " found</span></div>" +
      '<div class="lq-similar-list">' +
      (related.length
        ? related
            .map(
              (r) =>
                '<button type="button" class="lq-similar-item" data-lq-uni-node="' +
                r.o.i +
                '">' +
                esc(r.o.quote) +
                "<small>" +
                esc(String(r.o.theme || "quote").split("(")[0].trim()) +
                " · " +
                Math.round(r.sim * 100) +
                "% shared words</small></button>"
            )
            .join("")
        : '<div class="lq-empty">No close relatives found yet.</div>') +
      "</div>";
  }

  function resizeUniverseCanvas() {
    const canvas = $("lqUniverseCanvas");
    const stage = $("lqUniverseStage");
    if (!canvas || !stage) return;
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(280, Math.round(rect.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    state.universe.cssW = w;
    state.universe.cssH = h;
    state.universe.dpr = dpr;
  }

  function universeTransform() {
    const u = state.universe;
    const w = u.cssW || 600;
    const h = u.cssH || 480;
    const base = Math.min(w, h) * 0.43;
    return { cx: w / 2 + u.panX, cy: h / 2 + u.panY, scale: base * u.zoom };
  }

  function universeScreenPos(node) {
    const t = universeTransform();
    return { x: t.cx + node.x * t.scale, y: t.cy + node.y * t.scale };
  }

  function drawUniverse(ts) {
    const canvas = $("lqUniverseCanvas");
    if (!canvas) return;
    const u = state.universe;
    if (!u.cssW || !u.cssH) resizeUniverseCanvas();
    const ctx = canvas.getContext("2d");
    const dpr = u.dpr || 1;
    const w = u.cssW || 600;
    const h = u.cssH || 480;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const t = universeTransform();
    const time = ts || 0;
    const favs = localFavSet();
    const votes = localVoteCounts();
    const filter = u.clusterFilter;

    // Soft cluster halos
    CLUSTERS.forEach((c) => {
      const count = (u.clusterCounts || {})[c.id];
      if (!count) return;
      const nodes = u.layout.filter((n) => n.cluster === c.id);
      if (!nodes.length) return;
      let mx = 0;
      let my = 0;
      nodes.forEach((n) => {
        mx += n.x;
        my += n.y;
      });
      mx /= nodes.length;
      my /= nodes.length;
      const px = t.cx + mx * t.scale;
      const py = t.cy + my * t.scale;
      const rad = t.scale * (0.1 + 0.022 * Math.sqrt(count));
      const active = !filter || filter === c.id;
      const grad = ctx.createRadialGradient(px, py, 0, px, py, Math.max(12, rad));
      grad.addColorStop(0, c.color + (active ? "22" : "0a"));
      grad.addColorStop(1, c.color + "00");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(12, rad), 0, Math.PI * 2);
      ctx.fill();
      if (active && u.zoom > 0.85) {
        ctx.fillStyle = c.color + "cc";
        ctx.font = "500 10px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(c.name.toUpperCase(), px, py - rad - 14);
      }
    });

    // Edges
    ctx.lineWidth = 1;
    u.edges.forEach((e) => {
      const a = u.layout[e.a];
      const b = u.layout[e.b];
      if (!a || !b) return;
      const active = !filter || (a.cluster === filter && b.cluster === filter) || a.cluster === filter || b.cluster === filter;
      if (!active) return;
      const pa = universeScreenPos(a);
      const pb = universeScreenPos(b);
      const selectedLink = u.selected != null && (u.selected === e.a || u.selected === e.b);
      const hoverLink = u.hover != null && (u.hover === e.a || u.hover === e.b);
      const ca = (CLUSTERS.find((c) => c.id === a.cluster) || CLUSTERS[CLUSTERS.length - 1]).color;
      ctx.strokeStyle = selectedLink || hoverLink ? ca + "88" : ca + "26";
      ctx.lineWidth = selectedLink ? 1.6 : hoverLink ? 1.2 : 0.8;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    });

    // Nodes
    u.layout.forEach((n) => {
      const p = universeScreenPos(n);
      n.sx = p.x;
      n.sy = p.y;
      if (p.x < -30 || p.y < -30 || p.x > w + 30 || p.y > h + 30) return;
      const c = CLUSTERS.find((cl) => cl.id === n.cluster) || CLUSTERS[CLUSTERS.length - 1];
      const active = !filter || n.cluster === filter;
      const isSel = u.selected === n.i;
      const isHover = u.hover === n.i;
      const isFav = favs.has(n.quote.toLowerCase());
      const boost = (votes[n.quote] || 0) + (isFav ? 1 : 0);
      const pulse = 0.5 + 0.5 * Math.sin(time / 900 + n.i * 0.7);
      const baseR = 3.6 + Math.min(4.5, boost * 1.4) + (n.quote.length > 120 ? 1.2 : 0);
      const r = (isSel || isHover ? baseR + 2.5 : baseR) * Math.min(1.35, Math.max(0.8, 0.8 + u.zoom * 0.2));
      ctx.globalAlpha = active ? 1 : 0.12;
      if (isSel || isHover) {
        ctx.beginPath();
        ctx.fillStyle = c.color + "30";
        ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (u.zoom > 0.9 && active) {
        ctx.beginPath();
        ctx.fillStyle = c.color + "12";
        ctx.arc(p.x, p.y, r * (1.8 + pulse * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.fillStyle = c.color;
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      if (isSel || isHover) {
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
      }
      if (isFav) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(p.x + r * 0.8, p.y - r * 0.8, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  }

  function universeLoop(ts) {
    const u = state.universe;
    if (state.view !== "universe" || !state.initialized) {
      u.raf = 0;
      return;
    }
    if (!u.t0) u.t0 = ts;
    drawUniverse(ts - u.t0);
    u.raf = window.requestAnimationFrame(universeLoop);
  }

  function startUniverseLoop() {
    const u = state.universe;
    if (u.raf) return;
    u.raf = window.requestAnimationFrame(universeLoop);
  }

  function selectUniverseNode(i, center) {
    const u = state.universe;
    u.selected = i;
    const node = u.layout.find((n) => n.i === i);
    if (node && center) {
      const t = universeTransform();
      u.panX += -node.x * t.scale;
      u.panY += -node.y * t.scale;
      if (u.zoom < 1.25) u.zoom = 1.25;
    }
    renderUniverseDetail();
    drawUniverse(performance.now() - (u.t0 || 0));
  }

  function setupUniverse() {
    const stage = $("lqUniverseStage");
    const canvas = $("lqUniverseCanvas");
    const tooltip = $("lqUniverseTooltip");
    if (!stage || !canvas) return;
    const pointers = new Map();
    let pinch = null;

    const findNodeAt = (mx, my) => {
      const u = state.universe;
      let best = null;
      let bestD = 16;
      u.layout.forEach((n) => {
        if (u.clusterFilter && n.cluster !== u.clusterFilter) return;
        const p = universeScreenPos(n);
        const d = Math.hypot(p.x - mx, p.y - my);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      });
      return best;
    };
    const showTooltip = (node, mx, my) => {
      if (!tooltip) return;
      if (!node) {
        tooltip.classList.remove("show");
        return;
      }
      tooltip.innerHTML = esc(node.quote) + '<span class="lq-muted">' + esc(String(node.theme || "quote").split("(")[0].trim()) + "</span>";
      tooltip.style.left = clamp(mx, 130, (state.universe.cssW || 600) - 130) + "px";
      tooltip.style.top = Math.max(70, my - 8) + "px";
      tooltip.classList.add("show");
    };

    const localPoint = (e) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    canvas.addEventListener("pointerdown", (e) => {
      const pt = localPoint(e);
      pointers.set(e.pointerId, pt);
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (_) {}
      const u = state.universe;
      if (pointers.size === 1) {
        u.drag = { startX: pt.x, startY: pt.y, panX: u.panX, panY: u.panY, moved: false };
        u.hover = null;
        showTooltip(null);
      } else if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const base = Math.min(u.cssW || 600, u.cssH || 480) * 0.43;
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const cx0 = (u.cssW || 600) / 2 + u.panX;
        const cy0 = (u.cssH || 480) / 2 + u.panY;
        pinch = {
          dist: Math.max(1, dist),
          zoom: u.zoom,
          panX: u.panX,
          panY: u.panY,
          wx: (midX - cx0) / (base * u.zoom),
          wy: (midY - cy0) / (base * u.zoom),
          midX,
          midY,
        };
        u.drag = null;
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      const u = state.universe;
      const pt = localPoint(e);
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, pt);
      if (pinch && pointers.size >= 2) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const base = Math.min(u.cssW || 600, u.cssH || 480) * 0.43;
        const zoom = clamp(pinch.zoom * (dist / pinch.dist), 0.45, 4);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const scale1 = base * zoom;
        u.zoom = zoom;
        u.panX = midX - (u.cssW || 600) / 2 - pinch.wx * scale1;
        u.panY = midY - (u.cssH || 480) / 2 - pinch.wy * scale1;
        return;
      }
      if (u.drag) {
        const dx = pt.x - u.drag.startX;
        const dy = pt.y - u.drag.startY;
        if (Math.hypot(dx, dy) > 5) u.drag.moved = true;
        u.panX = u.drag.panX + dx;
        u.panY = u.drag.panY + dy;
        return;
      }
      if (e.pointerType === "mouse") {
        const node = findNodeAt(pt.x, pt.y);
        if (node) {
          if (u.hover !== node.i) u.hover = node.i;
          showTooltip(node, pt.x, pt.y);
        } else {
          u.hover = null;
          showTooltip(null);
        }
      }
    });

    const endPointer = (e) => {
      const u = state.universe;
      const pt = localPoint(e);
      const wasDrag = u.drag;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (wasDrag && pointers.size === 0) {
        u.drag = null;
        if (!wasDrag.moved) {
          const node = findNodeAt(pt.x, pt.y);
          if (node) selectUniverseNode(node.i, false);
          else {
            u.selected = null;
            renderUniverseDetail();
          }
        }
      }
    };
    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", (e) => {
      pointers.delete(e.pointerId);
      pinch = null;
      state.universe.drag = null;
    });
    canvas.addEventListener("pointerleave", () => {
      state.universe.hover = null;
      showTooltip(null);
    });
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const u = state.universe;
        const pt = localPoint(e);
        const t = universeTransform();
        const wx = (pt.x - t.cx) / t.scale;
        const wy = (pt.y - t.cy) / t.scale;
        const factor = Math.exp(-e.deltaY * 0.0012);
        u.zoom = clamp(u.zoom * factor, 0.45, 4);
        const scale2 = Math.min(u.cssW || 600, u.cssH || 480) * 0.43 * u.zoom;
        u.panX = pt.x - (u.cssW || 600) / 2 - wx * scale2;
        u.panY = pt.y - (u.cssH || 480) / 2 - wy * scale2;
      },
      { passive: false }
    );

    const filters = $("lqUniverseFilters");
    if (filters) {
      filters.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-cluster]");
        if (!btn) return;
        state.universe.clusterFilter = btn.dataset.cluster || null;
        state.universe.selected = null;
        renderUniverseFilters();
        renderUniverseDetail();
        drawUniverse(0);
      });
    }
    const detail = $("lqUniverseDetail");
    if (detail) {
      detail.addEventListener("click", (e) => {
        const nodeBtn = e.target.closest("[data-lq-uni-node]");
        if (nodeBtn) selectUniverseNode(Number(nodeBtn.dataset.lqUniNode), true);
        const remixBtn = e.target.closest("[data-lq-uni-remix]");
        if (remixBtn) {
          const q = remixBtn.dataset.lqUniRemix || "";
          setView("explore");
          selectExploreTab("remix");
          const input = $("lqRemixInput");
          if (input) input.value = q;
          state.explore.remixText = q;
        }
      });
    }
    const resetBtn = $("lqUniverseReset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        const u = state.universe;
        u.zoom = 1;
        u.panX = 0;
        u.panY = 0;
        u.clusterFilter = null;
        renderUniverseFilters();
        drawUniverse(0);
      });
    }
    const reloadBtn = $("lqUniverseReload");
    if (reloadBtn) {
      reloadBtn.addEventListener("click", async () => {
        reloadBtn.disabled = true;
        toast("Reloading archive…");
        await ensureArchive(true);
        buildUniverse();
        reloadBtn.disabled = false;
        toast("Universe rebuilt from " + state.archive.length + " archived posts");
      });
    }
    if (window.ResizeObserver) {
      try {
        new ResizeObserver(() => {
          if (state.view === "universe") {
            resizeUniverseCanvas();
            drawUniverse(performance.now() - (state.universe.t0 || 0));
          }
        }).observe(stage);
      } catch (_) {}
    } else {
      window.addEventListener("resize", () => {
        if (state.view === "universe") {
          resizeUniverseCanvas();
          drawUniverse(0);
        }
      });
    }
    onViewHooks.universe = () => {
      resizeUniverseCanvas();
      drawUniverse(0);
      startUniverseLoop();
      if (!state.universe.layout.length) {
        if (state.archiveLoaded) buildUniverse();
        else ensureArchive().then(() => buildUniverse());
      }
    };
  }

  /* ------------------------------ Explore tools ------------------------------ */
  const CHALLENGE_PROMPTS = [
    "Write a two-line quote about a place you only miss at night.",
    "Describe a feeling using only weather imagery.",
    "Write something honest about being tired of pretending to be fine.",
    "Capture the exact moment you realize someone is gone.",
    "Write a funny but painfully true line about adulthood.",
    "Turn a small everyday annoyance into a quiet life lesson.",
    "Write a quote about starting over without making it sound like a motivational poster.",
    "Describe love as something ordinary people do on ordinary days.",
    "Write one line about the gap between who you are and who you show people.",
    "Write a quote about time using a kitchen or household object.",
    "Describe hope as a very small, stubborn thing.",
    "Write something you would only admit in a note to yourself at 2am.",
  ];
  const TONE_LEXICON = {
    longing: ["miss", "missing", "wait", "waiting", "distance", "far", "remember", "memory", "still", "reach", "quiet", "soft", "photo", "voice"],
    heartbreak: ["heart", "broken", "break", "left", "leave", "goodbye", "tears", "cry", "ache", "hurt", "wound", "scar", "lost", "empty", "gone"],
    solitude: ["alone", "lonely", "silence", "quiet", "night", "midnight", "dark", "room", "door", "window", "sleep", "3am", "2am", "bed"],
    hope: ["hope", "light", "morning", "sun", "tomorrow", "start", "begin", "grow", "bloom", "heal", "warm", "breathe", "try", "again"],
    humor: ["funny", "joke", "laugh", "dead", "die", "adult", "coffee", "monday", "work", "boss", "email", "chaos", "hell", "drama", "wifi"],
    anger: ["angry", "mad", "hate", "rage", "sick", "tired", "enough", "fight", "scream", "burn", "broken", "lie", "liars", "shut"],
    reflection: ["think", "thought", "mind", "wonder", "question", "meaning", "life", "truth", "time", "maybe", "perhaps", "realize", "learn"],
    ambition: ["dream", "goal", "win", "build", "start", "grind", "future", "strong", "chase", "rise", "better", "prove", "hungry", "work"],
  };

  function todayKey(d) {
    const dt = d || new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const day = String(dt.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }
  function dayOfYear(d) {
    const dt = d || new Date();
    const start = new Date(dt.getFullYear(), 0, 0);
    return Math.floor((dt - start) / 86400000);
  }

  /* --- Roulette --- */
  function spinRoulette() {
    const pool = allQuotePool();
    const ex = state.explore;
    if (!pool.length) {
      $("lqRouletteQuote").textContent = "No quotes available yet — archive and drafts are both empty.";
      return;
    }
    let candidates = pool.filter((p) => !ex.rouletteSeen.includes(p.text));
    if (!candidates.length) {
      ex.rouletteSeen = [];
      candidates = pool;
    }
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    ex.rouletteSeen.push(pick.text);
    if (ex.rouletteSeen.length > Math.max(5, Math.floor(pool.length * 0.7))) ex.rouletteSeen.shift();
    ex.roulette = pick;
    $("lqRouletteQuote").textContent = "“" + pick.text + "”";
    const meta = $("lqRouletteMeta");
    if (meta) meta.textContent = String(pick.meta.theme || "quote").split("(")[0].trim() + " · " + (pick.meta.source || "local");
    const copyBtn = $("lqRouletteCopy");
    const saveBtn = $("lqRouletteSave");
    const designBtn = $("lqRouletteDesign");
    if (copyBtn) copyBtn.dataset.lqText = pick.text;
    if (saveBtn) saveBtn.dataset.lqText = pick.text;
    if (designBtn) designBtn.dataset.lqText = pick.text;
  }

  /* --- Daily challenge --- */
  function challengeStore() {
    return readLS(LS.challenge, { entries: {} });
  }
  function challengeStreak(entries) {
    let streak = 0;
    const cur = new Date();
    // Allow yesterday to anchor the streak if today isn't done yet.
    if (!entries[todayKey(cur)]) cur.setDate(cur.getDate() - 1);
    for (let i = 0; i < 400; i++) {
      const k = todayKey(cur);
      if (entries[k] && String(entries[k].text || "").trim()) {
        streak += 1;
        cur.setDate(cur.getDate() - 1);
      } else break;
    }
    return streak;
  }
  function renderChallenge() {
    const promptEl = $("lqChallengePrompt");
    if (!promptEl) return;
    const prompt = CHALLENGE_PROMPTS[dayOfYear() % CHALLENGE_PROMPTS.length];
    const stored = challengeStore();
    const entries = stored.entries || {};
    const key = todayKey();
    promptEl.innerHTML = "<strong>Today · " + esc(key) + "</strong><br/>" + esc(prompt);
    const input = $("lqChallengeInput");
    if (input && entries[key] && input.value.trim() !== entries[key].text) {
      if (!input.dataset.touched) input.value = entries[key].text;
    }
    const streak = challengeStreak(entries);
    const streakEl = $("lqChallengeStreak");
    if (streakEl) {
      const total = Object.keys(entries).filter((k) => entries[k] && String(entries[k].text || "").trim()).length;
      streakEl.textContent = streak + " day streak · " + total + " total";
    }
    const hist = $("lqChallengeHistory");
    if (hist) {
      const keys = Object.keys(entries)
        .filter((k) => entries[k] && String(entries[k].text || "").trim())
        .sort((a, b) => (a < b ? 1 : -1))
        .slice(0, 12);
      if (!keys.length) {
        hist.innerHTML = '<div class="lq-empty">No challenge entries yet. Respond to today\'s prompt and save it here.</div>';
      } else {
        hist.innerHTML = keys
          .map(
            (k) =>
              '<div class="lq-draft-row"><div><div class="lq-quote-text" style="font-size:15px;">' +
              esc(entries[k].text) +
              '</div><div class="lq-draft-meta"><span>' +
              esc(k) +
              "</span></div></div>" +
              '<div class="lq-draft-actions"><button type="button" class="lq-btn lq-btn-sm" data-lq-act="copy" data-lq-text="' +
              esc(entries[k].text) +
              '">Copy</button><button type="button" class="lq-btn lq-btn-sm lq-btn-accent" data-lq-act="design" data-lq-text="' +
              esc(entries[k].text) +
              '">Design</button></div></div>'
          )
          .join("");
      }
    }
  }
  function saveChallenge() {
    const input = $("lqChallengeInput");
    const status = $("lqChallengeStatus");
    const text = input ? input.value.trim() : "";
    if (!text) {
      if (status) {
        status.textContent = "Write a response first.";
        status.className = "lq-status err";
      }
      return;
    }
    const stored = challengeStore();
    stored.entries = stored.entries || {};
    stored.entries[todayKey()] = { text, at: nowISO(), prompt: CHALLENGE_PROMPTS[dayOfYear() % CHALLENGE_PROMPTS.length] };
    writeLS(LS.challenge, stored);
    if (input) input.dataset.touched = "1";
    renderChallenge();
    if (status) {
      status.textContent = "Saved today's entry.";
      status.className = "lq-status ok";
    }
    renderHome();
  }

  /* --- Quote vs Quote --- */
  function duelStore() {
    const d = state.explore.duel;
    if (!d || typeof d !== "object") {
      state.explore.duel = { a: null, b: null, votes: {}, history: [] };
    }
    const s = state.explore.duel;
    s.votes = s.votes && typeof s.votes === "object" ? s.votes : {};
    s.history = Array.isArray(s.history) ? s.history : [];
    return s;
  }
  function pickDuelPair() {
    const pool = allQuotePool();
    const d = duelStore();
    d.roundVoted = false;
    d.winner = null;
    if (pool.length < 2) {
      d.a = null;
      d.b = null;
      return;
    }
    let tries = 0;
    let a = null;
    let b = null;
    while (tries < 30) {
      a = pool[Math.floor(Math.random() * pool.length)];
      b = pool[Math.floor(Math.random() * pool.length)];
      if (a.text !== b.text) break;
      tries += 1;
    }
    if (!a || !b || a.text === b.text) {
      const i = Math.floor(Math.random() * pool.length);
      a = pool[i];
      b = pool[(i + 1) % pool.length];
    }
    d.a = { text: a.text, theme: a.meta.theme || "quote" };
    d.b = { text: b.text, theme: b.meta.theme || "quote" };
    writeLS(LS.duel, { a: d.a, b: d.b, votes: d.votes, history: d.history.slice(-200) });
  }
  function renderDuel() {
    const d = duelStore();
    if (!d.a || !d.b) {
      if (allQuotePool().length >= 2) {
        pickDuelPair();
      } else {
        const a = $("lqDuelA");
        const b = $("lqDuelB");
        if (a) a.querySelector(".lq-quote-text").textContent = "Need at least two quotes in the archive or drafts.";
        if (b) b.querySelector(".lq-quote-text").textContent = "—";
        return;
      }
    }
    const cardA = $("lqDuelA");
    const cardB = $("lqDuelB");
    const status = $("lqDuelStatus");
    if (cardA) {
      cardA.disabled = Boolean(d.roundVoted);
      cardA.classList.toggle("winner", d.roundVoted && d.winner === "a");
      cardA.querySelector(".lq-quote-text").textContent = "“" + d.a.text + "”";
      cardA.querySelector(".lq-tag").textContent = String(d.a.theme || "quote").split("(")[0].trim();
    }
    if (cardB) {
      cardB.disabled = Boolean(d.roundVoted);
      cardB.classList.toggle("winner", d.roundVoted && d.winner === "b");
      cardB.querySelector(".lq-quote-text").textContent = "“" + d.b.text + "”";
      cardB.querySelector(".lq-tag").textContent = String(d.b.theme || "quote").split("(")[0].trim();
    }
    if (status) status.textContent = d.roundVoted ? "Vote recorded — pick New matchup." : "Pick the line that hits harder";
    const stats = $("lqDuelStats");
    if (stats) {
      const rows = Object.keys(d.votes)
        .map((q) => ({ q, n: d.votes[q] }))
        .filter((r) => r.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 6);
      const total = Object.keys(d.votes).reduce((sum, k) => sum + (d.votes[k] || 0), 0);
      stats.innerHTML = rows.length
        ? '<div class="lq-panel-head"><span class="lq-panel-title">Your local leaderboard</span><span class="lq-panel-sub">' +
          total +
          " total votes</span></div>" +
          rows
            .map(
              (r, i) =>
                '<div class="lq-draft-row"><span class="lq-mono" style="color:var(--live);">#' +
                (i + 1) +
                '</span><div style="flex:1;min-width:0;"><div class="lq-quote-text" style="font-size:14px;">' +
                esc(r.q) +
                '</div></div><span class="lq-tag live">' +
                r.n +
                " vote" +
                (r.n === 1 ? "" : "s") +
                "</span></div>"
            )
            .join("")
        : '<div class="lq-empty">No votes yet. Pick a winner above to start your local leaderboard.</div>';
    }
  }
  function voteDuel(side) {
    const d = duelStore();
    if (!d.a || !d.b || d.roundVoted) return;
    const winner = side === "a" ? d.a : d.b;
    const loser = side === "a" ? d.b : d.a;
    d.votes[winner.text] = (d.votes[winner.text] || 0) + 1;
    d.history.push({ winner: winner.text, loser: loser.text, at: nowISO() });
    d.history = d.history.slice(-200);
    d.roundVoted = true;
    d.winner = side;
    writeLS(LS.duel, { a: d.a, b: d.b, votes: d.votes, history: d.history });
    renderDuel();
    if (state.view === "explore" && state.explore.tab === "hall") renderHall();
  }

  /* --- Hall of Fame --- */
  function renderHall() {
    const box = $("lqHallList");
    if (!box) return;
    const d = duelStore();
    const map = new Map();
    const ensure = (quote, theme) => {
      const key = String(quote || "").toLowerCase();
      if (!key) return null;
      if (!map.has(key)) map.set(key, { quote: String(quote), theme: theme || "quote", score: 0, fav: false, votes: 0 });
      return map.get(key);
    };
    let favs = [];
    try {
      if (typeof loadSavedFavorites === "function") favs = loadSavedFavorites() || [];
    } catch (_) {}
    favs.forEach((f) => {
      if (!f || !f.quote) return;
      const e = ensure(f.quote, f.theme);
      if (e && !e.fav) {
        e.fav = true;
        e.score += 2;
      }
    });
    Object.keys(d.votes).forEach((q) => {
      const n = Number(d.votes[q]) || 0;
      if (n <= 0) return;
      const e = ensure(q, "quote");
      if (e) {
        e.votes += n;
        e.score += n;
      }
    });
    const ranked = Array.from(map.values()).sort((a, b) => b.score - a.score || b.votes - a.votes || a.quote.localeCompare(b.quote)).slice(0, 12);
    if (!ranked.length) {
      box.innerHTML =
        '<div class="lq-empty">The Hall of Fame is empty because there is no engagement data yet. Save quotes as favourites (☆) or vote in Quote vs Quote, and your highest-rated lines will appear here.</div>' +
        '<div class="lq-actions"><button type="button" class="lq-btn" data-lq-tab="duel">Vote in Quote vs Quote</button><button type="button" class="lq-btn" data-lq-nav="archive">Browse Archive</button></div>';
      return;
    }
    box.innerHTML = ranked
      .map(
        (e, i) =>
          '<div class="lq-hall-row"><span class="lq-hall-rank">#' +
          (i + 1) +
          '</span><div class="lq-hall-body"><div class="lq-quote-text">' +
          esc(e.quote) +
          '</div><div class="lq-quote-tags"><span class="lq-tag">' +
          esc(String(e.theme || "quote").split("(")[0].trim()) +
          "</span>" +
          (e.fav ? '<span class="lq-tag live">★ favourite</span>' : "") +
          (e.votes ? '<span class="lq-tag live">' + e.votes + " battle win" + (e.votes === 1 ? "" : "s") + "</span>" : "") +
          '<span class="lq-tag">score ' +
          e.score +
          "</span></div>" +
          '<div class="lq-actions"><button type="button" class="lq-btn lq-btn-sm" data-lq-act="copy" data-lq-text="' +
          esc(e.quote) +
          '">Copy</button><button type="button" class="lq-btn lq-btn-sm lq-btn-accent" data-lq-act="design" data-lq-text="' +
          esc(e.quote) +
          '">Design</button></div></div></div>'
      )
      .join("");
  }

  /* --- Quote DNA --- */
  function analyzeDna(text) {
    const raw = String(text || "").trim();
    const words = raw.match(/[A-Za-z0-9'’-]+/g) || [];
    const sentences = raw.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
    const lower = raw.toLowerCase();
    const wordLower = words.map((w) => w.toLowerCase());
    const uniqueRatio = words.length ? new Set(wordLower).size / words.length : 0;
    const avgWord = words.length ? wordLower.reduce((a, w) => a + w.length, 0) / words.length : 0;
    const tones = {};
    Object.keys(TONE_LEXICON).forEach((tone) => {
      let score = 0;
      const hits = [];
      TONE_LEXICON[tone].forEach((kw) => {
        if (lower.includes(kw)) {
          score += 1;
          hits.push(kw);
        }
      });
      if (score > 0) tones[tone] = { score, hits };
    });
    // Light heuristics from punctuation and structure.
    const traits = [];
    if (/^[a-z]/.test(raw)) traits.push("lowercase opening");
    if (!/[.!?…]["'”’)]*$/.test(raw)) traits.push("ends without punctuation");
    if (/\b(i|me|my|mine|myself)\b/i.test(raw)) traits.push("first-person confession");
    if (/\b(you|your|yours)\b/i.test(raw)) traits.push("speaks directly to someone");
    if (/\?/.test(raw)) traits.push("rhetorical question");
    if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(raw)) traits.push("uses an emoji");
    if (words.length <= 12) traits.push("short and punchy");
    else if (words.length >= 28) traits.push("unfolds like a micro-story");
    if (/\b(but|though|yet|however)\b/i.test(raw)) traits.push("uses contrast / turn");
    if (/\b(2am|3am|midnight|night|moon|stars)\b/i.test(raw)) traits.push("night-time imagery");
    if (/\b(rain|window|ocean|sea|river|water|storm)\b/i.test(raw)) traits.push("weather / water imagery");
    if (/\b(always|never|everyone|nobody|nothing|everything)\b/i.test(raw)) traits.push("absolutes for emphasis");
    if (/(.)\1{2,}/.test(raw)) traits.push("stretched letters for tone");
    const ranked = Object.keys(tones)
      .map((t) => ({ tone: t, ...tones[t] }))
      .sort((a, b) => b.score - a.score);
    const maxScore = ranked.length ? ranked[0].score : 0;
    return {
      chars: raw.length,
      charsNoSpaces: raw.replace(/\s+/g, "").length,
      words: words.length,
      sentences: Math.max(1, sentences.length),
      avgWord,
      uniqueRatio,
      ranked,
      maxScore,
      traits,
      wordLower,
    };
  }
  function renderDna() {
    const input = $("lqDnaInput");
    const box = $("lqDnaResult");
    const text = input ? input.value.trim() : "";
    if (!box) return;
    if (text.split(/\s+/).filter(Boolean).length < 3) {
      box.innerHTML = '<div class="lq-status err" style="margin-top:4px;">Add at least a few words to analyse.</div>';
      return;
    }
    const a = analyzeDna(text);
    const tonesHtml = a.ranked.length
      ? a.ranked
          .slice(0, 5)
          .map(
            (t) =>
              '<div class="lq-meter-row"><span>' +
              esc(t.tone) +
              '</span><div class="lq-meter-track"><div class="lq-meter-fill" style="width:' +
              Math.round((t.score / Math.max(1, a.maxScore)) * 100) +
              '%"></div></div><span class="lq-meter-val">' +
              t.score +
              "</span></div>"
          )
          .join("")
      : '<div class="lq-empty">No strong emotion keywords found — this quote leans on plain language and structure rather than loaded words.</div>';
    box.innerHTML =
      '<div class="lq-dna-summary" style="margin-top:4px;"><div class="lq-mini-stat"><strong>' +
      a.words +
      "</strong><span>words</span></div><div class=\"lq-mini-stat\"><strong>" +
      a.chars +
      "</strong><span>characters</span></div><div class=\"lq-mini-stat\"><strong>" +
      a.avgWord.toFixed(1) +
      "</strong><span>avg word len</span></div><div class=\"lq-mini-stat\"><strong>" +
      Math.round(a.uniqueRatio * 100) +
      "%</strong><span>vocabulary variety</span></div></div>" +
      '<div class="lq-panel-head" style="margin-top:16px;"><span class="lq-panel-title">Emotional tone</span><span class="lq-panel-sub">keyword presence, local heuristic</span></div>' +
      '<div class="lq-meter-list">' +
      tonesHtml +
      "</div>" +
      '<div class="lq-panel-head" style="margin-top:16px;"><span class="lq-panel-title">Writing style</span><span class="lq-panel-sub">' +
      a.traits.length +
      " traits</span></div>" +
      '<div class="lq-quote-tags">' +
      (a.traits.length ? a.traits.map((t) => '<span class="lq-tag">' + esc(t) + "</span>").join("") : '<span class="lq-tag">clean neutral structure</span>') +
      "</div>" +
      '<div class="lq-note" style="margin-top:12px;">DNA is a transparent local analysis of words, punctuation and rhythm — it is not an AI judgement.</div>';
  }

  /* --- Remix --- */
  function renderRemixPersonas() {
    const box = $("lqRemixPersonas");
    if (!box) return;
    box.innerHTML = personaGridHtml(state.explore.remixPersonality, false);
  }
  async function runRemix() {
    const ex = state.explore;
    const input = $("lqRemixInput");
    const text = input ? input.value.trim() : "";
    const status = $("lqRemixStatus");
    const btn = $("lqRemixRun");
    const results = $("lqRemixResults");
    if (!text) {
      if (status) {
        status.textContent = "Paste a quote to remix first.";
        status.className = "lq-status err";
      }
      return;
    }
    if (!ex.remixPersonality) {
      if (status) {
        status.textContent = "Pick a target personality.";
        status.className = "lq-status err";
      }
      return;
    }
    if (ex.remixBusy) return;
    ex.remixBusy = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Remixing…";
    }
    if (status) {
      status.textContent = "Rewriting in a new voice…";
      status.className = "lq-status";
    }
    try {
      const data = await lemoAI({ action: "transform", operation: "remix", text, personality: ex.remixPersonality, count: 3 });
      const texts = data.quotes.map((q) => (typeof q === "string" ? q : q && q.text)).filter(Boolean);
      ex.remixResults = texts;
      GENERATED.addMany(texts, { kind: "remix", personality: ex.remixPersonality, topic: text.slice(0, 120) });
      if (results) results.innerHTML = texts.map((t) => createQuoteCardHtml(t, { small: true, transform: false, personality: ex.remixPersonality })).join("");
      if (status) {
        status.textContent = "Remixed via " + (data.provider || "AI") + ".";
        status.className = "lq-status ok";
      }
      renderHome();
    } catch (err) {
      if (status) {
        status.textContent = err && err.message ? err.message : "Remix failed.";
        status.className = "lq-status err";
      }
    } finally {
      ex.remixBusy = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Remix";
      }
    }
  }

  /* --- Originality checker --- */
  function normalizeText(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  function checkOriginality() {
    const input = $("lqOrigInput");
    const box = $("lqOrigResult");
    const raw = input ? input.value.trim() : "";
    if (!box) return;
    if (raw.split(/\s+/).filter(Boolean).length < 2) {
      box.innerHTML = '<div class="lq-status err" style="margin-top:4px;">Type a quote to check first.</div>';
      return;
    }
    const norm = normalizeText(raw);
    const tokens = tokenize(raw);
    const pool = allQuotePool();
    const matches = [];
    let exact = null;
    pool.forEach((p) => {
      const pn = normalizeText(p.text);
      if (!pn) return;
      if (pn === norm) {
        exact = p;
        return;
      }
      const sim = similarity(tokens, tokenize(p.text));
      const contained = (pn.length > 18 && (norm.includes(pn) || pn.includes(norm))) ? 0.9 : 0;
      const score = Math.max(sim, contained);
      if (score >= 0.22) matches.push({ text: p.text, score, source: p.meta.source || "archive", theme: p.meta.theme || "quote" });
    });
    matches.sort((a, b) => b.score - a.score);
    const top = matches.slice(0, 5);
    if (exact) {
      box.innerHTML =
        '<div class="lq-verdict err" style="margin-top:4px;">✖ Exact duplicate found in your existing archive</div>' +
        '<div class="lq-orig-list" style="margin-top:10px;"><div class="lq-orig-match hot"><div class="lq-quote-text">' +
        esc(exact.text) +
        '</div><div class="lq-quote-tags"><span class="lq-tag live">100% match</span><span class="lq-tag">' +
        esc(exact.meta.source || "archive") +
        "</span></div></div></div>";
      return;
    }
    const best = top.length ? top[0].score : 0;
    let verdict;
    if (best >= 0.6) verdict = '<div class="lq-verdict err" style="margin-top:4px;">⚠ Near-duplicate — over ' + Math.round(best * 100) + "% word overlap</div>";
    else if (best >= 0.4) verdict = '<div class="lq-verdict warn" style="margin-top:4px;">◐ Similar wording found (' + Math.round(best * 100) + "% overlap) — consider a fresh angle</div>";
    else verdict = '<div class="lq-verdict ok" style="margin-top:4px;">✔ Looks original against your archive (' + pool.length + " quotes checked)</div>";
    box.innerHTML =
      verdict +
      (top.length
        ? '<div class="lq-panel-head" style="margin-top:14px;"><span class="lq-panel-title">Closest existing quotes</span><span class="lq-panel-sub">word overlap</span></div><div class="lq-orig-list">' +
          top
            .map(
              (m) =>
                '<div class="lq-orig-match' +
                (m.score >= 0.4 ? " hot" : "") +
                '"><div class="lq-quote-text">' +
                esc(m.text) +
                '</div><div class="lq-quote-tags"><span class="lq-tag' +
                (m.score >= 0.4 ? " live" : "") +
                '">' +
                Math.round(m.score * 100) +
                "% overlap</span><span class=\"lq-tag\">" +
                esc(m.source) +
                "</span></div></div>"
            )
            .join("") +
          "</div>"
        : '<div class="lq-note" style="margin-top:12px;">No other quote in your archive shares enough vocabulary to flag. This checks only your local archive, drafts and generated library — not the whole internet.</div>');
  }

  /* --- Voice-to-Quote --- */
  async function polishVoice() {
    const ex = state.explore;
    const input = $("lqVoiceInput");
    const status = $("lqVoiceStatus");
    const box = $("lqVoiceResults");
    const btn = $("lqVoicePolish");
    const raw = input ? input.value.trim() : "";
    if (!raw) {
      if (status) {
        status.textContent = "Record or type a rough thought first.";
        status.className = "lq-status err";
      }
      return;
    }
    if (ex.voiceBusy) return;
    ex.voiceBusy = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Polishing…";
    }
    if (status) {
      status.textContent = "Turning your thought into a quote…";
      status.className = "lq-status";
    }
    try {
      const data = await lemoAI({
        action: "transform",
        operation: "polish",
        text: raw,
        personality: state.create.personality || undefined,
        count: 3,
      });
      const texts = data.quotes.map((q) => (typeof q === "string" ? q : q && q.text)).filter(Boolean);
      ex.voiceResults = texts;
      GENERATED.addMany(texts, { kind: "voice", personality: state.create.personality || "neutral", topic: raw.slice(0, 120) });
      if (box) box.innerHTML = texts.map((t) => createQuoteCardHtml(t, { small: true, transform: false })).join("");
      if (status) {
        status.textContent = "Polished via " + (data.provider || "AI") + ".";
        status.className = "lq-status ok";
      }
      renderHome();
    } catch (err) {
      if (status) {
        status.textContent = err && err.message ? err.message : "Polishing failed.";
        status.className = "lq-status err";
      }
    } finally {
      ex.voiceBusy = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Polish into quote";
      }
    }
  }

  /* --- Explore tabs --- */
  function selectExploreTab(tab, silent) {
    const valid = ["roulette", "challenge", "duel", "hall", "dna", "remix", "originality", "voice"];
    if (!valid.includes(tab)) tab = "roulette";
    state.explore.tab = tab;
    document.querySelectorAll("#lqExploreTabs [data-lq-tab]").forEach((b) => b.classList.toggle("active", b.dataset.lqTab === tab));
    document.querySelectorAll("[data-lq-tool]").forEach((p) => {
      p.hidden = p.dataset.lqTool !== tab;
    });
    if (tab === "challenge") renderChallenge();
    else if (tab === "duel") renderDuel();
    else if (tab === "hall") renderHall();
    else if (tab === "remix") renderRemixPersonas();
    else if (tab === "originality") {
      const input = $("lqOrigInput");
      if (input && !input.value && state.latest && state.latest.quote) input.placeholder = "Try: “" + state.latest.quote.slice(0, 60) + "…”";
    } else if (tab === "voice") {
      const sup = $("lqVoiceSupport");
      const Rec = speechRecognitionCtor();
      if (sup) sup.textContent = Rec ? "Microphone ready · Web Speech API" : "Speech recognition unavailable — type below instead";
    }
    if (!silent) {
      const panel = document.querySelector('.lq-tool-panel[data-lq-tool="' + tab + '"]');
      if (panel) panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function setupExplore() {
    const tabs = $("lqExploreTabs");
    if (tabs) {
      tabs.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-lq-tab]");
        if (btn) selectExploreTab(btn.dataset.lqTab);
      });
    }
    const root = document.querySelector('[data-lq-view="explore"]');
    if (root) {
      root.addEventListener("click", (e) => {
        const b = e.target.closest("[data-lq-tab]");
        if (b && !b.closest("#lqExploreTabs")) selectExploreTab(b.dataset.lqTab);
      });
    }

    const spinBtn = $("lqRouletteSpin");
    if (spinBtn) spinBtn.addEventListener("click", spinRoulette);

    const chSave = $("lqChallengeSave");
    if (chSave) chSave.addEventListener("click", saveChallenge);
    const chInput = $("lqChallengeInput");
    if (chInput) chInput.addEventListener("input", () => { chInput.dataset.touched = "1"; });
    const chDesign = $("lqChallengeDesign");
    if (chDesign) {
      chDesign.addEventListener("click", () => {
        const t = chInput ? chInput.value.trim() : "";
        if (!t) {
          toast("Write a response first");
          return;
        }
        loadDesignQuote(t);
        setView("designer");
      });
    }

    const da = $("lqDuelA");
    const db = $("lqDuelB");
    if (da) da.addEventListener("click", () => voteDuel("a"));
    if (db) db.addEventListener("click", () => voteDuel("b"));
    const dn = $("lqDuelNext");
    if (dn) {
      dn.addEventListener("click", () => {
        pickDuelPair();
        renderDuel();
      });
    }
    const dr = $("lqDuelReset");
    if (dr) {
      dr.addEventListener("click", () => {
        if (!window.confirm("Reset all local Quote vs Quote votes?")) return;
        state.explore.duel = { a: null, b: null, votes: {}, history: [] };
        writeLS(LS.duel, state.explore.duel);
        pickDuelPair();
        renderDuel();
        toast("Local votes cleared");
      });
    }

    const dnaBtn = $("lqDnaAnalyze");
    if (dnaBtn) dnaBtn.addEventListener("click", renderDna);
    const dnaLatest = $("lqDnaLatest");
    if (dnaLatest) {
      dnaLatest.addEventListener("click", () => {
        const q = (typeof latestRawQuote !== "undefined" && latestRawQuote) || (state.latest && state.latest.quote) || "";
        if (!q) {
          toast("No latest post available");
          return;
        }
        const input = $("lqDnaInput");
        if (input) input.value = q;
        renderDna();
      });
    }

    bindPersonaGrid($("lqRemixPersonas"), (id) => {
      state.explore.remixPersonality = id;
      renderRemixPersonas();
    });
    const remixInput = $("lqRemixInput");
    if (remixInput) remixInput.addEventListener("input", () => { state.explore.remixText = remixInput.value; });
    const remixRun = $("lqRemixRun");
    if (remixRun) remixRun.addEventListener("click", runRemix);
    const remixLatest = $("lqRemixLatest");
    if (remixLatest) {
      remixLatest.addEventListener("click", () => {
        const q = (typeof latestRawQuote !== "undefined" && latestRawQuote) || (state.latest && state.latest.quote) || "";
        if (!q) {
          toast("No latest post available");
          return;
        }
        if (remixInput) remixInput.value = q;
        state.explore.remixText = q;
        if (!state.explore.remixPersonality) {
          state.explore.remixPersonality = PERSONALITIES[0].id;
          renderRemixPersonas();
        }
      });
    }

    const origBtn = $("lqOrigCheck");
    if (origBtn) origBtn.addEventListener("click", checkOriginality);
    const origLatest = $("lqOrigLatest");
    if (origLatest) {
      origLatest.addEventListener("click", () => {
        const q = (typeof latestRawQuote !== "undefined" && latestRawQuote) || (state.latest && state.latest.quote) || "";
        if (!q) {
          toast("No latest post available");
          return;
        }
        const input = $("lqOrigInput");
        if (input) input.value = q;
        checkOriginality();
      });
    }

    const voiceBtn = $("lqVoiceBtn");
    const voiceInput = $("lqVoiceInput");
    if (voiceBtn && voiceInput) {
      voiceBtn.addEventListener("click", () => {
        toggleDictation({
          input: voiceInput,
          btn: voiceBtn,
          statusEl: $("lqVoiceStatus"),
          idleLabel: "🎙 Record",
          onDone: () => {
            state.explore.voiceTranscript = voiceInput.value;
          },
        });
      });
    }
    const voicePolish = $("lqVoicePolish");
    if (voicePolish) voicePolish.addEventListener("click", polishVoice);

    onViewHooks.explore = () => {
      if (state.explore.tab === "roulette" && !state.explore.roulette) spinRoulette();
      selectExploreTab(state.explore.tab, true);
    };
  }

  /* ------------------------------ Analytics ------------------------------ */
  const CHART_COLORS = ["#6ee7b7", "#a78bfa", "#fb7185", "#fbbf24", "#93c5fd", "#f97316", "#34d399", "#f472b6", "#94a3b8"];

  function archiveSpanStats() {
    const items = mergedArchive();
    const stamps = items.map((p) => p.ts).filter((t) => t > 0).sort((a, b) => a - b);
    const count = items.length;
    if (stamps.length < 2) return { count, spanDays: 0, perDay: 0, first: stamps[0] || 0, last: stamps[stamps.length - 1] || 0 };
    const measuredDays = (stamps[stamps.length - 1] - stamps[0]) / 86400000;
    // Keep the tiny-span floor so a 1-2 minute sample never divides by near-zero.
    const spanDays = Math.max(measuredDays, 1 / 60);
    return { count, spanDays: measuredDays, perDay: count / spanDays, first: stamps[0], last: stamps[stamps.length - 1] };
  }

  function recentGaps() {
    let items = state.recent.length >= 2 ? state.recent : mergedArchive().slice(0, 15);
    const stamps = items
      .map((p) => (typeof p.ts === "number" ? p.ts : Date.parse(p.timestamp || "")))
      .filter((t) => Number.isFinite(t) && t > 0)
      .sort((a, b) => a - b);
    const gaps = [];
    for (let i = 1; i < stamps.length; i++) gaps.push((stamps[i] - stamps[i - 1]) / 60000);
    return { stamps, gaps };
  }

  function svgBarChart(points, opts) {
    const o = opts || {};
    const W = 640;
    const H = 220;
    const padL = 30;
    const padR = 8;
    const padT = 12;
    const padB = 26;
    const maxVal = Math.max(1, ...points.map((p) => p.value));
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const step = plotW / Math.max(1, points.length);
    const barW = Math.max(1.5, step * 0.62);
    let svg = '<svg class="lq-chart-svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.label || "Bar chart") + '">';
    for (let t = 0; t <= 3; t++) {
      const y = padT + (plotH * t) / 3;
      const val = Math.round(maxVal * (1 - t / 3));
      svg += '<line class="lq-grid-line" x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '"/>';
      svg += "<text x=\"" + (padL - 6) + '" y="' + (y + 3) + '" text-anchor="end">' + val + "</text>";
    }
    const labelEvery = Math.max(1, Math.ceil(points.length / 8));
    points.forEach((p, i) => {
      const h = p.value > 0 ? Math.max(2, (p.value / maxVal) * plotH) : 0;
      const x = padL + i * step + (step - barW) / 2;
      const y = padT + plotH - h;
      if (h > 0) {
        svg += '<rect class="lq-bar" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2"><title>' + esc(p.label + ": " + p.value) + "</title></rect>";
      }
      if (i % labelEvery === 0 || i === points.length - 1) {
        svg += "<text x=\"" + (padL + i * step + step / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(p.short || p.label) + "</text>";
      }
    });
    svg += "</svg>";
    return svg;
  }

  function svgLineChart(points, opts) {
    const o = opts || {};
    const W = 640;
    const H = 200;
    const padL = 34;
    const padR = 12;
    const padT = 14;
    const padB = 26;
    const vals = points.map((p) => p.value);
    if (!vals.length) return '<div class="lq-empty">Not enough posts yet to chart cadence.</div>';
    const maxVal = Math.max(1, ...vals);
    const minVal = Math.min(0, ...vals);
    const range = maxVal - minVal || 1;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const step = points.length > 1 ? plotW / (points.length - 1) : 0;
    const xy = points.map((p, i) => ({
      x: padL + (points.length > 1 ? i * step : plotW / 2),
      y: padT + plotH - ((p.value - minVal) / range) * plotH,
      p,
    }));
    const line = xy.map((q, i) => (i ? "L" : "M") + q.x.toFixed(1) + " " + q.y.toFixed(1)).join(" ");
    const area = line + " L" + xy[xy.length - 1].x.toFixed(1) + " " + (padT + plotH) + " L" + xy[0].x.toFixed(1) + " " + (padT + plotH) + " Z";
    let svg = '<svg class="lq-chart-svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.label || "Line chart") + '">';
    for (let t = 0; t <= 2; t++) {
      const y = padT + (plotH * t) / 2;
      const val = Math.round(maxVal - ((maxVal - minVal) * t) / 2);
      svg += '<line class="lq-grid-line" x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '"/>';
      svg += '<text x="' + (padL - 6) + '" y="' + (y + 3) + '" text-anchor="end">' + val + "m</text>";
    }
    svg += '<path class="lq-area-path" d="' + area + '"/>';
    svg += '<path class="lq-line-path" d="' + line + '"/>';
    xy.forEach((q) => {
      svg += '<circle cx="' + q.x.toFixed(1) + '" cy="' + q.y.toFixed(1) + '" r="3" fill="' + (opts.pointColor || "#6ee7b7") + '"><title>' + esc(q.p.label + ": " + q.p.value.toFixed(1) + " min") + "</title></circle>";
    });
    const labelEvery = Math.max(1, Math.ceil(points.length / 6));
    points.forEach((p, i) => {
      if (i % labelEvery === 0 || i === points.length - 1) {
        const x = padL + (points.length > 1 ? i * step : plotW / 2);
        svg += '<text x="' + x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(p.short || p.label) + "</text>";
      }
    });
    svg += "</svg>";
    return svg;
  }

  function donutChart(entries) {
    if (!entries.length) return '<div class="lq-empty">No category data yet.</div>';
    const total = entries.reduce((s, e) => s + e.value, 0) || 1;
    const R = 42;
    const C = 2 * Math.PI * R;
    let offset = 0;
    let circles = "";
    entries.forEach((e, i) => {
      const len = (e.value / total) * C;
      const color = CHART_COLORS[i % CHART_COLORS.length];
      circles +=
        '<circle cx="60" cy="60" r="' +
        R +
        '" fill="none" stroke="' +
        color +
        '" stroke-width="15" stroke-dasharray="' +
        len.toFixed(2) +
        " " +
        (C - len).toFixed(2) +
        '" stroke-dashoffset="' +
        (-offset).toFixed(2) +
        '" transform="rotate(-90 60 60)"><title>' +
        esc(e.label + ": " + e.value + " (" + Math.round((e.value / total) * 100) + "%)") +
        "</title></circle>";
      offset += len;
    });
    const legend = entries
      .map((e, i) => {
        const color = CHART_COLORS[i % CHART_COLORS.length];
        return (
          '<div class="lq-donut-legend-row"><span><span class="lq-legend-dot" style="background:' +
          color +
          '"></span>' +
          esc(e.label) +
          "</span><span class=\"lq-mono\">" +
          e.value +
          " · " +
          Math.round((e.value / total) * 100) +
          "%</span></div>"
        );
      })
      .join("");
    return (
      '<div class="lq-donut-wrap"><svg viewBox="0 0 120 120" role="img" aria-label="Category distribution">' +
      '<circle cx="60" cy="60" r="' +
      R +
      '" fill="none" stroke="var(--lq-tint-strong)" stroke-width="15"/>' +
      circles +
      '<text x="60" y="58" text-anchor="middle" fill="var(--text)" font-size="17" font-family="Instrument Serif, Georgia, serif">' +
      total +
      '</text><text x="60" y="73" text-anchor="middle" fill="var(--dim)" font-size="8" font-family="JetBrains Mono, monospace">QUOTES</text>' +
      '</svg><div class="lq-donut-legend">' +
      legend +
      "</div></div>"
    );
  }

  function renderAnalytics() {
    const kpi = $("lqKpiGrid");
    if (!kpi) return;
    const arch = mergedArchive();
    const span = archiveSpanStats();
    const gapsInfo = recentGaps();
    const gapsSorted = gapsInfo.gaps.slice().sort((a, b) => a - b);
    const median = gapsSorted.length ? (gapsSorted.length % 2 ? gapsSorted[(gapsSorted.length - 1) / 2] : (gapsSorted[gapsSorted.length / 2 - 1] + gapsSorted[gapsSorted.length / 2]) / 2) : null;
    const gen = GENERATED.all();
    const drafts = DRAFTS.all();
    const totalPublished = state.total || arch.length;

    kpi.innerHTML =
      '<div class="lq-kpi"><span class="lq-kpi-label">AI quotes generated</span><span class="lq-kpi-value">' +
      gen.length +
      '</span><span class="lq-kpi-hint">saved in your local library · ' +
      drafts.length +
      " manual drafts</span></div>" +
      '<div class="lq-kpi"><span class="lq-kpi-label">Total published</span><span class="lq-kpi-value">' +
      totalPublished +
      '</span><span class="lq-kpi-hint">live total from data feed · ' +
      arch.length +
      " archived entries loaded</span></div>" +
      '<div class="lq-kpi"><span class="lq-kpi-label">Posting frequency</span><span class="lq-kpi-value">' +
      (span.perDay ? span.perDay.toFixed(1) : "—") +
      '</span><span class="lq-kpi-hint">posts per day across ' +
      (span.spanDays
        ? (span.spanDays < 1 ? (span.spanDays * 24).toFixed(1) + " hours" : span.spanDays.toFixed(1) + " days") + " of archive"
        : "archive span") +
      "</span></div>" +
      '<div class="lq-kpi"><span class="lq-kpi-label">Median cadence</span><span class="lq-kpi-value">' +
      (median != null ? median.toFixed(1) + "m" : "—") +
      '</span><span class="lq-kpi-hint">gap between recent posts · ~10 min target</span></div>';

    // Posting frequency chart
    const period = state.analytics.period || 14;
    const days = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = period - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      days.push({ key: todayKey(d), label: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }), short: (d.getMonth() + 1) + "/" + d.getDate(), value: 0 });
    }
    const dayIndex = {};
    days.forEach((d) => {
      dayIndex[d.key] = d;
    });
    arch.forEach((p) => {
      if (!p.ts) return;
      const k = todayKey(new Date(p.ts));
      if (dayIndex[k]) dayIndex[k].value += 1;
    });
    const freqSub = $("lqFreqSub");
    if (freqSub) {
      const inPeriod = days.reduce((s, d) => s + d.value, 0);
      freqSub.textContent = inPeriod + " posts in last " + period + " days";
    }
    const freqBox = $("lqFreqChart");
    if (freqBox) freqBox.innerHTML = svgBarChart(days, { label: "Posts per day for the last " + period + " days" });

    // Cadence chart
    const cadBox = $("lqCadenceChart");
    const cadStats = $("lqCadenceStats");
    if (cadBox) {
      const gapPoints = gapsInfo.gaps.map((g, i) => ({
        value: g,
        label: new Date(gapsInfo.stamps[i + 1]).toLocaleString(),
        short: new Date(gapsInfo.stamps[i + 1]).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      }));
      cadBox.innerHTML = gapPoints.length ? svgLineChart(gapPoints, { label: "Minutes between recent posts" }) : '<div class="lq-empty">Cadence appears once at least three posts load.</div>';
    }
    if (cadStats) {
      if (gapsSorted.length) {
        const avg = gapsSorted.reduce((a, b) => a + b, 0) / gapsSorted.length;
        const onTarget = gapsSorted.filter((g) => g >= 8 && g <= 13.5).length;
        cadStats.innerHTML =
          "Latest " + gapsSorted.length + " gaps: median <strong>" + (median != null ? median.toFixed(1) : "—") + " min</strong>, average <strong>" + avg.toFixed(1) + " min</strong>, range <strong>" + gapsSorted[0].toFixed(1) + "–" + gapsSorted[gapsSorted.length - 1].toFixed(1) + " min</strong>. " + onTarget + " of " + gapsSorted.length + " landed near the 10-minute target.";
      } else {
        cadStats.textContent = "Not enough timestamped posts yet to measure cadence.";
      }
    }

    // Category donut
    const catBox = $("lqCategoryChart");
    if (catBox) {
      const counts = {};
      arch.forEach((p) => {
        const label = String(p.theme || "quote").split("(")[0].trim() || "quote";
        counts[label] = (counts[label] || 0) + 1;
      });
      let entries = Object.keys(counts).map((label) => ({ label, value: counts[label] })).sort((a, b) => b.value - a.value);
      if (entries.length > 8) {
        const rest = entries.slice(7).reduce((s, e) => s + e.value, 0);
        entries = entries.slice(0, 7).concat([{ label: "Other", value: rest }]);
      }
      catBox.innerHTML = donutChart(entries);
    }

    // Weekly & monthly activity
    const actBox = $("lqActivityTable");
    if (actBox) {
      const weekMap = {};
      const monthMap = {};
      const now = new Date();
      const weekStarts = [];
      const monday = new Date(now);
      const wd = (monday.getDay() + 6) % 7;
      monday.setDate(monday.getDate() - wd);
      monday.setHours(0, 0, 0, 0);
      for (let i = 7; i >= 0; i--) {
        const d = new Date(monday);
        d.setDate(monday.getDate() - i * 7);
        const key = todayKey(d);
        weekStarts.push({ key, label: "Week of " + d.toLocaleDateString(undefined, { month: "short", day: "numeric" }), value: 0 });
        weekMap[key] = weekStarts[weekStarts.length - 1];
      }
      const months = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
        const entry = { key, label: d.toLocaleDateString(undefined, { month: "long", year: "numeric" }), value: 0 };
        months.push(entry);
        monthMap[key] = entry;
      }
      arch.forEach((p) => {
        if (!p.ts) return;
        const d = new Date(p.ts);
        const wd2 = (d.getDay() + 6) % 7;
        const ws = new Date(d);
        ws.setHours(0, 0, 0, 0);
        ws.setDate(ws.getDate() - wd2);
        const wk = todayKey(ws);
        if (weekMap[wk]) weekMap[wk].value += 1;
        const mk = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
        if (monthMap[mk]) monthMap[mk].value += 1;
      });
      const rows = (list) =>
        list
          .slice()
          .reverse()
          .map((e) => '<div class="lq-period-row"><span>' + esc(e.label) + "</span><strong>" + e.value + " post" + (e.value === 1 ? "" : "s") + "</strong></div>")
          .join("");
      actBox.innerHTML =
        '<div class="lq-weekmonth"><div><div class="lq-label" style="margin-bottom:6px;">Last 8 weeks</div><div class="lq-period-list">' +
        rows(weekStarts) +
        '</div></div><div><div class="lq-label" style="margin-bottom:6px;">Last 6 months</div><div class="lq-period-list">' +
        rows(months) +
        "</div></div></div>";
    }

    // Best performing (local signals only)
    const bestBox = $("lqBestList");
    if (bestBox) {
      const ranked = rankedLocalSignals().slice(0, 5);
      if (!ranked.length) {
        bestBox.innerHTML = '<div class="lq-empty">No local success signals yet. Star quotes as favourites or vote in Quote vs Quote and the strongest lines will be ranked here.</div>';
      } else {
        bestBox.innerHTML =
          '<div class="lq-quote-list">' +
          ranked
            .map(
              (e, i) =>
                '<div class="lq-hall-row"><span class="lq-hall-rank">#' +
                (i + 1) +
                '</span><div class="lq-hall-body"><div class="lq-quote-text">' +
                esc(e.quote) +
                '</div><div class="lq-quote-tags">' +
                (e.fav ? '<span class="lq-tag live">★ favourite</span>' : "") +
                (e.votes ? '<span class="lq-tag live">' + e.votes + " battle win" + (e.votes === 1 ? "" : "s") + "</span>" : "") +
                '<span class="lq-tag">score ' +
                e.score +
                "</span></div></div></div>"
            )
            .join("") +
          "</div>";
      }
    }
  }

  function rankedLocalSignals() {
    const map = new Map();
    const ensure = (quote, theme) => {
      const key = String(quote || "").toLowerCase();
      if (!key) return null;
      if (!map.has(key)) map.set(key, { quote: String(quote), theme: theme || "quote", score: 0, fav: false, votes: 0 });
      return map.get(key);
    };
    let favs = [];
    try {
      if (typeof loadSavedFavorites === "function") favs = loadSavedFavorites() || [];
    } catch (_) {}
    favs.forEach((f) => {
      if (!f || !f.quote) return;
      const e = ensure(f.quote, f.theme);
      if (e && !e.fav) {
        e.fav = true;
        e.score += 2;
      }
    });
    const votes = (state.explore.duel && state.explore.duel.votes) || {};
    Object.keys(votes).forEach((q) => {
      const n = Number(votes[q]) || 0;
      if (n <= 0) return;
      const e = ensure(q, "quote");
      if (e) {
        e.votes += n;
        e.score += n;
      }
    });
    return Array.from(map.values()).sort((a, b) => b.score - a.score || b.votes - a.votes || a.quote.localeCompare(b.quote));
  }

  function setupAnalytics() {
    const seg = $("lqPeriodSeg");
    if (seg) {
      seg.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-period]");
        if (!btn) return;
        state.analytics.period = Number(btn.dataset.period) || 14;
        seg.querySelectorAll("[data-period]").forEach((b) => b.classList.toggle("active", b === btn));
        renderAnalytics();
      });
    }
    const refresh = $("lqAnalyticsRefresh");
    if (refresh) {
      refresh.addEventListener("click", async () => {
        refresh.disabled = true;
        refresh.textContent = "Refreshing…";
        await ensureArchive(true);
        renderAnalytics();
        refresh.disabled = false;
        refresh.textContent = "Refresh";
        toast("Analytics refreshed from " + mergedArchive().length + " archived posts");
      });
    }
    onViewHooks.analytics = () => {
      renderAnalytics();
      if (!state.archiveLoaded) {
        ensureArchive().then(() => {
          if (state.view === "analytics") renderAnalytics();
        });
      }
    };
  }

  /* ------------------------------ Archive / Time Machine ------------------------------ */
  function renderArchiveThemeOptions() {
    const sel = $("lqArchTheme");
    if (!sel) return;
    const current = sel.value;
    const themes = Array.from(
      new Set(
        mergedArchive()
          .map((p) => String(p.theme || "quote").split("(")[0].trim())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b));
    sel.innerHTML = optionsHtml(
      themes.map((t) => ({ value: t, label: t })),
      themes.includes(current) ? current : "",
      "All themes"
    );
  }

  function filteredArchive() {
    const f = state.arch;
    const q = f.query.trim().toLowerCase();
    return mergedArchive().filter((p) => {
      if (q) {
        const hay = (p.quote + " " + p.theme + " " + p.source).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (f.theme && String(p.theme || "quote").split("(")[0].trim() !== f.theme) return false;
      if (f.media === "image" && !p.image_source) return false;
      if (f.media === "text" && p.image_source) return false;
      if (f.from || f.to) {
        if (!p.ts) return false;
        const day = todayKey(new Date(p.ts));
        if (f.from && day < f.from) return false;
        if (f.to && day > f.to) return false;
      }
      return true;
    });
  }

  function localVersionsFor(quote) {
    const key = String(quote || "").trim().toLowerCase();
    const items = [];
    DRAFTS.all().forEach((d) => {
      if (String(d.text || "").trim().toLowerCase() === key && Array.isArray(d.versions) && d.versions.length > 1) items.push({ source: "draft", versions: d.versions });
    });
    GENERATED.all().forEach((g) => {
      if (String(g.text || "").trim().toLowerCase() === key && Array.isArray(g.versions) && g.versions.length > 1) items.push({ source: "generated", versions: g.versions });
    });
    return items;
  }

  function renderArchive() {
    const list = $("lqArchList");
    const summary = $("lqArchSummary");
    const moreBtn = $("lqArchMore");
    if (!list) return;
    renderArchiveThemeOptions();
    const items = filteredArchive();
    const arch = mergedArchive();
    const f = state.arch;
    const hasFilters = Boolean(f.query || f.theme || f.media !== "all" || f.from || f.to);
    if (summary) {
      summary.textContent = state.archiveLoading
        ? "Loading full archive…"
        : items.length +
          " of " +
          arch.length +
          " quotes" +
          (hasFilters ? " match your filters" : " in chronological order") +
          (state.total ? " · " + state.total + " published total" : "");
    }
    if (!items.length) {
      list.innerHTML =
        '<div class="lq-empty">' +
        (arch.length
          ? "No archived quotes match those filters. Try clearing the search or date range."
          : state.archiveLoading
            ? "Loading archive…"
            : "The archive is empty right now. Published posts will appear here when they load.") +
        "</div>";
      if (moreBtn) moreBtn.hidden = true;
      return;
    }
    const shown = items.slice(0, f.visible);
    const groups = [];
    const groupMap = {};
    shown.forEach((p) => {
      const key = p.ts ? todayKey(new Date(p.ts)) : "unknown";
      if (!groupMap[key]) {
        groupMap[key] = { key, items: [] };
        groups.push(groupMap[key]);
      }
      groupMap[key].items.push(p);
    });
    const favSet = localFavSet();
    list.innerHTML = groups
      .map((g) => {
        const label = g.key === "unknown" ? "Unknown date" : new Date(g.key + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" });
        const rows = g.items
          .map((p) => {
            const id = (p.quote + "|" + (p.timestamp || "")).slice(0, 180);
            const expanded = f.expanded[id];
            const time = p.ts ? new Date(p.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
            const isFav = favSet.has(p.quote.toLowerCase());
            let details = "";
            if (expanded) {
              const versions = localVersionsFor(p.quote);
              const posted = p.posted_to && p.posted_to.length ? p.posted_to.join(", ") : "not recorded";
              details =
                '<div class="lq-archive-details">' +
                "<div><strong>Published:</strong> " +
                (p.timestamp ? esc(new Date(p.timestamp).toLocaleString()) : "unknown date") +
                " · <strong>Source:</strong> " +
                esc(p.source || "unknown") +
                " · <strong>Posted to:</strong> " +
                esc(posted) +
                "</div>" +
                "<div><strong>Media:</strong> " +
                (p.image_source ? "image attached (" + esc(String(p.image_source).slice(0, 90)) + (String(p.image_source).length > 90 ? "…" : "") + ")" : "text only") +
                "</div>" +
                '<div class="lq-pub-history"><strong>Publication history</strong>' +
                '<div class="lq-version-row"><span class="lq-mono">' +
                (p.ts ? esc(todayKey(new Date(p.ts))) : "—") +
                "</span><span>Published on Bluesky" +
                (p.theme ? " under theme “" + esc(String(p.theme).split("(")[0].trim()) + "”" : "") +
                ".</span></div></div>" +
                '<div class="lq-pub-history"><strong>Previous versions</strong>' +
                (versions.length
                  ? versions
                      .map((vs) =>
                        vs.versions
                          .map((v) => '<div class="lq-version-row"><span class="lq-mono">' + esc(new Date(v.at).toLocaleString()) + "</span><span>" + esc(v.text) + "</span></div>")
                          .join("")
                      )
                      .join("")
                  : '<div class="lq-version-row"><span class="lq-mono">v1</span><span>Original archived version. No earlier local edits are recorded for this quote — archived entries are never overwritten.</span></div>') +
                "</div></div>";
            }
            return (
              '<article class="lq-archive-item"><div class="lq-quote-text">' +
              esc(p.quote) +
              "</div>" +
              '<div class="lq-quote-tags"><span class="lq-tag">' +
              esc(String(p.theme || "quote").split("(")[0].trim()) +
              "</span>" +
              (p.image_source ? '<span class="lq-tag live">image</span>' : '<span class="lq-tag">text</span>') +
              (p.source ? '<span class="lq-tag">' + esc(p.source) + "</span>" : "") +
              (isFav ? '<span class="lq-tag live">★ favourite</span>' : "") +
              "</div>" +
              '<div class="lq-quote-meta"><span>' +
              esc(time) +
              '</span><div class="lq-actions">' +
              '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="copy" data-lq-text="' + esc(p.quote) + '">Copy</button>' +
              '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="draft" data-lq-text="' + esc(p.quote) + '" data-lq-persona-meta="archive">Save draft</button>' +
              '<button type="button" class="lq-btn lq-btn-sm lq-btn-accent" data-lq-act="design" data-lq-text="' + esc(p.quote) + '">Design</button>' +
              '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="fav" data-lq-text="' + esc(p.quote) + '" data-lq-theme="' + esc(String(p.theme || "quote").split("(")[0].trim()) + '">' + (isFav ? "★ Favourited" : "☆ Favourite") + "</button>" +
              '<button type="button" class="lq-btn lq-btn-sm" data-lq-arch-toggle="' + esc(id) + '">' + (expanded ? "Hide details" : "Details") + "</button>" +
              "</div></div>" + details + "</article>"
            );
          })
          .join("");
        return '<div class="lq-archive-group"><div class="lq-archive-date"><strong>' + esc(label) + "</strong><span>" + g.items.length + " post" + (g.items.length === 1 ? "" : "s") + "</span></div>" + rows + "</div>";
      })
      .join("");
    if (moreBtn) {
      moreBtn.hidden = items.length <= f.visible;
      moreBtn.textContent = "Load more (" + Math.max(0, items.length - f.visible) + " remaining)";
    }
  }

  function setupArchive() {
    const search = $("lqArchSearch");
    const from = $("lqArchFrom");
    const to = $("lqArchTo");
    const theme = $("lqArchTheme");
    const media = $("lqArchMedia");
    const apply = () => {
      state.arch.query = search ? search.value : "";
      state.arch.from = from ? from.value : "";
      state.arch.to = to ? to.value : "";
      state.arch.theme = theme ? theme.value : "";
      state.arch.media = media ? media.value : "all";
      state.arch.visible = 24;
      renderArchive();
    };
    if (search) search.addEventListener("input", apply);
    if (from) from.addEventListener("change", apply);
    if (to) to.addEventListener("change", apply);
    if (theme) theme.addEventListener("change", apply);
    if (media) media.addEventListener("change", apply);
    const clear = $("lqArchClear");
    if (clear) {
      clear.addEventListener("click", () => {
        if (search) search.value = "";
        if (from) from.value = "";
        if (to) to.value = "";
        if (theme) theme.value = "";
        if (media) media.value = "all";
        apply();
      });
    }
    const more = $("lqArchMore");
    if (more) {
      more.addEventListener("click", () => {
        state.arch.visible += 24;
        renderArchive();
      });
    }
    const reload = $("lqArchReload");
    if (reload) {
      reload.addEventListener("click", async () => {
        reload.disabled = true;
        reload.textContent = "Reloading…";
        await ensureArchive(true);
        renderArchive();
        reload.disabled = false;
        reload.textContent = "Reload archive";
        toast("Archive reloaded (" + state.archive.length + " entries)");
      });
    }
    const list = $("lqArchList");
    if (list) {
      list.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-lq-arch-toggle]");
        if (!btn) return;
        const id = btn.dataset.lqArchToggle;
        state.arch.expanded[id] = !state.arch.expanded[id];
        renderArchive();
      });
    }
    onViewHooks.archive = () => {
      renderArchive();
      if (!state.archiveLoaded) {
        ensureArchive().then(() => {
          if (state.view === "archive") renderArchive();
        });
      }
    };
  }

  /* ------------------------------ Settings ------------------------------ */
  let settingsMoodsDraft = [];

  function syncThemeChoices() {
    const current = (document.body && document.body.dataset.uiTheme) || "midnight";
    document.querySelectorAll("#lqThemeChoices [data-lq-theme]").forEach((b) => b.classList.toggle("active", b.dataset.lqTheme === current));
  }

  function renderStorageList() {
    const box = $("lqStorageList");
    if (!box) return;
    let favCount = 0;
    try {
      if (typeof loadSavedFavorites === "function") favCount = (loadSavedFavorites() || []).length;
    } catch (_) {}
    const challengeCount = Object.keys(challengeStore().entries || {}).length;
    const duelVotes = Object.values(duelStore().votes || {}).reduce((s, n) => s + (Number(n) || 0), 0);
    const keys = [LS.drafts, LS.generated, LS.designs, LS.chat, LS.challenge, LS.duel, LS.settings];
    let bytes = 0;
    keys.forEach((k) => {
      try {
        bytes += (localStorage.getItem(k) || "").length;
      } catch (_) {}
    });
    const rows = [
      ["Drafts", DRAFTS.all().length],
      ["Generated library", GENERATED.all().length],
      ["Saved designs", readLS(LS.designs, []).length],
      ["Chat messages", state.chat.messages.length],
      ["Challenge entries", challengeCount],
      ["Battle votes", duelVotes],
      ["Favourites (existing)", favCount],
      ["Local studio size", (bytes / 1024).toFixed(1) + " KB"],
    ];
    box.innerHTML = rows.map((r) => '<div class="lq-storage-row"><span>' + esc(r[0]) + "</span><span>" + esc(String(r[1])) + "</span></div>").join("");
  }

  function renderSettingsMoodChips() {
    const box = $("lqSetMoods");
    if (!box) return;
    box.innerHTML = MOODS.map(
      (m) =>
        '<button type="button" class="lq-chip' +
        (settingsMoodsDraft.includes(m.id) ? " active" : "") +
        '" data-lq-set-mood="' +
        m.id +
        '">' +
        m.icon +
        " " +
        esc(m.name) +
        "</button>"
    ).join("");
  }

  function renderSettingsDefaults(resetDraft) {
    const sel = $("lqSetPersonality");
    if (sel) {
      sel.innerHTML = optionsHtml(
        [{ value: "", label: "Neutral voice" }].concat(PERSONALITIES.map((p) => ({ value: p.id, label: p.icon + " " + p.name }))),
        settings.defaultPersonality || ""
      );
      if (resetDraft) sel.value = settings.defaultPersonality || "";
    }
    if (resetDraft) {
      settingsMoodsDraft = Array.isArray(settings.defaultMoods) ? settings.defaultMoods.slice() : [];
    }
    renderSettingsMoodChips();
    const themes = $("lqThemeChoices");
    if (themes && themes.dataset.bound !== "1") {
      themes.dataset.bound = "1";
      themes.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-lq-theme]");
        if (!btn) return;
        const theme = btn.dataset.lqTheme;
        if (typeof applyUiTheme === "function") applyUiTheme(theme);
        syncThemeChoices();
      });
    }
    syncThemeChoices();
  }

  function setupSettings() {
    renderSettingsDefaults(true);
    renderStorageList();
    const moodsBox = $("lqSetMoods");
    if (moodsBox) {
      moodsBox.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-lq-set-mood]");
        if (!btn) return;
        const id = btn.dataset.lqSetMood;
        const idx = settingsMoodsDraft.indexOf(id);
        if (idx >= 0) settingsMoodsDraft.splice(idx, 1);
        else if (settingsMoodsDraft.length < 4) settingsMoodsDraft.push(id);
        else {
          toast("Up to 4 default moods.");
          return;
        }
        renderSettingsMoodChips();
      });
    }
    const saveBtn = $("lqSetSave");
    if (saveBtn) {
      saveBtn.addEventListener("click", () => {
        const sel = $("lqSetPersonality");
        settings.defaultPersonality = sel ? sel.value : "";
        settings.defaultMoods = settingsMoodsDraft.slice();
        writeLS(LS.settings, settings);
        state.create.personality = settings.defaultPersonality;
        state.create.moods = settings.defaultMoods.slice();
        renderCreatePersonas();
        renderCreateMoods();
        const st = $("lqSetStatus");
        if (st) {
          st.textContent = "Saved defaults";
          st.className = "lq-panel-sub";
          setTimeout(() => {
            if (st.textContent === "Saved defaults") st.textContent = "";
          }, 2200);
        }
        toast("Default generation settings saved");
      });
    }
    const openGuideBtn = $("lqOpenGuideBtn");
    if (openGuideBtn) {
      openGuideBtn.addEventListener("click", () => {
        if (typeof openGuide === "function") openGuide();
        else toast("Guide is available from the dashboard header");
      });
    }
    const exportBtn = $("lqExportAll");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        const keys = [
          LS.drafts, LS.generated, LS.settings, LS.chat, LS.challenge, LS.designs, LS.designCurrent, LS.duel,
          "hollow_wisdom_saved_quotes", "hollow_wisdom_achievements_v1", "hollow_wisdom_ui_theme",
          "hollow_wisdom_battle_v1", "hw_card_made", "hw_themes_tried",
        ];
        const data = {};
        keys.forEach((k) => {
          try {
            const raw = localStorage.getItem(k);
            if (raw != null) data[k] = raw;
          } catch (_) {}
        });
        const payload = { app: "LemoQuote 2.0", version: 1, exportedAt: nowISO(), data };
        downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), "lemoquote-backup-" + todayKey() + ".json");
        toast("Backup exported");
      });
    }
    const importInput = $("lqImportFile");
    if (importInput) {
      importInput.addEventListener("change", () => {
        const file = importInput.files && importInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const parsed = safeJson(String(reader.result || ""));
          if (!parsed || typeof parsed !== "object") {
            toast("That file isn't a valid LemoQuote backup");
            importInput.value = "";
            return;
          }
          const data = parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
          const allowed = Object.keys(data).filter(
            (k) => k.indexOf("lemo_") === 0 || k.indexOf("hollow_wisdom_") === 0 || k.indexOf("hw_") === 0
          );
          if (!allowed.length) {
            toast("No LemoQuote settings found in that file");
            importInput.value = "";
            return;
          }
          if (!window.confirm("Import " + allowed.length + " stored items from this backup? Matching local items will be replaced.")) {
            importInput.value = "";
            return;
          }
          let n = 0;
          allowed.forEach((k) => {
            try {
              const v = data[k];
              localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
              n += 1;
            } catch (_) {}
          });
          importInput.value = "";
          toast("Imported " + n + " items — reloading…");
          setTimeout(() => location.reload(), 700);
        };
        reader.readAsText(file);
      });
    }
    const clearGen = $("lqClearGenerated");
    if (clearGen) {
      clearGen.addEventListener("click", () => {
        const n = GENERATED.all().length;
        if (!n) {
          toast("Generated library is already empty");
          return;
        }
        if (!window.confirm("Delete " + n + " locally saved AI-generated quotes? Published posts are not affected.")) return;
        try {
          localStorage.removeItem(LS.generated);
        } catch (_) {}
        renderHome();
        renderStorageList();
        renderAnalytics();
        toast("Generated library cleared");
      });
    }
    const clearDrafts = $("lqClearDrafts");
    if (clearDrafts) {
      clearDrafts.addEventListener("click", () => {
        const n = DRAFTS.all().length;
        if (!n) {
          toast("No drafts to clear");
          return;
        }
        if (!window.confirm("Delete all " + n + " local drafts? Published posts are not affected.")) return;
        try {
          localStorage.removeItem(LS.drafts);
        } catch (_) {}
        renderHome();
        renderStorageList();
        renderAnalytics();
        toast("Drafts cleared");
      });
    }
    onViewHooks.settings = () => {
      renderSettingsDefaults(true);
      renderStorageList();
    };
  }

  /* ------------------------------ Data hook from dashboard ------------------------------ */
  function lemoOnData(total, latest, recent) {
    state.total = Number(total) || 0;
    state.latest = latest || null;
    state.recent = Array.isArray(recent) ? recent.map(normalizePost).filter(Boolean) : [];
    if (!state.initialized) return;
    renderHome();
    renderArchive();
    renderAnalytics();
    if (state.view === "universe" && state.archiveLoaded) {
      const sig = mergedArchive().length + "|" + ((latest && latest.quote) || "");
      if (state.universeSig !== sig) {
        state.universeSig = sig;
        buildUniverse();
        resizeUniverseCanvas();
      }
    }
    if (state.view === "explore") {
      if (state.explore.tab === "roulette" && !state.explore.roulette) spinRoulette();
      else if (state.explore.tab === "hall") renderHall();
      else if (state.explore.tab === "duel" && (!state.explore.duel || !state.explore.duel.a)) renderDuel();
    }
  }

  /* ------------------------------ Init ------------------------------ */
  function init() {
    if (state.initialized) return;
    if (!injectShell()) return;
    state.initialized = true;
    wireActions();
    setupCreate();
    setupChat();
    setupDesigner();
    setupUniverse();
    setupExplore();
    setupAnalytics();
    setupArchive();
    setupSettings();
    renderHome();

    const hv = (location.hash || "").replace(/^#\/?/, "");
    state.view = NAV.some((n) => n.id === hv) ? hv : "home";
    setView(state.view, true);

    document.addEventListener("keydown", (e) => {
      if (!state.initialized || state.view !== "designer") return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const tag = (e.target && e.target.tagName) || "";
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
      const key = e.key.toLowerCase();
      if (key === "z") {
        e.preventDefault();
        if (e.shiftKey) designerRedo();
        else designerUndo();
      } else if (key === "y") {
        e.preventDefault();
        designerRedo();
      }
    });

    ensureArchive()
      .then(() => {
        state.universeSig = mergedArchive().length + "|" + ((state.latest && state.latest.quote) || "");
        buildUniverse();
        renderArchive();
        renderAnalytics();
        renderStorageList();
        if (state.view === "universe") {
          resizeUniverseCanvas();
          startUniverseLoop();
          renderUniverseDetail();
        }
        if (state.view === "explore") {
          if (state.explore.tab === "duel") renderDuel();
          else if (state.explore.tab === "hall") renderHall();
        }
      })
      .catch(() => {});
  }

  window.lemoBoot = function () {
    try {
      checkSession();
    } catch (err) {
      console.error("[lemo] checkSession failed:", err);
    }
    try {
      const origShowApp = showApp;
      showApp = function () {
        const result = origShowApp.apply(this, arguments);
        try {
          init();
        } catch (err) {
          console.error("[lemo] init failed:", err);
        }
        return result;
      };
      const origApply = applyLatestAndCount;
      applyLatestAndCount = function (total, latest, recent) {
        const result = origApply.apply(this, arguments);
        try {
          lemoOnData(total, latest, recent);
        } catch (err) {
          console.error("[lemo] data hook failed:", err);
        }
        return result;
      };
      const shell = $("appShell");
      if (shell && !shell.classList.contains("hidden")) init();
    } catch (err) {
      console.error("[lemo] boot hook failed:", err);
    }
  };
})();
