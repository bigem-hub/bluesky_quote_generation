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
    dupIgnore: "hw_dup_ignore_v1",
  };

  // Publisher's toolkit module state (duplicate radar, PWA install prompt, slots).
  const dupState = { open: false, scanning: false, pairs: [], total: 0, ignored: 0, truncated: false, at: 0 };
  let installPromptEvent = null;
  let lastSlotsSig = "";

  const PERSONALITIES = [
    { id: "philosopher", name: "The Philosopher", icon: "brain", accent: "#b6a1e3", tag: "Existence, paradoxes, quiet depth" },
    { id: "heartbroken-poet", name: "The Heartbroken Poet", icon: "feather", accent: "#d19a8d", tag: "Lyrical, aching, unsent messages" },
    { id: "midnight-thinker", name: "The Midnight Thinker", icon: "moon-star", accent: "#93adc7", tag: "2am honesty, sudden clarity" },
    { id: "stoic", name: "The Stoic", icon: "landmark", accent: "#a9b0a0", tag: "Calm, grounded, no self-pity" },
    { id: "cynic", name: "The Cynic", icon: "swords", accent: "#d9b878", tag: "Dry, sharp, unsentimental" },
    { id: "romantic", name: "The Romantic", icon: "rose", accent: "#ce9db1", tag: "Warm, devoted, small wonders" },
    { id: "overthinker", name: "The Overthinker", icon: "tornado", accent: "#8fb0cf", tag: "Loops, tangents, anxious humor" },
    { id: "brutally-honest", name: "The Brutally Honest One", icon: "zap", accent: "#d08a5e", tag: "Blunt, concise, cuts through" },
  ];

  const MOODS = [
    { id: "nostalgic", name: "Nostalgic", icon: "hourglass", color: "#d9b878" },
    { id: "heartbroken", name: "Heartbroken", icon: "heart-crack", color: "#d19a8d" },
    { id: "peaceful", name: "Peaceful", icon: "bird", color: "#96b39b" },
    { id: "motivated", name: "Motivated", icon: "flame", color: "#d08a5e" },
    { id: "lonely", name: "Lonely", icon: "cloud-fog", color: "#93adc7" },
    { id: "ambitious", name: "Ambitious", icon: "mountain-snow", color: "#c9b46f" },
    { id: "empty", name: "Empty", icon: "circle-dashed", color: "#9a9a9f" },
    { id: "hopeful", name: "Hopeful", icon: "sprout", color: "#9cb08f" },
    { id: "angry", name: "Angry", icon: "zap", color: "#c9786b" },
    { id: "romantic", name: "Romantic", icon: "rose", color: "#ce9db1" },
    { id: "confused", name: "Confused", icon: "tornado", color: "#b6a1e3" },
    { id: "overthinking", name: "Overthinking", icon: "iteration-ccw", color: "#8fb0cf" },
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
    { id: "home", label: "Home", icon: "house" },
    { id: "create", label: "Create", icon: "quote-studio" },
    { id: "chat", label: "AI Studio", icon: "ai-studio" },
    { id: "designer", label: "Designer Studio", icon: "designer-studio" },
    { id: "queue", label: "Bluesky Queue", icon: "bluesky-queue" },
    { id: "universe", label: "Quote Universe", icon: "quote-universe" },
    { id: "explore", label: "Explore", icon: "explore" },
    { id: "analytics", label: "Analytics", icon: "analytics" },
    { id: "archive", label: "Archive", icon: "archive" },
    { id: "settings", label: "Settings", icon: "settings" },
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
  const REDUCED_MOTION =
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function debounce(fn, ms) {
    let timer = 0;
    return function () {
      const ctx = this;
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(ctx, args), ms || 120);
    };
  }

  function toast(msg) {
    if (typeof window.showToast === "function") window.showToast(msg);
  }
  async function copy(text, btn, okMsg) {
    if (!text) return;
    const doneMsg = okMsg || "Copied to clipboard";
    if (typeof window.copyTextWithFeedback === "function" && btn) {
      try {
        await window.copyTextWithFeedback(text, btn);
        return;
      } catch (_) {}
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        toast(doneMsg);
        return;
      }
    } catch (_) {}
    // Legacy fallback for older mobile browsers / non-secure contexts.
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      toast(ok ? doneMsg : "Copy failed");
    } catch (_) {
      toast("Copy failed");
    }
  }

  function quoteLink(quote) {
    return location.origin + location.pathname + "?q=" + encodeURIComponent(String(quote || "").trim());
  }

  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // Escape a quote and wrap search hits in <mark> without breaking HTML safety.
  function highlightMatchHtml(text, query) {
    const raw = String(text == null ? "" : text);
    const q = String(query || "").trim();
    if (q.length < 2) return esc(raw);
    const parts = q
      .split(/\s+/)
      .filter((w) => w.length >= 2)
      .map(escapeRegExp);
    if (!parts.length) return esc(raw);
    let re;
    try {
      re = new RegExp("(" + parts.join("|") + ")", "gi");
    } catch (_) {
      return esc(raw);
    }
    let out = "";
    let last = 0;
    let m;
    while ((m = re.exec(raw))) {
      if (!m[0]) {
        re.lastIndex += 1;
        continue;
      }
      out += esc(raw.slice(last, m.index)) + '<mark class="lq-mark">' + esc(m[0]) + "</mark>";
      last = m.index + m[0].length;
    }
    out += esc(raw.slice(last));
    return out;
  }

  // ---- PWA install + offline helpers ----
  function isStandalone() {
    try {
      return (
        (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
        window.navigator.standalone === true
      );
    } catch (_) {
      return false;
    }
  }

  function updateInstallUi() {
    const btn = $("lqInstallBtn");
    const note = $("lqInstallNote");
    if (!btn && !note) return;
    const installed = isStandalone();
    if (btn) {
      btn.textContent = installed ? "App installed" : installPromptEvent ? "Install app" : "Install / add to home screen";
      btn.classList.toggle("lq-btn-primary", Boolean(installPromptEvent) && !installed);
      btn.disabled = installed;
    }
    if (note) {
      note.textContent = installed
        ? "Running as an installed app. Static assets and the last posts are available offline."
        : installPromptEvent
          ? "Install Hollow Wisdom for a full-screen, offline-ready app with its own home-screen icon."
          : "Offline-ready: the app shell and last loaded posts are cached. To install, use your browser menu → Install app, or Share → Add to Home Screen on iPhone/iPad.";
    }
  }

  async function promptInstallApp() {
    if (isStandalone()) {
      toast("Already running as an installed app");
      return;
    }
    if (!installPromptEvent) {
      toast("Use your browser menu → Install app, or Share → Add to Home Screen");
      return;
    }
    try {
      installPromptEvent.prompt();
      const choice = await installPromptEvent.userChoice;
      installPromptEvent = null;
      updateInstallUi();
      if (choice && choice.outcome === "accepted") toast("Installing Hollow Wisdom…");
    } catch (_) {
      toast("Install prompt unavailable");
    }
  }

  function copyPostingSchedule() {
    const slots = typeof window.hwUpcomingSlots === "function" ? window.hwUpcomingSlots(5) : [];
    if (!slots.length) {
      toast("Schedule is not ready yet");
      return;
    }
    const lines = slots.map((t, i) => (i === 0 ? "Next" : "#" + (i + 1)) + ": " + new Date(t).toLocaleString());
    copy("Upcoming Hollow Wisdom posts:\n" + lines.join("\n"), null, "Posting schedule copied");
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installPromptEvent = e;
    updateInstallUi();
  });
  window.addEventListener("appinstalled", () => {
    installPromptEvent = null;
    updateInstallUi();
    toast("Hollow Wisdom installed");
  });

  // Copy a deep link to the quote. When preferNative is set (e.g. the palette
  // "Share latest quote" action) touch devices get the native share sheet.
  async function shareQuote(quote, btn, preferNative) {
    const text = String(quote || "").trim();
    if (!text) return;
    const url = quoteLink(text);
    const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    if (preferNative && coarse && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Hollow Wisdom", text, url });
        if (btn) {
          const orig = btn.textContent;
          btn.textContent = "Shared";
          setTimeout(() => {
            if (btn.textContent === "Shared") btn.textContent = orig;
          }, 1400);
        }
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    await copy(url, btn, "Quote link copied");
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
  function icon(name, size, opts) {
    const s = size || 14;
    if (typeof window.LemoIcon === "function") {
      const o = opts && typeof opts === "object" ? Object.assign({}, opts, { size: s }) : { size: s };
      return window.LemoIcon(name, o);
    }
    return "";
  }
  function illustration(name, className) {
    if (typeof window.LemoIllustration === "function") return window.LemoIllustration(name, { className: className || "" });
    return "";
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
      sort: "newest",
      favOnly: false,
      visible: 24,
      expanded: {},
    },
    analytics: {
      period: 14,
    },
    queue: {
      items: [],
      loaded: false,
      loading: false,
      error: "",
      filter: "all",
      selection: new Map(),
      modalItems: [],
      modalMode: "selection",
      modalError: "",
      addBusy: false,
      editId: null,
      editBusy: false,
      busy: {},
      designBusy: false,
      limits: { maxTextLength: 300, maxAltLength: 1000, maxImageBytes: 950000 },
      lastLoadedAt: 0,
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
    // Share the in-flight request so concurrent callers (view hooks + idle
    // preload + palette) all resolve once the archive is really ready.
    if (state.archiveLoading && state.archivePromise) return state.archivePromise;
    state.archiveLoading = true;
    state.archivePromise = (async () => {
      const sources = [
        "./posted.json",
        "https://raw.githubusercontent.com/bigem-hub/bluesky_quote_generation/main/posted.json",
      ];
      let best = null;
      try {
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
          // Force the palette + universe caches to see the new archive.
          paletteState.poolAt = 0;
          state.universeSig = "";
        }
      } finally {
        state.archiveLoading = false;
        state.archivePromise = null;
      }
      return state.archive;
    })();
    return state.archivePromise;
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
    return NAV.map((n) => {
      const badge = n.id === "queue" ? '<span class="lq-nav-badge" data-lq-nav-badge="queue" hidden></span>' : "";
      return (
        '<button type="button" class="lq-nav-btn" data-lq-nav="' +
        n.id +
        '" title="' +
        esc(n.label) +
        '">' +
        icon(n.icon) +
        "<span>" +
        esc(n.label) +
        "</span>" +
        badge +
        "</button>"
      );
    }).join("");
  }

  function buildViewShell() {
    return (
      '<section class="lq-view" data-lq-view="home">' +
      '  <div class="lq-view-head lq-home-head"><div><span class="lq-eyebrow lq-eyebrow-ico">' + icon("quote-studio", 14) + ' LemoQuote 2.0</span><h1>Studio shelf</h1><p>Your generator, designer and exploration tools — the live bot dashboard above is untouched.</p></div>' +
      '    <div class="lq-head-actions"><button type="button" class="lq-btn lq-btn-primary" data-lq-nav="create">' + icon("plus", 14) + ' New quote</button><button type="button" class="lq-btn" data-lq-nav="designer">' + icon("designer-studio", 14) + ' Open Designer</button></div>' +
      '    <div class="lq-home-art" aria-hidden="true">' + illustration("shelf", "lq-illustration-shelf") + '</div></div>' +
      '  <div class="lq-grid-2">' +
      '    <div class="lq-panel"><div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Quick start</span><span class="lq-panel-sub" id="lqHomeCounts">—</span></div>' +
      '      <div class="lq-chip-row">' +
      '        <button type="button" class="lq-chip" data-lq-nav="create">' + icon("quote-studio", 14) + ' Mood generator</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="chat">' + icon("ai-studio", 14) + ' AI quote chat</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="designer">' + icon("designer-studio", 14) + ' Designer Studio</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="queue">' + icon("bluesky-queue", 14) + ' Bluesky Queue</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="universe">' + icon("quote-universe", 14) + ' Quote Universe</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="explore">' + icon("explore", 14) + ' Explore tools</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="analytics">' + icon("analytics", 14) + ' Analytics</button>' +
      '        <button type="button" class="lq-chip" data-lq-nav="archive">' + icon("archive", 14) + ' Time Machine</button>' +
      "      </div>" +
      '      <div class="lq-empty lq-empty-inline" id="lqHomeTip">Pick a mood and a personality in Create, or ask the AI quote chat for something specific.</div>' +
      "    </div>" +
      '    <div class="lq-panel"><div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Drafts</span><span class="lq-panel-sub" id="lqHomeDraftCount">0 saved</span></div>' +
      '      <div class="lq-drafts" id="lqHomeDrafts"></div>' +
      "    </div>" +
      "  </div>" +
      '  <div class="lq-grid-2 lq-home-stats">' +
      '    <div class="lq-panel lq-milestone-panel">' +
      '      <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Publishing milestone</span><span class="lq-panel-sub" id="lqMilestoneSub">—</span></div>' +
      '      <div class="lq-milestone-track" id="lqMilestoneTrack" role="progressbar" aria-label="Progress to next publishing milestone" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="lq-milestone-fill" id="lqMilestoneBar"></div></div>' +
      '      <div class="lq-note" id="lqMilestoneNote">Every 50 published quotes is a new milestone.</div>' +
      "    </div>" +
      '    <div class="lq-panel lq-slots-panel">' +
      '      <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Upcoming posting slots</span><span class="lq-panel-sub" id="lqSlotsSub">—</span></div>' +
      '      <div class="lq-slot-list" id="lqSlotsList"><div class="lq-empty">Slot times appear once the timer is ready.</div></div>' +
      '      <div class="lq-note">Follows the live 10-minute cadence from your newest post. Tap Copy schedule in Quick Jump (Ctrl / ⌘ + K) to share the next slots.</div>' +
      "    </div>" +
      "  </div>" +
      "</section>" +
      '<section class="lq-view" data-lq-view="create" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow lq-eyebrow-ico">' + icon("quote-studio", 14) + ' Create</span><h1>Mood generator</h1><p>Choose one or more emotions, pick a personality, and generate original quotes in that voice. Switching personality never clears your prompt or results.</p></div></div>' +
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
      '    <div class="lq-quote-list" id="lqCreateResults"><div class="lq-empty lq-empty-illustrated"><div class="lq-empty-art">' + illustration("empty-designs") + '</div>Your generated variations will appear here. Each one can be refined, shortened, expanded, sent to the Designer Studio, or saved to drafts.</div></div>' +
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
        '<div class="guide-row"><span class="guide-key">Nav bar</span><span>Switch between Home, Create, AI Studio, Designer Studio, Bluesky Queue, Quote Universe, Explore, Analytics, Archive and Settings. Home keeps every original dashboard card.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Create</span><span>Pick multiple moods and an AI personality to generate quote variations. Personality switches never clear your prompt or results.</span></div>' +
        '<div class="guide-row"><span class="guide-key">AI Studio</span><span>Chat naturally about a feeling or situation. Refine, shorten, expand, change tone, regenerate, save to drafts or send to the Designer.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Designer Studio</span><span>Visual quote editor with fonts, sizing, gradients, images, drag positioning, shadows, watermarks, templates, 1:1 / 9:16 / 16:9, undo/redo and PNG export.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Bluesky Queue</span><span>Select quotes in Create or AI Studio (or add a visual from Designer Studio) and send them to the existing Bluesky Bot queue. Preview, edit, schedule or publish immediately — the same scheduler and poster deliver everything.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Quote Universe</span><span>Interactive clustered map of quotes. Drag to pan, scroll to zoom, click a node to see its details and similar quotes.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Explore</span><span>Roulette, Daily Challenge, Quote vs Quote, Hall of Fame, Quote DNA, Remix, Originality Checker and Voice-to-Quote.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Analytics</span><span>Charts built only from real data available here: published archive, posting frequency, categories and your local favourites/votes.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Archive</span><span>Searchable chronological Time Machine with date, theme and media filters, plus publication details.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Quick Jump · Ctrl / ⌘ + K</span><span>Open the command palette from anywhere to jump between views, search published quotes, share or copy links, resurface random quotes/favourites, switch themes and run actions. On mobile tap the floating search button (or press / on a keyboard).</span></div>' +
        '<div class="guide-row"><span class="guide-key">Share links</span><span>Use Link on any recent or archived quote to share or copy a <code>?q=</code> deep link. Opening it jumps straight to that quote in the Archive.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Archive power tools</span><span>Sort by newest, oldest, longest or shortest, toggle Favourites only, and export the currently filtered archive to CSV. Search matches are highlighted in results.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Duplicate radar</span><span>In Archive, scan for exact duplicates and near-duplicate quotes using word overlap. Open either version in the Archive or ignore a pair you have reviewed.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Weekly digest</span><span>Analytics builds a live “This week in quotes” recap — publish counts, active days, top theme and quote of the week — ready to copy or download as Markdown.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Install &amp; offline</span><span>Install Hollow Wisdom as an app from Settings → Appearance or your browser menu. The shell and last loaded posts stay available when you are offline.</span></div>' +
        '<div class="guide-row"><span class="guide-key">Go to view · G then key</span><span>Press G then H (Home), C (Create), I (AI Studio), D (Designer), Q (Queue), U (Universe), E (Explore), N (Analytics), A (Archive) or S (Settings).</span></div>';
      guide.appendChild(group);
    }
    return true;
  }

  function setView(view, fromHash) {
    if (!NAV.some((n) => n.id === view)) view = "home";
    // Stop the Quote Universe animation immediately when leaving its view.
    if (view !== "universe" && state.universe && state.universe.raf) {
      window.cancelAnimationFrame(state.universe.raf);
      state.universe.raf = 0;
    }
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
      '  <div class="lq-view-head"><div><span class="lq-eyebrow lq-eyebrow-ico">' + icon("ai-studio", 14) + ' AI Studio</span><h1>AI quote chat</h1><p>Describe an emotion, situation or half-formed thought in plain language. The assistant replies and returns original variations you can refine, shorten, expand, change tone, save or design.</p></div>' +
      '    <div class="lq-head-actions"><button type="button" class="lq-btn" id="lqChatClear">' + icon("plus", 14) + ' New conversation</button></div></div>' +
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
      '          <div class="lq-voice-row"><button type="button" class="lq-btn lq-btn-sm lq-mic-btn" id="lqChatMic" title="Dictate a thought">' + icon("mic", 13) + ' <span class="lq-btn-label">Voice</span></button><span class="lq-status" id="lqChatStatus">Enter to send · Shift+Enter for a new line</span></div>' +
      '          <button type="button" class="lq-btn lq-btn-primary" id="lqChatSend">' + icon("sparkles", 13) + ' Generate</button>' +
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
      '  <div class="lq-view-head"><div><span class="lq-eyebrow lq-eyebrow-ico">' + icon("designer-studio", 14) + ' Designer Studio</span><h1>Visual quote editor</h1><p>Typography, gradients, images, text placement, shadows, watermark and export — with live preview, undo/redo and saved designs.</p></div>' +
      '    <div class="lq-head-actions">' +
      '      <button type="button" class="lq-btn lq-btn-sm" id="lqDesignUndo" title="Undo">' + icon("undo-2", 13) + ' Undo</button>' +
      '      <button type="button" class="lq-btn lq-btn-sm" id="lqDesignRedo" title="Redo">' + icon("redo-2", 13) + ' Redo</button>' +
      '      <button type="button" class="lq-btn lq-btn-accent" id="lqDesignExport">' + icon("download", 13) + ' Export PNG</button>' +
      '      <button type="button" class="lq-btn lq-btn-queue" id="lqDesignQueue" title="Add this finished design to the Bluesky Queue">' + icon("plus", 13) + ' Add to Bluesky Queue</button>' +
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
      '        <div class="lq-field" id="lqGradField"><span class="lq-label">Gradient</span><div class="lq-control-row"><input type="color" id="lqGradA" class="lq-color" /><input type="color" id="lqGradB" class="lq-color" /><span class="lq-status lq-swap-mark">' + icon("arrow-left-right", 14, { label: "Gradient start to end" }) + '</span></div></div>' +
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
      '  <div class="lq-view-head"><div><span class="lq-eyebrow lq-eyebrow-ico">' + icon("quote-universe", 14) + ' Quote Universe</span><h1>Every quote is a star</h1><p>Quotes cluster by mood, topic and shared meaning. Drag to pan, scroll or pinch to zoom, hover for a preview and click a node to explore its neighbours.</p></div>' +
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
      '  <div class="lq-view-head"><div><span class="lq-eyebrow lq-eyebrow-ico">' + icon("explore", 14) + ' Explore</span><h1>Discovery &amp; play</h1><p>Eight small tools built on your real archive and the AI endpoint — no fabricated metrics or placeholder results.</p></div></div>' +
      '  <div class="lq-subtabs" id="lqExploreTabs">' +
      '    <button type="button" class="lq-chip active" data-lq-tab="roulette">' + icon("dices", 14) + ' Roulette</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="challenge">' + icon("square-pen", 14) + ' Daily Challenge</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="duel">' + icon("quote-battle", 14) + ' Quote vs Quote</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="hall">' + icon("achievements", 14) + ' Hall of Fame</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="dna">' + icon("dna", 14) + ' Quote DNA</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="remix">' + icon("sliders-horizontal", 14) + ' Remix</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="originality">' + icon("search", 14) + ' Originality</button>' +
      '    <button type="button" class="lq-chip" data-lq-tab="voice">' + icon("mic", 14) + ' Voice-to-Quote</button>' +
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
      '    <div class="lq-actions"><button type="button" class="lq-btn lq-mic-btn" id="lqVoiceBtn">' + icon("mic", 13) + ' <span class="lq-btn-label">Record</span></button><button type="button" class="lq-btn lq-btn-primary" id="lqVoicePolish">' + icon("sparkles", 13) + ' Polish into quote</button><span class="lq-status" id="lqVoiceStatus"></span></div>' +
      '    <div class="lq-quote-list" id="lqVoiceResults"></div>' +
      "  </div>" +
      "</section>" +
      '<section class="lq-view" data-lq-view="queue" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow lq-eyebrow-ico">' + icon("bluesky-queue", 14) + ' Bluesky Queue</span><h1>Bluesky Queue</h1><p>Everything here goes through the existing Bluesky bot and scheduler — the same poster, credentials and 10-minute cadence as automatic posting. Add text from Create or AI Studio, or a finished visual from Designer Studio.</p></div>' +
      '    <div class="lq-head-actions"><button type="button" class="lq-btn lq-btn-sm" id="lqQueueRefresh">' + icon("refresh-ccw", 13) + ' Refresh</button><button type="button" class="lq-btn lq-btn-sm" data-lq-nav="create">' + icon("plus", 13) + ' New quote</button><button type="button" class="lq-btn lq-btn-sm lq-btn-accent" data-lq-nav="designer">' + icon("designer-studio", 13) + ' Open Designer</button></div></div>' +
      '  <div class="lq-kpi-grid" id="lqQueueStats"></div>' +
      '  <div class="lq-panel lq-queue-panel">' +
      '    <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Queued posts</span><span class="lq-panel-sub" id="lqQueueSummary">Loading queue…</span></div>' +
      '    <div class="lq-subtabs" id="lqQueueFilters"></div>' +
      '    <div class="lq-queue-list" id="lqQueueList"><div class="lq-loading"><span class="lq-spinner"></span> Loading queue…</div></div>' +
      "  </div>" +
      "</section>" +
      '<section class="lq-view" data-lq-view="analytics" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow lq-eyebrow-ico">' + icon("analytics", 14) + ' Analytics</span><h1>Real signals only</h1><p>Every number below is computed from your published archive, the live data feed and your local activity. Engagement telemetry (likes, reposts) is not available, so it is never invented.</p></div>' +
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
      '  <div class="lq-chart-card lq-digest-card" id="lqDigestPanel"><div class="lq-chart-head"><span class="lq-chart-title">This week in quotes</span><span class="lq-chart-sub" id="lqDigestRange">last 7 days</span></div>' +
      '    <div id="lqDigestBody"><div class="lq-loading"><span class="lq-spinner"></span> Loading archive…</div></div>' +
      '    <div class="lq-actions"><button type="button" class="lq-btn lq-btn-sm" id="lqDigestCopy">' + icon("copy", 13) + ' Copy digest</button><button type="button" class="lq-btn lq-btn-sm" id="lqDigestDownload">' + icon("download", 13) + ' Download .md</button></div>' +
      '    <div class="lq-note">Computed live from your archive for the last 7 days. Nothing is uploaded — the digest is generated in this browser.</div>' +
      "  </div>" +
      "</section>" +
      '<section class="lq-view" data-lq-view="archive" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow lq-eyebrow-ico">' + icon("archive", 14) + ' Archive</span><h1>Quote Time Machine</h1><p>Browse every published quote in chronological order. Search, filter by date, theme, media or favourites, sort the results, export CSV and share deep links to any quote.</p></div>' +
      '    <div class="lq-head-actions"><button type="button" class="lq-btn lq-btn-sm" id="lqArchReload">Reload archive</button></div></div>' +
      '  <div class="lq-filter-bar">' +
      '    <div class="lq-field lq-search-field"><label class="lq-label" for="lqArchSearch">Search</label><input type="search" id="lqArchSearch" class="lq-input" placeholder="Word, phrase, theme or source…" /></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqArchFrom">From date</label><input type="date" id="lqArchFrom" class="lq-input" /></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqArchTo">To date</label><input type="date" id="lqArchTo" class="lq-input" /></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqArchTheme">Theme</label><select id="lqArchTheme" class="lq-select"></select></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqArchMedia">Media</label><select id="lqArchMedia" class="lq-select"><option value="all">All</option><option value="image">With image</option><option value="text">Text only</option></select></div>' +
      '    <div class="lq-field"><label class="lq-label" for="lqArchSort">Sort</label><select id="lqArchSort" class="lq-select"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="longest">Longest quotes</option><option value="shortest">Shortest quotes</option></select></div>' +
      "  </div>" +
      '  <div class="lq-panel-head" style="padding:0 2px;"><span class="lq-status" id="lqArchSummary">Loading archive…</span><span class="lq-arch-tools"><button type="button" class="lq-btn lq-btn-sm lq-btn-ghost" id="lqArchDupScan">' + icon("search", 13) + ' Duplicate radar</button><button type="button" class="lq-btn lq-btn-sm lq-btn-ghost" id="lqArchFavOnly" aria-pressed="false">' + icon("star", 13) + ' Favourites only</button><button type="button" class="lq-btn lq-btn-sm lq-btn-ghost" id="lqArchExportCsv">Export CSV</button><button type="button" class="lq-btn lq-btn-sm lq-btn-ghost" id="lqArchClear">Clear filters</button></span></div>' +
      '  <div class="lq-panel lq-dup-panel" id="lqArchDupPanel" hidden>' +
      '    <div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Duplicate radar</span><span class="lq-panel-sub" id="lqArchDupSub">—</span></div>' +
      '    <div class="lq-dup-list" id="lqArchDupList"></div>' +
      "  </div>" +
      '  <div class="lq-archive-list" id="lqArchList"></div>' +
      '  <div class="lq-actions"><button type="button" class="lq-btn" id="lqArchMore" hidden>Load more</button></div>' +
      "</section>" +
      '<section class="lq-view" data-lq-view="settings" hidden>' +
      '  <div class="lq-view-head"><div><span class="lq-eyebrow lq-eyebrow-ico">' + icon("settings", 14) + ' Settings</span><h1>Studio preferences</h1><p>Appearance, defaults and local data tools. Existing dashboard settings and server configuration are unchanged.</p></div></div>' +
      '  <div class="lq-settings-grid">' +
      '    <div class="lq-panel"><div class="lq-panel-head"><span class="lq-panel-title"><span class="lq-dot"></span>Appearance</span><span class="lq-panel-sub">uses the existing theme system</span></div>' +
      '      <div class="lq-chip-row" id="lqThemeChoices"><button type="button" class="lq-chip" data-lq-theme="midnight">Midnight ink</button><button type="button" class="lq-chip" data-lq-theme="ocean">Low tide</button><button type="button" class="lq-chip" data-lq-theme="paper">Newsprint</button><button type="button" class="lq-chip" data-lq-theme="sunset">Last light</button><button type="button" class="lq-chip" data-lq-theme="forest">Moss</button></div>' +
      '      <div class="lq-note">Theme changes also sync with the swatches in the header above the dashboard.</div>' +
      '      <div class="lq-actions"><button type="button" class="lq-btn" id="lqOpenGuideBtn">Open site guide</button><button type="button" class="lq-btn" id="lqInstallBtn">' + icon("download", 13) + ' Install / add to home screen</button></div>' +
      '      <div class="lq-note" id="lqInstallNote">Offline-ready: the app shell and last loaded posts are cached. To install, use your browser menu → Install app, or Share → Add to Home Screen on iPhone/iPad.</div>' +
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
        '" data-persona="" style="--lq-accent:#94a3b8"><span class="lq-persona-icon">' + icon("sparkles", 15) + '</span><span><span class="lq-persona-name">Neutral voice</span><span class="lq-persona-tag">Let the mood and topic lead</span></span></button>';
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
        icon(p.icon, 15) +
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
      list.innerHTML = '<div class="lq-empty lq-empty-illustrated lq-empty-compact"><div class="lq-empty-art">' + illustration("empty-designs") + '</div>No drafts yet. Generate a quote in Create or AI Studio and tap “Save draft”.</div>';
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
    // Publishing milestone progress
    const total = Math.max(0, Number(state.total) || 0);
    const stepSize = 50;
    const nextMilestone = (Math.floor(total / stepSize) + 1) * stepSize;
    const prevMilestone = nextMilestone - stepSize;
    const atMilestone = total > 0 && total % stepSize === 0;
    const pct = atMilestone ? 100 : Math.max(0, Math.min(100, ((total - prevMilestone) / stepSize) * 100));
    const mSub = $("lqMilestoneSub");
    if (mSub) mSub.textContent = total + " / " + nextMilestone + " published";
    const mBar = $("lqMilestoneBar");
    if (mBar) mBar.style.width = (total === 0 ? 0 : Math.max(pct, 3)).toFixed(1) + "%";
    const mTrack = $("lqMilestoneTrack");
    if (mTrack) mTrack.setAttribute("aria-valuenow", String(Math.round(total === 0 ? 0 : pct)));
    const mNote = $("lqMilestoneNote");
    if (mNote) {
      const rem = nextMilestone - total;
      mNote.textContent = atMilestone
        ? "Milestone reached — " + total + " quotes published! Next stop: " + nextMilestone + "."
        : rem + " more " + (rem === 1 ? "quote" : "quotes") + " to reach " + nextMilestone + " published quotes.";
    }
    renderHomeSlots();
  }

  function renderHomeSlots() {
    const box = $("lqSlotsList");
    if (!box) return;
    const slots = typeof window.hwUpcomingSlots === "function" ? window.hwUpcomingSlots(5) : [];
    if (!slots.length) return;
    const sig = slots.join(",");
    if (sig === lastSlotsSig) return;
    lastSlotsSig = sig;
    const sub = $("lqSlotsSub");
    if (sub) sub.textContent = "next " + slots.length + " · 10 min cadence";
    const todayKeyStr = todayKey();
    const tomorrowKeyStr = todayKey(new Date(Date.now() + 86400000));
    box.innerHTML = slots
      .map((t, i) => {
        const d = new Date(t);
        const dayKey = todayKey(d);
        const dayLabel =
          dayKey === todayKeyStr
            ? "Today"
            : dayKey === tomorrowKeyStr
              ? "Tomorrow"
              : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
        const local = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        const utc = String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0");
        return (
          '<div class="lq-slot-row' +
          (i === 0 ? " is-next" : "") +
          '"><span class="lq-slot-badge">' +
          (i === 0 ? "Next" : "#" + (i + 1)) +
          '</span><span class="lq-slot-time">' +
          esc(local) +
          '</span><span class="lq-slot-day">' +
          esc(dayLabel) +
          '</span><span class="lq-slot-utc lq-mono">' +
          utc +
          " UTC</span></div>"
        );
      })
      .join("");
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
        '"><span class="lq-mood-icon" aria-hidden="true">' +
        icon(m.icon, 14) +
        '</span><span class="lq-mood-label">' +
        esc(m.name) +
        "</span></button>"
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
    const source = o.source || "create";
    const qkey = textQueueKey(text);
    return (
      '<div class="lq-quote-card lq-q-item' +
      small +
      '" data-lq-card="' +
      cid +
      '" data-lq-kind="text" data-lq-source="' +
      esc(source) +
      '" data-lq-text="' +
      esc(text) +
      '" data-lq-qkey="' +
      esc(qkey) +
      '">' +
      queueCardHeadHtml() +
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
        '<div class="lq-empty lq-empty-illustrated"><div class="lq-empty-art">' + illustration("empty-designs") + '</div>Your generated variations will appear here. Each one can be refined, shortened, expanded, sent to the Designer Studio, or saved to drafts.</div>';
      syncQueueSelectionUi();
      return;
    }
    box.innerHTML = state.create.results
      .map((r) =>
        createQuoteCardHtml(r.text, {
          id: r.id,
          personality: state.create.personality,
          source: "create",
        })
      )
      .join("");
    syncQueueSelectionUi();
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
  async function transformInto(btn, op, text, slot, personality, moods, source) {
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
        texts.map((t) => createQuoteCardHtml(t, { small: true, transform: false, personality, source: source || "create" })).join("") +
        "</div>";
      renderHome();
      syncQueueSelectionUi();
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
        icon(m.icon, 13) +
        " <span>" +
        esc(m.name) +
        "</span></button>"
    ).join("");
  }

  function renderChatLog() {
    const log = $("lqChatLog");
    if (!log) return;
    if (!state.chat.messages.length) {
      log.innerHTML =
        '<div class="lq-empty lq-empty-illustrated"><div class="lq-empty-art">' + illustration("empty-chat") + '</div>Say what you are feeling or the situation you are writing for. For example: “Write something about missing someone you know you will never meet again.” I will reply with a few original variations.</div>';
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
              '<div class="lq-msg assistant"><div class="lq-bubble" style="color:#fca5a5;">' + icon("triangle-alert", 13, { className: "lq-alert-icon" }) + ' ' +
              esc(m.error) +
              '</div><div class="lq-actions"><button type="button" class="lq-btn lq-btn-sm" data-lq-act="chat-regen" data-lq-index="' +
              idx +
              '">' + icon("refresh-ccw", 13) + ' Regenerate</button></div></div>';
          } else {
            const qs = (m.quotes || []).map((q) => (typeof q === "string" ? q : q.text)).filter(Boolean);
            html += '<div class="lq-msg assistant">';
            if (m.reply) html += '<div class="lq-bubble">' + esc(m.reply) + "</div>";
            qs.forEach((t, qi) => {
              const vid = "v" + idx + "_" + qi;
              const vkey = textQueueKey(t);
              html +=
                '<div class="lq-variation lq-q-item" data-lq-variation="' +
                vid +
                '" data-lq-kind="text" data-lq-source="ai-studio" data-lq-text="' +
                esc(t) +
                '" data-lq-qkey="' +
                esc(vkey) +
                '">' +
                queueCardHeadHtml() +
                '<div class="lq-variation-text">' +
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
              '">' + icon("refresh-ccw", 13) + ' Regenerate reply</button>' +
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
    syncQueueSelectionUi();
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
          idleLabel: "Voice",
          idleIcon: "mic",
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
  function dictationBtnHtml(iconName, label) {
    return icon(iconName, 13) + ' <span class="lq-btn-label">' + esc(label) + "</span>";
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
    opts.btn.innerHTML = dictationBtnHtml("square", "Stop");
    opts.btn.setAttribute("aria-pressed", "true");
    const session = { rec, btn: opts.btn };
    activeDictation = session;
    const cleanup = () => {
      if (activeDictation === session) activeDictation = null;
      opts.btn.classList.remove("recording");
      opts.btn.removeAttribute("aria-pressed");
      opts.btn.innerHTML = dictationBtnHtml(opts.idleIcon || "mic", opts.idleLabel || "Record");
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

  /* ------------------------------ Bluesky Queue: core helpers ------------------------------ */
  const QUEUE_STATUS_LABELS = {
    pending: "Pending",
    scheduled: "Scheduled",
    posting: "Publishing",
    published: "Published",
    failed: "Failed",
  };
  const QUEUE_SOURCE_LABELS = {
    create: "Create",
    "ai-studio": "AI Studio",
    designer: "Designer Studio",
  };
  const QUEUE_ACTIVE_STATUSES = new Set(["pending", "scheduled", "posting"]);
  const QUEUE_FILTERS = [
    { id: "all", label: "All" },
    { id: "active", label: "Active" },
    { id: "pending", label: "Pending" },
    { id: "scheduled", label: "Scheduled" },
    { id: "published", label: "Published" },
    { id: "failed", label: "Failed" },
  ];

  function queueLimits() {
    return state.queue.limits || { maxTextLength: 300, maxAltLength: 1000, maxImageBytes: 950000 };
  }

  function queueNormText(text) {
    return String(text == null ? "" : text).replace(/\r\n/g, "\n").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function textQueueKey(text) {
    return "text:" + queueNormText(text);
  }

  function queueSourceLabel(source) {
    const s = String(source || "").toLowerCase();
    if (s === "chat") return "AI Studio";
    return QUEUE_SOURCE_LABELS[s] || "Create";
  }

  function safeImageSrc(url) {
    const u = String(url || "").trim();
    if (/^data:image\/(png|jpe?g|webp);base64,/i.test(u)) return u;
    if (/^https:\/\/raw\.githubusercontent\.com\//i.test(u)) return u;
    if (/^\.?\//.test(u)) return u;
    return "";
  }

  function queueActiveTextExists(text) {
    const n = queueNormText(text);
    if (!n) return false;
    return state.queue.items.some(
      (it) => it && it.kind === "text" && QUEUE_ACTIVE_STATUSES.has(it.status) && queueNormText(it.text) === n
    );
  }

  function queueActiveMediaExists(sha) {
    if (!sha) return false;
    return state.queue.items.some(
      (it) => it && it.kind === "image" && QUEUE_ACTIVE_STATUSES.has(it.status) && it.media && it.media.sha256 === sha
    );
  }

  function queueActiveCount() {
    return state.queue.items.filter((it) => it && QUEUE_ACTIVE_STATUSES.has(it.status)).length;
  }

  function queuePayloadFromEl(el) {
    const text = el.dataset.lqText || "";
    const source = el.dataset.lqSource || "create";
    return {
      key: textQueueKey(text),
      kind: "text",
      text,
      alt: "",
      source,
      sourceLabel: queueSourceLabel(source),
      media: null,
    };
  }

  function queueSelectFromEl(el) {
    const payload = queuePayloadFromEl(el);
    if (!String(payload.text || "").trim()) return;
    if (!state.queue.selection.has(payload.key)) state.queue.selection.set(payload.key, payload);
    syncQueueSelectionUi();
  }

  function queueToggleFromEl(el) {
    const payload = queuePayloadFromEl(el);
    if (state.queue.selection.has(payload.key)) state.queue.selection.delete(payload.key);
    else if (String(payload.text || "").trim()) state.queue.selection.set(payload.key, payload);
    syncQueueSelectionUi();
  }

  function queueCardHeadHtml() {
    return (
      '<div class="lq-q-head">' +
      '<button type="button" class="lq-q-check" data-lq-act="queue-toggle" aria-pressed="false" aria-label="Select quote for Bluesky Queue" title="Select for Bluesky Queue"><span class="lq-q-check-mark" aria-hidden="true">' + icon("check", 12) + '</span></button>' +
      '<span class="lq-q-badge" hidden></span>' +
      '<button type="button" class="lq-btn lq-btn-sm lq-btn-queue lq-q-add" data-lq-act="queue-add" title="Preview and add to the Bluesky Queue">' + icon("bluesky-queue", 13) + ' Add to Bluesky Queue</button>' +
      "</div>"
    );
  }

  function renderQueueNavBadge() {
    document.querySelectorAll("[data-lq-nav-badge='queue']").forEach((b) => {
      const n = queueActiveCount();
      if (n > 0) {
        b.hidden = false;
        b.textContent = n > 99 ? "99+" : String(n);
      } else {
        b.hidden = true;
        b.textContent = "";
      }
    });
  }

  function syncQueueSelectionUi() {
    if (els.viewRoot) {
      els.viewRoot.querySelectorAll("[data-lq-qkey]").forEach((el) => {
        const key = el.dataset.lqQkey;
        const selected = state.queue.selection.has(key);
        const queued = queueActiveTextExists(el.dataset.lqText || "");
        el.classList.toggle("lq-q-selected", selected);
        el.classList.toggle("lq-q-queued", queued);
        const chk = el.querySelector(".lq-q-check");
        if (chk) {
          chk.setAttribute("aria-pressed", selected ? "true" : "false");
          chk.setAttribute("aria-label", selected ? "Remove from Bluesky Queue selection" : "Select quote for Bluesky Queue");
          chk.title = selected ? "Selected — click to remove" : "Select for Bluesky Queue";
        }
        const badge = el.querySelector(".lq-q-badge");
        if (badge) {
          if (selected) {
            badge.hidden = false;
            badge.textContent = "Selected";
            badge.className = "lq-q-badge selected";
          } else if (queued) {
            badge.hidden = false;
            badge.textContent = "In queue";
            badge.className = "lq-q-badge queued";
          } else {
            badge.hidden = true;
            badge.textContent = "";
            badge.className = "lq-q-badge";
          }
        }
      });
    }
    renderQueueBar();
    renderQueueNavBadge();
  }

  function renderQueueBar() {
    const bar = $("lqQueueBar");
    if (!bar) return;
    const count = state.queue.selection.size;
    if (!count) {
      bar.hidden = true;
      document.body.classList.remove("lq-has-queue-bar");
      return;
    }
    bar.hidden = false;
    document.body.classList.add("lq-has-queue-bar");
    const c = $("lqQueueBarCount");
    if (c) c.textContent = count + (count === 1 ? " item selected" : " items selected");
    const sub = $("lqQueueBarSub");
    if (sub) sub.textContent = "Review, edit, then add to the Bluesky Queue";
  }

  /* ------------------------------ Bluesky Queue: API ------------------------------ */
  async function queueApi(payload, method) {
    const opts = {
      method: method || (payload ? "POST" : "GET"),
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      cache: "no-store",
    };
    if (payload) opts.body = JSON.stringify(payload);
    if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
      opts.signal = AbortSignal.timeout(45000);
    }
    let res;
    try {
      res = await fetch("/api/queue", opts);
    } catch (_) {
      throw new Error("Could not reach the queue endpoint. Check your connection and try again.");
    }
    let data = {};
    try {
      data = await res.json();
    } catch (_) {}
    if (!res.ok) {
      if (res.status === 401) throw new Error("Session expired. Lock and sign in again.");
      if (res.status === 429) throw new Error(data.error || "Rate limit reached — wait a moment and try again.");
      throw new Error(data.error || "Queue request failed (" + res.status + ").");
    }
    return data || {};
  }

  async function triggerQueuePublish() {
    let res;
    try {
      res = await fetch("/api/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
    } catch (_) {
      throw new Error("could not reach the trigger endpoint");
    }
    let data = {};
    try {
      data = await res.json();
    } catch (_) {}
    if (!res.ok) throw new Error(data.error || "trigger failed (" + res.status + ")");
    return data;
  }

  function upsertQueueItem(item) {
    if (!item || !item.id) return;
    const arr = state.queue.items.slice();
    const idx = arr.findIndex((x) => x && x.id === item.id);
    if (idx >= 0) arr[idx] = item;
    else arr.unshift(item);
    state.queue.items = arr;
    state.queue.loaded = true;
  }

  async function refreshQueue(opts) {
    const o = opts || {};
    if (state.queue.loading) return;
    state.queue.loading = true;
    if (!o.silent) state.queue.error = "";
    renderQueue();
    try {
      const data = await queueApi(null, "GET");
      state.queue.items = Array.isArray(data.items) ? data.items : [];
      if (data.limits && typeof data.limits === "object") {
        state.queue.limits = Object.assign({}, state.queue.limits, data.limits);
      }
      state.queue.loaded = true;
      state.queue.error = "";
      state.queue.lastLoadedAt = Date.now();
    } catch (err) {
      state.queue.error = err && err.message ? err.message : "Could not load the Bluesky Queue.";
    } finally {
      state.queue.loading = false;
      renderQueue();
      syncQueueSelectionUi();
    }
  }

  /* ------------------------------ Bluesky Queue: time helpers ------------------------------ */
  function toLocalDatetimeValue(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return (
      d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes())
    );
  }

  function defaultScheduleValue() {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setSeconds(0, 0);
    return toLocalDatetimeValue(d.toISOString());
  }

  function parseScheduleInput(value) {
    if (!value) return { error: "Pick a date and time, or choose automatic publishing." };
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return { error: "That scheduled time is not valid." };
    if (d.getTime() < Date.now() + 30000) return { error: "Pick a future time (or use Post now for immediate publishing)." };
    return { iso: d.toISOString(), ms: d.getTime() };
  }

  function formatQueueTime(iso, withTime) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    try {
      return withTime === false
        ? d.toLocaleDateString()
        : d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch (_) {
      return d.toLocaleString();
    }
  }

  function blueskyUriToUrl(uri) {
    const m = String(uri || "").match(/^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/]+)$/);
    if (!m) return "";
    return "https://bsky.app/profile/" + encodeURIComponent(m[1]) + "/post/" + encodeURIComponent(m[2]);
  }

  /* ------------------------------ Bluesky Queue: list rendering ------------------------------ */
  function canEditQueueItem(it) {
    return Boolean(it && it.status !== "published" && it.status !== "posting");
  }

  function queueMediaUrl(it) {
    if (!it || !it.media || !it.media.url) return "";
    const base = safeImageSrc(it.media.url);
    if (!base) return "";
    const v = it.media.sha256 ? String(it.media.sha256).slice(0, 10) : "";
    if (!v) return base;
    return base + (base.includes("?") ? "&" : "?") + "v=" + encodeURIComponent(v);
  }

  function bindQueueImageFallbacks(container) {
    if (!container) return;
    container.querySelectorAll("img.lq-q-img").forEach((img) => {
      if (img.dataset.lqBound) return;
      img.dataset.lqBound = "1";
      img.addEventListener("error", () => {
        const fb = document.createElement("div");
        fb.className = "lq-q-thumb-missing";
        fb.textContent = "Image unavailable";
        img.replaceWith(fb);
      });
    });
  }

  function sortedQueueItems() {
    const rank = { posting: 0, scheduled: 1, pending: 2, failed: 3, published: 4 };
    return state.queue.items.slice().sort((a, b) => {
      const ra = rank[a.status] == null ? 5 : rank[a.status];
      const rb = rank[b.status] == null ? 5 : rank[b.status];
      if (ra !== rb) return ra - rb;
      if (a.status === "scheduled" || a.status === "pending" || a.status === "posting") {
        const ta = Date.parse(a.scheduledAt || a.createdAt) || 0;
        const tb = Date.parse(b.scheduledAt || b.createdAt) || 0;
        return ta - tb;
      }
      const ua = Date.parse(a.updatedAt || a.publishedAt || a.createdAt) || 0;
      const ub = Date.parse(b.updatedAt || b.publishedAt || b.createdAt) || 0;
      return ub - ua;
    });
  }

  function queueItemHtml(it) {
    const status = QUEUE_STATUS_LABELS[it.status] ? it.status : "pending";
    const label = QUEUE_STATUS_LABELS[status] || status;
    const sourceLabel = it.sourceLabel || queueSourceLabel(it.source);
    const editable = canEditQueueItem(it);
    const busy = state.queue.busy[it.id] || "";
    const text = String(it.text || "");
    const isImg = it.kind === "image";
    const postUrl = blueskyUriToUrl(it.uri);
    let html = '<article class="lq-queue-card lq-q-status-' + esc(status) + (busy ? " is-busy" : "") + '" data-lq-qid="' + esc(it.id) + '">';
    if (isImg) {
      const url = queueMediaUrl(it);
      html +=
        '<button type="button" class="lq-q-thumb lq-q-thumb-btn" data-lq-qact="preview" data-lq-qid="' +
        esc(it.id) +
        '" title="Preview visual" aria-label="Preview visual">' +
        (url
          ? '<img class="lq-q-img" src="' + esc(url) + '" alt="' + esc(it.alt || "Queued visual") + '" loading="lazy" />'
          : '<span class="lq-q-thumb-missing">Image unavailable</span>') +
        '<span class="lq-q-thumb-zoom">Preview</span></button>';
    }
    html += '<div class="lq-queue-main">';
    html +=
      '<div class="lq-queue-meta">' +
      '<span class="lq-q-pill status ' + esc(status) + '">' + esc(label) + "</span>" +
      '<span class="lq-q-pill source">' + esc(sourceLabel) + "</span>" +
      '<span class="lq-q-pill type">' + (isImg ? "Visual" : "Text") + "</span>" +
      (busy ? '<span class="lq-status"><span class="lq-spinner"></span> ' + esc(busy) + "…</span>" : "") +
      "</div>";
    if (isImg) {
      html +=
        '<div class="lq-queue-text lq-queue-caption">' +
        (text.trim() ? esc(text) : '<span class="lq-muted">No caption — image only</span>') +
        "</div>";
      if (it.alt && String(it.alt).trim()) {
        html += '<div class="lq-queue-alt"><span class="lq-q-mini">Alt</span> ' + esc(it.alt) + "</div>";
      }
    } else {
      html += '<div class="lq-queue-text">' + esc(text) + "</div>";
    }
    const metaBits = ["Added " + esc(formatQueueTime(it.createdAt))];
    if (it.status === "scheduled" && it.scheduledAt) metaBits.push("Scheduled for " + esc(formatQueueTime(it.scheduledAt)));
    if (it.status === "pending") metaBits.push("Next available slot");
    if (it.publishedAt) metaBits.push("Published " + esc(formatQueueTime(it.publishedAt)));
    html += '<div class="lq-queue-times">' + metaBits.join(" · ") + "</div>";
    if (it.error) html += '<div class="lq-queue-error">' + icon("triangle-alert", 13, { className: "lq-alert-icon" }) + " <span>" + esc(it.error) + "</span></div>";
    html += '<div class="lq-actions lq-queue-actions">';
    if (isImg) {
      html +=
        '<button type="button" class="lq-btn lq-btn-sm" data-lq-qact="preview" data-lq-qid="' +
        esc(it.id) +
        '"' + (busy ? " disabled" : "") + ">Preview</button>";
    }
    if (editable) {
      html +=
        '<button type="button" class="lq-btn lq-btn-sm" data-lq-qact="edit" data-lq-qid="' +
        esc(it.id) +
        '"' + (busy ? " disabled" : "") + ">Edit</button>";
    }
    if (it.status === "failed") {
      html +=
        '<button type="button" class="lq-btn lq-btn-sm lq-btn-primary" data-lq-qact="retry" data-lq-qid="' +
        esc(it.id) +
        '"' + (busy ? " disabled" : "") + ">" + icon("refresh-ccw", 13) + " Retry</button>";
    }
    if (it.status !== "posting") {
      html +=
        '<button type="button" class="lq-btn lq-btn-sm lq-btn-danger" data-lq-qact="remove" data-lq-qid="' +
        esc(it.id) +
        '"' + (busy ? " disabled" : "") + ">Remove</button>";
    }
    if (postUrl) {
      html +=
        '<a class="lq-btn lq-btn-sm" href="' + esc(postUrl) + '" target="_blank" rel="noopener noreferrer">' + icon("external-link", 13) + " View on Bluesky</a>";
    }
    html += "</div></div></article>";
    return html;
  }

  function renderQueueStats() {
    const box = $("lqQueueStats");
    if (!box) return;
    const items = state.queue.items;
    const count = (st) => items.filter((it) => it && it.status === st).length;
    const cards = [
      { label: "Active", value: queueActiveCount(), hint: "Pending, scheduled or publishing" },
      { label: "Scheduled", value: count("scheduled"), hint: "Waiting for their time slot" },
      { label: "Published", value: count("published"), hint: "Delivered through the bot" },
      { label: "Failed", value: count("failed"), hint: "Need attention or a retry" },
    ];
    box.innerHTML = cards
      .map(
        (c) =>
          '<div class="lq-kpi"><span class="lq-kpi-label">' +
          c.label +
          '</span><span class="lq-kpi-value">' +
          c.value +
          '</span><span class="lq-kpi-hint">' +
          c.hint +
          "</span></div>"
      )
      .join("");
  }

  function renderQueueFilters() {
    const box = $("lqQueueFilters");
    if (!box) return;
    const items = state.queue.items;
    const countFor = (id) => {
      if (id === "all") return items.length;
      if (id === "active") return items.filter((it) => it && QUEUE_ACTIVE_STATUSES.has(it.status)).length;
      return items.filter((it) => it && it.status === id).length;
    };
    box.innerHTML = QUEUE_FILTERS.map(
      (f) =>
        '<button type="button" class="lq-chip' +
        (state.queue.filter === f.id ? " active" : "") +
        '" data-lq-qact="filter" data-lq-qfilter="' +
        f.id +
        '">' +
        esc(f.label) +
        ' <span class="lq-q-filter-count">' +
        countFor(f.id) +
        "</span></button>"
    ).join("");
  }

  function renderQueue() {
    renderQueueStats();
    renderQueueFilters();
    renderQueueNavBadge();
    const list = $("lqQueueList");
    const summary = $("lqQueueSummary");
    if (!list) return;
    const q = state.queue;
    if (summary) {
      if (q.error) summary.textContent = "Queue unavailable";
      else if (q.loading && !q.loaded) summary.textContent = "Loading queue…";
      else if (q.loading) summary.textContent = "Refreshing…";
      else if (!q.loaded) summary.textContent = "Loading queue…";
      else {
        summary.textContent =
          q.items.length +
          " total · " +
          queueActiveCount() +
          " active" +
          (q.lastLoadedAt
            ? " · updated " + new Date(q.lastLoadedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
            : "");
      }
    }
    if (q.loading && !q.loaded) {
      list.innerHTML = '<div class="lq-loading"><span class="lq-spinner"></span> Loading your Bluesky Queue…</div>';
      return;
    }
    if (q.error && !q.items.length) {
      list.innerHTML =
        '<div class="lq-empty lq-queue-error-box"><div class="lq-inline-alert">' + icon("triangle-alert", 14, { className: "lq-alert-icon" }) + " <span>" +
        esc(q.error) +
        '</span></div><div class="lq-actions" style="justify-content:center;margin-top:10px;"><button type="button" class="lq-btn lq-btn-sm" data-lq-qact="refresh">' + icon("refresh-ccw", 13) + ' Try again</button></div></div>';
      return;
    }
    const items = sortedQueueItems();
    const filtered = items.filter((it) => {
      if (!it) return false;
      if (q.filter === "all") return true;
      if (q.filter === "active") return QUEUE_ACTIVE_STATUSES.has(it.status);
      return it.status === q.filter;
    });
    let html = "";
    if (q.error) {
      html +=
        '<div class="lq-queue-banner err"><span class="lq-inline-alert">' + icon("triangle-alert", 14, { className: "lq-alert-icon" }) + " <span>" +
        esc(q.error) +
        '</span></span> <button type="button" class="lq-btn lq-btn-sm" data-lq-qact="refresh">' + icon("refresh-ccw", 13) + ' Retry</button></div>';
    }
    if (!items.length) {
      html +=
        '<div class="lq-empty lq-queue-empty"><div class="lq-queue-empty-icon" aria-hidden="true">' + illustration("empty-queue", "lq-illustration-queue") + '</div><strong>Your Bluesky Queue is empty</strong>' +
        "<div>Select quotes in Create or AI Studio, or finish a design in Designer Studio and choose “Add to Bluesky Queue”." +
        '</div><div class="lq-actions" style="justify-content:center;margin-top:12px;"><button type="button" class="lq-btn lq-btn-primary lq-btn-sm" data-lq-nav="create">Open Create</button><button type="button" class="lq-btn lq-btn-sm" data-lq-nav="designer">Open Designer</button></div></div>';
    } else if (!filtered.length) {
      html +=
        '<div class="lq-empty">No ' +
        esc(q.filter === "active" ? "active" : q.filter) +
        ' posts in the queue. <button type="button" class="lq-btn lq-btn-sm" data-lq-qact="filter" data-lq-qfilter="all" style="margin-left:8px;">Show all</button></div>';
    } else {
      html += filtered.map(queueItemHtml).join("");
    }
    list.innerHTML = html;
    bindQueueImageFallbacks(list);
  }

  /* ------------------------------ Bluesky Queue: item actions ------------------------------ */
  async function queueRemoveItem(id) {
    const it = state.queue.items.find((x) => x.id === id);
    if (!it || state.queue.busy[id]) return;
    const ok = await queueConfirm({
      title: it.status === "published" ? "Remove from queue history?" : "Remove from Bluesky Queue?",
      message:
        it.status === "published"
          ? "This removes the published record from the queue list and its stored file. The Bluesky post itself stays live."
          : "This deletes the queued post from the repository so the bot will not publish it.",
      confirmLabel: "Remove",
    });
    if (!ok) return;
    state.queue.busy[id] = "Removing";
    renderQueue();
    try {
      await queueApi({ action: "remove", id });
      state.queue.items = state.queue.items.filter((x) => x.id !== id);
      delete state.queue.busy[id];
      toast("Removed from the Bluesky Queue");
      syncQueueSelectionUi();
      renderQueue();
    } catch (err) {
      delete state.queue.busy[id];
      toast(err && err.message ? err.message : "Could not remove this item");
      renderQueue();
    }
  }

  async function queueRetryItem(id) {
    const it = state.queue.items.find((x) => x.id === id);
    if (!it || state.queue.busy[id]) return;
    state.queue.busy[id] = "Retrying";
    renderQueue();
    try {
      const data = await queueApi({ action: "retry", id });
      if (data.item) upsertQueueItem(data.item);
      delete state.queue.busy[id];
      toast("Moved back to the queue — it will publish on the next slot");
      syncQueueSelectionUi();
      renderQueue();
    } catch (err) {
      delete state.queue.busy[id];
      toast(err && err.message ? err.message : "Could not retry this item");
      renderQueue();
    }
  }

  function openQueueLightbox(id) {
    const it = state.queue.items.find((x) => x.id === id);
    if (!it || it.kind !== "image") return;
    const imgBox = $("lqQueueLightboxImg");
    const meta = $("lqQueueLightboxMeta");
    const url = queueMediaUrl(it);
    if (imgBox) {
      imgBox.innerHTML = url
        ? '<img class="lq-q-img" src="' + esc(url) + '" alt="' + esc(it.alt || "Queued visual") + '" />'
        : '<div class="lq-q-thumb-missing">Image unavailable</div>';
    }
    if (meta) {
      meta.innerHTML =
        '<div class="lq-queue-meta"><span class="lq-q-pill status ' +
        esc(it.status) +
        '">' +
        esc(QUEUE_STATUS_LABELS[it.status] || it.status) +
        '</span><span class="lq-q-pill source">' +
        esc(it.sourceLabel || queueSourceLabel(it.source)) +
        "</span>" +
        (it.scheduledAt ? '<span class="lq-q-pill type">' + esc(formatQueueTime(it.scheduledAt)) + "</span>" : "") +
        "</div>" +
        (String(it.text || "").trim() ? '<div class="lq-lightbox-caption">' + esc(it.text) + "</div>" : "") +
        (String(it.alt || "").trim() ? '<div class="lq-queue-alt"><span class="lq-q-mini">Alt</span> ' + esc(it.alt) + "</div>" : "");
    }
    bindQueueImageFallbacks(imgBox);
    openQueueOverlay($("lqQueueLightbox"));
  }

  /* ------------------------------ Bluesky Queue: overlays + add/edit modals ------------------------------ */
  const queueOverlayStack = [];
  let queueConfirmResolver = null;

  function ensureQueueDom() {
    if ($("lqQueueAddModal")) return;
    const wrap = document.createElement("div");
    wrap.id = "lqQueueDom";
    wrap.innerHTML =
      '<div class="lq-queue-bar" id="lqQueueBar" hidden role="region" aria-label="Bluesky Queue selection">' +
      '  <div class="lq-queue-bar-info"><span class="lq-queue-bar-icon" aria-hidden="true">' + icon("bluesky-queue", 18) + '</span><div><strong id="lqQueueBarCount">0 items selected</strong><span id="lqQueueBarSub">Review, edit, then add to the Bluesky Queue</span></div></div>' +
      '  <div class="lq-queue-bar-actions"><button type="button" class="lq-btn lq-btn-sm lq-btn-queue" id="lqQueueBarAdd">Add selected to queue</button><button type="button" class="lq-btn lq-btn-sm" id="lqQueueBarClear">Clear selection</button></div>' +
      "</div>" +
      '<div class="lq-overlay" id="lqQueueAddModal" hidden>' +
      '  <div class="lq-modal-backdrop" data-lq-qclose="1"></div>' +
      '  <div class="lq-modal-card lq-q-modal" role="dialog" aria-modal="true" aria-labelledby="lqQueueAddTitle" tabindex="-1">' +
      '    <div class="lq-modal-head"><div><h2 id="lqQueueAddTitle">Add to Bluesky Queue</h2><p class="lq-modal-sub" id="lqQueueAddSub">Preview and edit before adding. Nothing publishes until you confirm.</p></div><button type="button" class="lq-q-icon-btn" data-lq-qclose="1" aria-label="Close" title="Close">' + icon("x", 16) + '</button></div>' +
      '    <div class="lq-modal-body" id="lqQueueAddBody"></div>' +
      '    <div class="lq-modal-foot"><div class="lq-q-modal-error" id="lqQueueAddError" hidden></div><div class="lq-modal-foot-actions"><button type="button" class="lq-btn" data-lq-qclose="1">Cancel</button><button type="button" class="lq-btn lq-btn-queue" id="lqQueueAddConfirm">Add to queue</button></div></div>' +
      "  </div>" +
      "</div>" +
      '<div class="lq-overlay" id="lqQueueEditModal" hidden>' +
      '  <div class="lq-modal-backdrop" data-lq-qclose="1"></div>' +
      '  <div class="lq-modal-card lq-q-modal" role="dialog" aria-modal="true" aria-labelledby="lqQueueEditTitle" tabindex="-1">' +
      '    <div class="lq-modal-head"><div><h2 id="lqQueueEditTitle">Edit queued post</h2><p class="lq-modal-sub">Changes are saved to the queue item before it publishes.</p></div><button type="button" class="lq-q-icon-btn" data-lq-qclose="1" aria-label="Close" title="Close">' + icon("x", 16) + '</button></div>' +
      '    <div class="lq-modal-body" id="lqQueueEditBody"></div>' +
      '    <div class="lq-modal-foot"><div class="lq-q-modal-error" id="lqQueueEditError" hidden></div><div class="lq-modal-foot-actions"><button type="button" class="lq-btn" data-lq-qclose="1">Cancel</button><button type="button" class="lq-btn lq-btn-queue" id="lqQueueEditSave">Save changes</button></div></div>' +
      "  </div>" +
      "</div>" +
      '<div class="lq-overlay" id="lqQueueLightbox" hidden>' +
      '  <div class="lq-modal-backdrop" data-lq-qclose="1"></div>' +
      '  <div class="lq-modal-card lq-q-lightbox-card" role="dialog" aria-modal="true" aria-label="Visual preview" tabindex="-1">' +
      '    <div class="lq-modal-head"><h2>Visual preview</h2><button type="button" class="lq-q-icon-btn" data-lq-qclose="1" aria-label="Close" title="Close">' + icon("x", 16) + '</button></div>' +
      '    <div class="lq-modal-body"><div class="lq-q-lightbox-img" id="lqQueueLightboxImg"></div><div class="lq-q-lightbox-meta" id="lqQueueLightboxMeta"></div></div>' +
      "  </div>" +
      "</div>" +
      '<div class="lq-overlay" id="lqQueueConfirmModal" hidden>' +
      '  <div class="lq-modal-backdrop" data-lq-qclose="1"></div>' +
      '  <div class="lq-modal-card lq-q-confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="lqQueueConfirmTitle" tabindex="-1">' +
      '    <div class="lq-modal-head"><h2 id="lqQueueConfirmTitle">Are you sure?</h2></div>' +
      '    <div class="lq-modal-body"><p class="lq-q-confirm-msg" id="lqQueueConfirmMsg"></p></div>' +
      '    <div class="lq-modal-foot"><div></div><div class="lq-modal-foot-actions"><button type="button" class="lq-btn" id="lqQueueConfirmCancel" data-lq-qclose="1">Cancel</button><button type="button" class="lq-btn lq-btn-danger" id="lqQueueConfirmOk">Confirm</button></div></div>' +
      "  </div>" +
      "</div>";
    document.body.appendChild(wrap);
  }

  function openQueueOverlay(el) {
    if (!el) return;
    ensureQueueDom();
    if (!el.hidden && el.classList.contains("is-open")) return;
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add("is-open");
    if (!queueOverlayStack.includes(el)) queueOverlayStack.push(el);
    document.body.classList.add("lq-overlay-open");
  }

  function closeQueueOverlay(el) {
    if (!el) return;
    el.classList.remove("is-open");
    const idx = queueOverlayStack.indexOf(el);
    if (idx >= 0) queueOverlayStack.splice(idx, 1);
    if (!queueOverlayStack.length) document.body.classList.remove("lq-overlay-open");
    setTimeout(() => {
      if (!el.classList.contains("is-open")) el.hidden = true;
    }, 190);
  }

  function queueConfirm(opts) {
    const o = opts || {};
    ensureQueueDom();
    return new Promise((resolve) => {
      queueConfirmResolver = resolve;
      const t = $("lqQueueConfirmTitle");
      if (t) t.textContent = o.title || "Are you sure?";
      const m = $("lqQueueConfirmMsg");
      if (m) m.textContent = o.message || "";
      const ok = $("lqQueueConfirmOk");
      if (ok) ok.textContent = o.confirmLabel || "Confirm";
      const cancel = $("lqQueueConfirmCancel");
      if (cancel) cancel.textContent = o.cancelLabel || "Cancel";
      openQueueOverlay($("lqQueueConfirmModal"));
      if (ok) {
        try {
          ok.focus();
        } catch (_) {}
      }
    });
  }

  function resolveQueueConfirm(value) {
    const modal = $("lqQueueConfirmModal");
    if (modal) closeQueueOverlay(modal);
    const resolver = queueConfirmResolver;
    queueConfirmResolver = null;
    if (resolver) resolver(Boolean(value));
  }

  function queueSelectedTiming(name) {
    const inputs = document.querySelectorAll('input[name="' + name + '"]');
    for (let i = 0; i < inputs.length; i++) {
      if (inputs[i].checked) return inputs[i].value;
    }
    return "auto";
  }

  function isQueueModalDup(it) {
    if (!it) return false;
    if (it.kind === "image") return queueActiveMediaExists(it.media && it.media.sha256);
    return queueActiveTextExists(it.text);
  }

  async function sha256DataUrl(dataUrl) {
    try {
      if (!(window.crypto && window.crypto.subtle && typeof atob === "function")) return "";
      const m = String(dataUrl || "").match(/^data:[^;]+;base64,(.+)$/);
      if (!m) return "";
      const bin = atob(m[1].replace(/\s+/g, ""));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const digest = await window.crypto.subtle.digest("SHA-256", bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch (_) {
      return "";
    }
  }

  function updateAddTimingUi() {
    const mode = queueSelectedTiming("lqQueueTiming");
    const row = $("lqQueueAddScheduleRow");
    if (row) row.hidden = mode !== "schedule";
    const note = $("lqQueueAddTimingNote");
    if (note) {
      note.textContent =
        mode === "now"
          ? "The existing bot is triggered immediately after adding. Queued posts publish before the next auto-generated quote — give it a few seconds, then refresh."
          : mode === "schedule"
          ? "The scheduler picks it up once the chosen time has passed, on the existing bot cadence."
          : "Queued posts use the same Bluesky bots, credentials and 10-minute scheduler as automatic posting. Identical active posts are skipped automatically.";
    }
    document.querySelectorAll("#lqQueueAddModal .lq-q-timing-opt").forEach((l) => {
      const r = l.querySelector("input");
      l.classList.toggle("active", Boolean(r && r.checked));
    });
  }

  function renderAddError() {
    const el = $("lqQueueAddError");
    if (!el) return;
    el.textContent = state.queue.modalError || "";
    el.hidden = !state.queue.modalError;
  }

  function updateAddConfirmButton() {
    const btn = $("lqQueueAddConfirm");
    if (!btn) return;
    const q = state.queue;
    const n = q.modalItems.length;
    if (q.addBusy) {
      btn.disabled = true;
      btn.innerHTML = '<span class="lq-spinner"></span> Adding…';
      return;
    }
    const mode = queueSelectedTiming("lqQueueTiming");
    btn.disabled = !n;
    btn.textContent =
      mode === "now"
        ? "Add & post now"
        : n === 1
        ? "Add 1 item to queue"
        : "Add " + n + " items to queue";
  }

  function renderQueueAddModal() {
    const q = state.queue;
    ensureQueueDom();
    const body = $("lqQueueAddBody");
    const title = $("lqQueueAddTitle");
    const sub = $("lqQueueAddSub");
    if (!body) return;
    const items = q.modalItems;
    const lim = queueLimits();
    const maxText = lim.maxTextLength || 300;
    const maxAlt = lim.maxAltLength || 1000;
    const imageOnly = items.length === 1 && items[0].kind === "image";
    if (title) title.textContent = imageOnly ? "Add visual to Bluesky Queue" : "Add to Bluesky Queue";
    if (sub) {
      sub.textContent = imageOnly
        ? "The generated canvas image is uploaded as-is (JPEG for Bluesky). Caption and alt text are optional."
        : items.length === 1
        ? "Review and edit the quote before adding it to the queue."
        : "Review and edit each quote. Uncheck or remove any you do not want to add.";
    }
    let html = '<div class="lq-q-modal-items">';
    items.forEach((it, i) => {
      const isImg = it.kind === "image";
      const srcLabel = it.sourceLabel || queueSourceLabel(it.source);
      html += '<div class="lq-q-modal-item' + (isImg ? " is-image" : "") + '" data-lq-qmodal-item="' + i + '">';
      html +=
        '<div class="lq-q-modal-item-head"><div class="lq-queue-meta"><span class="lq-q-pill source">' +
        esc(srcLabel) +
        '</span><span class="lq-q-pill type">' +
        (isImg ? "Visual" : "Text") +
        "</span></div>" +
        '<button type="button" class="lq-q-icon-btn" data-lq-qmodal-remove="' +
        i +
        '" title="Remove from this batch" aria-label="Remove from this batch">' + icon("x", 14) + '</button></div>';
      if (isImg) {
        const m = it.media || {};
        const metaBits = [];
        if (m.width && m.height) metaBits.push(m.width + " × " + m.height);
        if (m.bytes) metaBits.push(Math.max(1, Math.round(m.bytes / 1024)) + " KB");
        metaBits.push("JPEG");
        html +=
          '<div class="lq-q-modal-preview">' +
          (m.dataUrl
            ? '<img src="' + esc(m.dataUrl) + '" alt="' + esc(it.alt || "Visual preview") + '" />'
            : '<div class="lq-q-thumb-missing">Image missing</div>') +
          '<div class="lq-q-modal-filemeta">' + esc(metaBits.join(" · ")) + "</div></div>";
      }
      html +=
        '<label class="lq-label" for="lqQAddText' +
        i +
        '">' +
        (isImg ? "Caption (optional)" : "Quote text") +
        "</label>" +
        '<textarea id="lqQAddText' +
        i +
        '" class="lq-textarea lq-q-modal-text" data-lq-qfield="text" data-lq-qidx="' +
        i +
        '" maxlength="' +
        maxText +
        '"' +
        (isImg ? ' placeholder="Add a caption, or leave empty for an image-only post"' : "") +
        ">" +
        esc(it.text || "") +
        "</textarea>" +
        '<div class="lq-q-countrow"><span class="lq-q-dup-hint" data-lq-qduphint="' +
        i +
        '"' +
        (isQueueModalDup(it) ? "" : " hidden") +
        ">Already in queue — will be skipped</span>" +
        '<span class="lq-q-char" data-lq-qcount="' +
        i +
        '">' +
        String(it.text || "").length +
        "/" +
        maxText +
        "</span></div>";
      if (isImg) {
        html +=
          '<label class="lq-label" for="lqQAddAlt' +
          i +
          '">Alt text (optional, for accessibility)</label>' +
          '<textarea id="lqQAddAlt' +
          i +
          '" class="lq-textarea lq-q-modal-alt" data-lq-qfield="alt" data-lq-qidx="' +
          i +
          '" maxlength="' +
          maxAlt +
          '" placeholder="Describe the visual for people using screen readers">' +
          esc(it.alt || "") +
          "</textarea>" +
          '<div class="lq-q-countrow"><span></span><span class="lq-q-char" data-lq-qcount-alt="' +
          i +
          '">' +
          String(it.alt || "").length +
          "/" +
          maxAlt +
          "</span></div>";
      }
      html += "</div>";
    });
    html += "</div>";
    html +=
      '<div class="lq-q-timing"><span class="lq-label">Publishing</span>' +
      '<div class="lq-q-timing-grid">' +
      '<label class="lq-q-timing-opt active"><input type="radio" name="lqQueueTiming" value="auto" checked /><span><strong>Automatic</strong><small>Next available slot in the existing schedule</small></span></label>' +
      '<label class="lq-q-timing-opt"><input type="radio" name="lqQueueTiming" value="now" /><span><strong>Post now</strong><small>Trigger the existing bot right after adding</small></span></label>' +
      '<label class="lq-q-timing-opt"><input type="radio" name="lqQueueTiming" value="schedule" /><span><strong>Schedule</strong><small>Pick a date and time</small></span></label>' +
      "</div>" +
      '<div class="lq-q-schedule-row" id="lqQueueAddScheduleRow" hidden><label class="lq-label" for="lqQueueAddWhen">Publish at (your local time)</label><input type="datetime-local" id="lqQueueAddWhen" class="lq-input" value="' +
      esc(defaultScheduleValue()) +
      '" /></div>' +
      '<div class="lq-note" id="lqQueueAddTimingNote"></div></div>';
    body.innerHTML = html;
    updateAddTimingUi();
    renderAddError();
  }

  function openQueueAddModal(items, mode) {
    ensureQueueDom();
    const q = state.queue;
    q.modalItems = (items || [])
      .filter((it) => it && typeof it === "object")
      .map((it) => Object.assign({}, it, { media: it.media ? Object.assign({}, it.media) : null }));
    if (!q.modalItems.length) {
      toast("Select at least one quote first");
      return;
    }
    q.modalMode = mode || "selection";
    q.modalError = "";
    q.addBusy = false;
    renderQueueAddModal();
    updateAddConfirmButton();
    openQueueOverlay($("lqQueueAddModal"));
    const body = $("lqQueueAddBody");
    if (body) {
      const first = body.querySelector("[data-lq-qfield='text']");
      if (first) {
        try {
          first.focus();
          first.setSelectionRange(first.value.length, first.value.length);
        } catch (_) {}
      }
    }
    q.modalItems.forEach((it) => {
      if (it.kind === "image" && it.media && it.media.dataUrl && !it.media.sha256) {
        sha256DataUrl(it.media.dataUrl)
          .then((sha) => {
            if (!sha || !it.media) return;
            it.media.sha256 = sha;
            const modal = $("lqQueueAddModal");
            if (!modal || modal.hidden) return;
            const idx = q.modalItems.indexOf(it);
            if (idx < 0) return;
            const hint = modal.querySelector('[data-lq-qduphint="' + idx + '"]');
            if (hint) hint.hidden = !isQueueModalDup(it);
          })
          .catch(() => {});
      }
    });
  }

  function openQueueAddFromSelection() {
    const items = Array.from(state.queue.selection.values());
    if (!items.length) {
      toast("Select at least one quote first");
      return;
    }
    openQueueAddModal(
      items.map((it) => Object.assign({}, it, { media: null })),
      "selection"
    );
  }

  async function submitQueueAdd() {
    const q = state.queue;
    if (q.addBusy) return;
    ensureQueueDom();
    if (!q.modalItems.length) return;
    const modal = $("lqQueueAddModal");
    if (modal) {
      modal.querySelectorAll("[data-lq-qfield]").forEach((f) => {
        const idx = Number(f.dataset.lqQidx);
        const it = q.modalItems[idx];
        if (!it) return;
        if (f.dataset.lqQfield === "text") it.text = f.value;
        else if (f.dataset.lqQfield === "alt") it.alt = f.value;
      });
    }
    const lim = queueLimits();
    const maxText = lim.maxTextLength || 300;
    const maxAlt = lim.maxAltLength || 1000;
    const maxBytes = lim.maxImageBytes || 950000;
    const items = q.modalItems;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const isImg = it.kind === "image";
      const text = String(it.text == null ? "" : it.text)
        .replace(/\r\n/g, "\n")
        .trim();
      if (!isImg && !text) {
        q.modalError = "Quote " + (i + 1) + " is empty. Add text or remove it from this batch.";
        renderAddError();
        return;
      }
      if (text.length > maxText) {
        q.modalError = "Quote " + (i + 1) + " is " + text.length + " characters — the Bluesky limit is " + maxText + ".";
        renderAddError();
        return;
      }
      if (isImg) {
        if (!it.media || !it.media.dataUrl) {
          q.modalError = "The visual image is missing. Re-export the design and try again.";
          renderAddError();
          return;
        }
        if (it.media.bytes && it.media.bytes > maxBytes) {
          q.modalError = "The image is too large for Bluesky (max " + Math.round(maxBytes / 1000) + " KB).";
          renderAddError();
          return;
        }
        const alt = String(it.alt == null ? "" : it.alt)
          .replace(/\s+/g, " ")
          .trim();
        if (alt.length > maxAlt) {
          q.modalError = "Alt text is too long (max " + maxAlt + " characters).";
          renderAddError();
          return;
        }
        it.alt = alt;
      } else {
        it.alt = "";
      }
      it.text = text;
    }
    const timing = queueSelectedTiming("lqQueueTiming");
    let scheduledAt = null;
    if (timing === "schedule") {
      const whenEl = $("lqQueueAddWhen");
      const parsed = parseScheduleInput(whenEl ? whenEl.value : "");
      if (parsed.error) {
        q.modalError = parsed.error;
        renderAddError();
        return;
      }
      scheduledAt = parsed.iso;
    }
    q.modalError = "";
    renderAddError();
    q.addBusy = true;
    updateAddConfirmButton();
    const results = [];
    const failed = [];
    let added = 0;
    let duplicates = 0;
    for (const it of items) {
      const isImg = it.kind === "image";
      const alreadyQueued = isQueueModalDup(it) || (!isImg && queueActiveTextExists(it.text));
      if (alreadyQueued) {
        duplicates++;
        results.push({ item: it, duplicate: true });
        continue;
      }
      const payload = {
        action: "add",
        item: {
          kind: isImg ? "image" : "text",
          text: it.text,
          alt: isImg ? it.alt || "" : "",
          source: it.source || "create",
          sourceLabel: it.sourceLabel || queueSourceLabel(it.source),
          scheduledAt: scheduledAt || null,
        },
      };
      if (isImg) {
        payload.item.media = {
          dataUrl: it.media.dataUrl,
          mime: it.media.mime || "image/jpeg",
          width: it.media.width || 0,
          height: it.media.height || 0,
        };
      }
      try {
        const data = await queueApi(payload);
        if (data.item) upsertQueueItem(data.item);
        if (data.duplicate) {
          duplicates++;
          results.push({ item: it, duplicate: true, saved: data.item || null });
        } else {
          added++;
          results.push({ item: it, duplicate: false, saved: data.item || null });
        }
      } catch (err) {
        failed.push({ item: it, error: (err && err.message) || "Failed to add this item." });
      }
    }
    q.addBusy = false;
    if (q.modalMode === "selection") {
      results.forEach((r) => {
        if (r.item && r.item.key) q.selection.delete(r.item.key);
      });
    }
    q.modalItems = failed.map((f) => f.item);
    renderQueue();
    syncQueueSelectionUi();
    if (failed.length) {
      const prefix = added || duplicates ? added + " added, " + duplicates + " skipped. " : "";
      q.modalError = prefix + failed.length + " could not be added: " + failed[0].error;
      if (q.modalItems.length) {
        renderQueueAddModal();
        updateAddConfirmButton();
      } else {
        closeQueueOverlay($("lqQueueAddModal"));
      }
    } else {
      closeQueueOverlay($("lqQueueAddModal"));
      updateAddConfirmButton();
    }
    if (added > 0 || duplicates > 0 || failed.length) {
      let msg = added > 0 ? added + (added === 1 ? " item added to the Bluesky Queue" : " items added to the Bluesky Queue") : "";
      if (duplicates > 0) msg += (msg ? " · " : "") + duplicates + " already queued";
      if (failed.length) msg += (msg ? " · " : "") + failed.length + " failed";
      toast(msg);
    }
    if (timing === "now" && added > 0) {
      try {
        const trig = await triggerQueuePublish();
        toast(
          trig && trig.message
            ? "Posting triggered: " + trig.message
            : "Posting triggered — your post will publish in the next run"
        );
        setTimeout(() => {
          if (state.view === "queue") refreshQueue({ silent: true });
        }, 5000);
      } catch (err) {
        toast("Added to queue, but the immediate trigger failed: " + ((err && err.message) || "the scheduler will still publish it."));
      }
    } else if (timing === "schedule" && added > 0) {
      toast("Scheduled for " + formatQueueTime(scheduledAt));
    }
  }

  function updateEditTimingUi() {
    const mode = queueSelectedTiming("lqQueueEditTiming");
    const row = $("lqQueueEditScheduleRow");
    if (row) row.hidden = mode !== "schedule";
    document.querySelectorAll("#lqQueueEditModal .lq-q-timing-opt").forEach((l) => {
      const r = l.querySelector("input");
      l.classList.toggle("active", Boolean(r && r.checked));
    });
  }

  function renderEditError() {
    const el = $("lqQueueEditError");
    if (!el) return;
    el.textContent = state.queue.editError || "";
    el.hidden = !state.queue.editError;
  }

  function renderQueueEditModal() {
    const q = state.queue;
    ensureQueueDom();
    const it = q.items.find((x) => x.id === q.editId);
    const body = $("lqQueueEditBody");
    if (!it || !body) return;
    const lim = queueLimits();
    const maxText = lim.maxTextLength || 300;
    const maxAlt = lim.maxAltLength || 1000;
    const isImg = it.kind === "image";
    const scheduled = Boolean(it.scheduledAt);
    const title = $("lqQueueEditTitle");
    if (title) title.textContent = isImg ? "Edit queued visual" : "Edit queued post";
    let html =
      '<div class="lq-queue-meta"><span class="lq-q-pill status ' +
      esc(it.status) +
      '">' +
      esc(QUEUE_STATUS_LABELS[it.status] || it.status) +
      '</span><span class="lq-q-pill source">' +
      esc(it.sourceLabel || queueSourceLabel(it.source)) +
      '</span><span class="lq-q-pill type">' +
      (isImg ? "Visual" : "Text") +
      "</span></div>";
    if (isImg) {
      const url = queueMediaUrl(it);
      html +=
        '<div class="lq-q-modal-preview small">' +
        (url
          ? '<img class="lq-q-img" src="' + esc(url) + '" alt="' + esc(it.alt || "Queued visual") + '" />'
          : '<div class="lq-q-thumb-missing">Image unavailable</div>') +
        "</div>";
    }
    html +=
      '<label class="lq-label" for="lqQEditText">' +
      (isImg ? "Caption (optional)" : "Quote text") +
      "</label>" +
      '<textarea id="lqQEditText" class="lq-textarea lq-q-modal-text" maxlength="' +
      maxText +
      '">' +
      esc(it.text || "") +
      '</textarea><div class="lq-q-countrow"><span></span><span class="lq-q-char" id="lqQEditTextCount">' +
      String(it.text || "").length +
      "/" +
      maxText +
      "</span></div>";
    if (isImg) {
      html +=
        '<label class="lq-label" for="lqQEditAlt">Alt text</label>' +
        '<textarea id="lqQEditAlt" class="lq-textarea lq-q-modal-alt" maxlength="' +
        maxAlt +
        '">' +
        esc(it.alt || "") +
        '</textarea><div class="lq-q-countrow"><span></span><span class="lq-q-char" id="lqQEditAltCount">' +
        String(it.alt || "").length +
        "/" +
        maxAlt +
        "</span></div>";
    }
    html +=
      '<div class="lq-q-timing"><span class="lq-label">Publishing</span>' +
      '<div class="lq-q-timing-grid two">' +
      '<label class="lq-q-timing-opt' +
      (!scheduled ? " active" : "") +
      '"><input type="radio" name="lqQueueEditTiming" value="auto"' +
      (!scheduled ? " checked" : "") +
      ' /><span><strong>Automatic</strong><small>Next available slot</small></span></label>' +
      '<label class="lq-q-timing-opt' +
      (scheduled ? " active" : "") +
      '"><input type="radio" name="lqQueueEditTiming" value="schedule"' +
      (scheduled ? " checked" : "") +
      ' /><span><strong>Schedule</strong><small>Pick a date and time</small></span></label>' +
      "</div>" +
      '<div class="lq-q-schedule-row" id="lqQueueEditScheduleRow"' +
      (scheduled ? "" : " hidden") +
      '><label class="lq-label" for="lqQueueEditWhen">Publish at (your local time)</label><input type="datetime-local" id="lqQueueEditWhen" class="lq-input" value="' +
      esc(scheduled ? toLocalDatetimeValue(it.scheduledAt) : defaultScheduleValue()) +
      '" /></div>';
    if (it.status === "failed") {
      html +=
        '<div class="lq-note">This post failed earlier. After saving your changes, press Retry on the queue card to put it back in line.</div>';
    }
    html += "</div>";
    body.innerHTML = html;
    bindQueueImageFallbacks(body);
    const ta = $("lqQEditText");
    if (ta) {
      ta.addEventListener("input", () => {
        const c = $("lqQEditTextCount");
        if (c) c.textContent = ta.value.length + "/" + maxText;
      });
    }
    const alt = $("lqQEditAlt");
    if (alt) {
      alt.addEventListener("input", () => {
        const c = $("lqQEditAltCount");
        if (c) c.textContent = alt.value.length + "/" + maxAlt;
      });
    }
    body.querySelectorAll('input[name="lqQueueEditTiming"]').forEach((r) => r.addEventListener("change", updateEditTimingUi));
    updateEditTimingUi();
    renderEditError();
  }

  function openQueueEditModal(id) {
    ensureQueueDom();
    const it = state.queue.items.find((x) => x.id === id);
    if (!it) return;
    if (!canEditQueueItem(it)) {
      toast(it.status === "posting" ? "This post is publishing right now." : "Published posts can no longer be edited.");
      return;
    }
    state.queue.editId = id;
    state.queue.editBusy = false;
    state.queue.editError = "";
    renderQueueEditModal();
    openQueueOverlay($("lqQueueEditModal"));
    const ta = $("lqQEditText");
    if (ta) {
      try {
        ta.focus();
      } catch (_) {}
    }
  }

  async function saveQueueEdit() {
    const q = state.queue;
    const id = q.editId;
    const it = q.items.find((x) => x.id === id);
    if (!it || q.editBusy) return;
    const lim = queueLimits();
    const maxText = lim.maxTextLength || 300;
    const maxAlt = lim.maxAltLength || 1000;
    const ta = $("lqQEditText");
    const altEl = $("lqQEditAlt");
    const rawText = ta ? ta.value : it.text;
    const text = String(rawText == null ? "" : rawText)
      .replace(/\r\n/g, "\n")
      .trim();
    if (it.kind === "text" && !text) {
      q.editError = "Post text cannot be empty.";
      renderEditError();
      return;
    }
    if (text.length > maxText) {
      q.editError = "Text is too long (" + text.length + "/" + maxText + " characters).";
      renderEditError();
      return;
    }
    const mode = queueSelectedTiming("lqQueueEditTiming");
    let scheduledAt = null;
    if (mode === "schedule") {
      const whenEl = $("lqQueueEditWhen");
      const parsed = parseScheduleInput(whenEl ? whenEl.value : "");
      if (parsed.error) {
        q.editError = parsed.error;
        renderEditError();
        return;
      }
      scheduledAt = parsed.iso;
    }
    const patch = { text, scheduledAt };
    if (it.kind === "image" && altEl) {
      const alt = String(altEl.value || "")
        .replace(/\s+/g, " ")
        .trim();
      if (alt.length > maxAlt) {
        q.editError = "Alt text is too long (max " + maxAlt + " characters).";
        renderEditError();
        return;
      }
      patch.alt = alt;
    }
    q.editError = "";
    renderEditError();
    q.editBusy = true;
    const btn = $("lqQueueEditSave");
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="lq-spinner"></span> Saving…';
    }
    try {
      const data = await queueApi({ action: "update", id, patch });
      if (data.item) upsertQueueItem(data.item);
      q.editBusy = false;
      q.editId = null;
      closeQueueOverlay($("lqQueueEditModal"));
      toast("Queued post updated");
      syncQueueSelectionUi();
      renderQueue();
    } catch (err) {
      q.editBusy = false;
      q.editError = (err && err.message) || "Could not update this post.";
      renderEditError();
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Save changes";
      }
    }
  }

  /* ------------------------------ Bluesky Queue: Designer export ------------------------------ */
  function loadImageEl(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load the background image for export."));
      img.src = dataUrl;
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => {
      if (canvas && canvas.toBlob) canvas.toBlob((b) => resolve(b || null), type, quality);
      else resolve(null);
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read the exported image."));
      reader.readAsDataURL(blob);
    });
  }

  async function encodeDesignForBluesky(st, imgEl) {
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready.catch(() => {});
    } catch (_) {}
    const limit = queueLimits().maxImageBytes || 950000;
    const maxBytes = Math.max(120000, limit - 15000);
    let canvas = document.createElement("canvas");
    paintDesignCanvas(canvas, st, imgEl);
    const qualities = [0.92, 0.86, 0.8, 0.72, 0.64, 0.56, 0.48, 0.4, 0.32];
    for (let round = 0; round < 5; round++) {
      for (const q of qualities) {
        const blob = await canvasToBlob(canvas, "image/jpeg", q);
        if (!blob) continue;
        if (blob.size <= maxBytes) {
          const dataUrl = await blobToDataUrl(blob);
          return {
            dataUrl,
            mime: "image/jpeg",
            width: canvas.width,
            height: canvas.height,
            bytes: blob.size,
          };
        }
      }
      if (Math.min(canvas.width, canvas.height) <= 480) break;
      const next = document.createElement("canvas");
      next.width = Math.max(1, Math.round(canvas.width * 0.82));
      next.height = Math.max(1, Math.round(canvas.height * 0.82));
      const ctx = next.getContext("2d");
      ctx.fillStyle = "#0b0d12";
      ctx.fillRect(0, 0, next.width, next.height);
      ctx.drawImage(canvas, 0, 0, next.width, next.height);
      canvas = next;
    }
    throw new Error("Could not compress the image below 950 KB for Bluesky. Simplify the design or use a smaller source image.");
  }

  async function queueCurrentDesign() {
    const q = state.queue;
    if (q.designBusy) return;
    const st = state.design.state;
    if (!st) return;
    const quote = String(st.quote || "").trim();
    if (!quote) {
      toast("Add a quote before adding this design to the queue");
      return;
    }
    const btn = $("lqDesignQueue");
    const orig = btn ? btn.innerHTML : "";
    q.designBusy = true;
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="lq-spinner"></span> Preparing…';
    }
    try {
      drawDesign();
      let imgEl = state.design.img;
      if (st.bgType === "image" && st.bgImage && !imgEl) imgEl = await loadImageEl(st.bgImage);
      const media = await encodeDesignForBluesky(st, imgEl);
      const lim = queueLimits();
      openQueueAddModal(
        [
          {
            key: "image:" + Date.now().toString(36),
            kind: "image",
            text: quote.slice(0, lim.maxTextLength || 300),
            alt: quote.replace(/\s+/g, " ").slice(0, lim.maxAltLength || 1000),
            source: "designer",
            sourceLabel: "Designer Studio",
            media,
          },
        ],
        "designer"
      );
    } catch (err) {
      toast((err && err.message) || "Could not prepare this design for Bluesky.");
    } finally {
      q.designBusy = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = orig || (icon("plus", 13) + " Add to Bluesky Queue");
      }
    }
  }

  async function queueSavedDesign(id, btn) {
    const q = state.queue;
    if (q.designBusy) return;
    const entry = readLS(LS.designs, []).find((d) => d.id === id);
    if (!entry || !entry.state) {
      toast("Saved design not found");
      return;
    }
    const st = Object.assign(defaultDesign(), entry.state);
    const quote = String(st.quote || "").trim();
    if (!quote) {
      toast("This saved design has no quote text");
      return;
    }
    const orig = btn ? btn.textContent : "Add to Queue";
    q.designBusy = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Preparing…";
    }
    try {
      let imgEl = null;
      if (st.bgType === "image" && st.bgImage) {
        try {
          imgEl = await loadImageEl(st.bgImage);
        } catch (_) {
          imgEl = null;
        }
      }
      const media = await encodeDesignForBluesky(st, imgEl);
      const lim = queueLimits();
      openQueueAddModal(
        [
          {
            key: "image:" + Date.now().toString(36),
            kind: "image",
            text: quote.slice(0, lim.maxTextLength || 300),
            alt: quote.replace(/\s+/g, " ").slice(0, lim.maxAltLength || 1000),
            source: "designer",
            sourceLabel: "Designer Studio",
            media,
          },
        ],
        "designer"
      );
    } catch (err) {
      toast((err && err.message) || "Could not prepare this design for Bluesky.");
    } finally {
      q.designBusy = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = orig || "Add to Queue";
      }
    }
  }

  function handleQueueViewClick(btn) {
    const act = btn.dataset.lqQact;
    if (act === "filter") {
      state.queue.filter = btn.dataset.lqQfilter || "all";
      renderQueue();
    } else if (act === "refresh") {
      refreshQueue();
    } else if (act === "preview") {
      openQueueLightbox(btn.dataset.lqQid);
    } else if (act === "edit") {
      openQueueEditModal(btn.dataset.lqQid);
    } else if (act === "retry") {
      queueRetryItem(btn.dataset.lqQid);
    } else if (act === "remove") {
      queueRemoveItem(btn.dataset.lqQid);
    }
  }

  function setupQueue() {
    ensureQueueDom();
    const barAdd = $("lqQueueBarAdd");
    if (barAdd) barAdd.addEventListener("click", openQueueAddFromSelection);
    const barClear = $("lqQueueBarClear");
    if (barClear) {
      barClear.addEventListener("click", () => {
        state.queue.selection.clear();
        syncQueueSelectionUi();
        toast("Selection cleared");
      });
    }
    const addConfirm = $("lqQueueAddConfirm");
    if (addConfirm) addConfirm.addEventListener("click", submitQueueAdd);
    const addBody = $("lqQueueAddBody");
    if (addBody) {
      addBody.addEventListener("input", (e) => {
        const f = e.target.closest("[data-lq-qfield]");
        if (!f) return;
        const idx = Number(f.dataset.lqQidx);
        const it = state.queue.modalItems[idx];
        if (!it) return;
        if (f.dataset.lqQfield === "text") {
          it.text = f.value;
          const c = addBody.querySelector('[data-lq-qcount="' + idx + '"]');
          if (c) c.textContent = f.value.length + "/" + (queueLimits().maxTextLength || 300);
          const hint = addBody.querySelector('[data-lq-qduphint="' + idx + '"]');
          if (hint) hint.hidden = !isQueueModalDup(it);
        } else if (f.dataset.lqQfield === "alt") {
          it.alt = f.value;
          const c = addBody.querySelector('[data-lq-qcount-alt="' + idx + '"]');
          if (c) c.textContent = f.value.length + "/" + (queueLimits().maxAltLength || 1000);
        }
      });
      addBody.addEventListener("change", (e) => {
        if (e.target && e.target.name === "lqQueueTiming") {
          updateAddTimingUi();
          updateAddConfirmButton();
        }
      });
      addBody.addEventListener("click", (e) => {
        const rm = e.target.closest("[data-lq-qmodal-remove]");
        if (!rm || state.queue.addBusy) return;
        const idx = Number(rm.dataset.lqQmodalRemove);
        const removed = state.queue.modalItems.splice(idx, 1)[0];
        if (removed && removed.key && state.queue.modalMode === "selection") state.queue.selection.delete(removed.key);
        if (!state.queue.modalItems.length) {
          state.queue.modalError = "";
          closeQueueOverlay($("lqQueueAddModal"));
          syncQueueSelectionUi();
          renderQueue();
          return;
        }
        state.queue.modalError = "";
        renderQueueAddModal();
        updateAddConfirmButton();
        syncQueueSelectionUi();
      });
    }
    const editSave = $("lqQueueEditSave");
    if (editSave) editSave.addEventListener("click", saveQueueEdit);
    const editBody = $("lqQueueEditBody");
    if (editBody) {
      editBody.addEventListener("change", (e) => {
        if (e.target && e.target.name === "lqQueueEditTiming") updateEditTimingUi();
      });
      editBody.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          saveQueueEdit();
        }
      });
    }
    const confirmOk = $("lqQueueConfirmOk");
    if (confirmOk) confirmOk.addEventListener("click", () => resolveQueueConfirm(true));
    const refreshBtn = $("lqQueueRefresh");
    if (refreshBtn) refreshBtn.addEventListener("click", () => refreshQueue());
    if (els.viewRoot) {
      els.viewRoot.addEventListener("click", (e) => {
        const b = e.target.closest("[data-lq-qact]");
        if (b) handleQueueViewClick(b);
      });
    }
    document.addEventListener("click", (e) => {
      const closer = e.target.closest("[data-lq-qclose]");
      if (!closer) return;
      const overlay = closer.closest(".lq-overlay");
      if (!overlay) return;
      if (overlay.id === "lqQueueConfirmModal") {
        resolveQueueConfirm(false);
        return;
      }
      if (overlay.id === "lqQueueAddModal" && state.queue.addBusy) return;
      closeQueueOverlay(overlay);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !queueOverlayStack.length) return;
      const top = queueOverlayStack[queueOverlayStack.length - 1];
      if (top.id === "lqQueueConfirmModal") {
        e.preventDefault();
        resolveQueueConfirm(false);
        return;
      }
      if (top.id === "lqQueueAddModal" && state.queue.addBusy) return;
      e.preventDefault();
      closeQueueOverlay(top);
    });
    onViewHooks.queue = () => {
      renderQueue();
      refreshQueue({ silent: state.queue.loaded });
    };
    refreshQueue({ silent: true });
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
      if (act === "queue-toggle") {
        const qel = btn.closest("[data-lq-qkey]");
        if (qel) queueToggleFromEl(qel);
      } else if (act === "queue-add") {
        const qel = btn.closest("[data-lq-qkey]");
        if (qel) {
          queueSelectFromEl(qel);
          openQueueAddFromSelection();
        }
      } else if (act === "copy") {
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
        const srcEl = btn.closest("[data-lq-source]");
        const src = srcEl && srcEl.dataset.lqSource === "ai-studio" ? "ai-studio" : "create";
        transformInto(btn, btn.dataset.lqOp || "refine", text, slot, state.chat.personality || "", state.chat.moods, src);
      } else if (act === "regen-variation") {
        transformInto(btn, "remix", text, findSlot(btn), state.chat.personality || "", state.chat.moods, "ai-studio");
      } else if (act === "draft-delete") {
        DRAFTS.remove(btn.dataset.lqId);
        renderHome();
        toast("Draft removed");
      } else if (act === "draft-edit") {
        openDraftEditor(btn.dataset.lqId);
      } else if (act === "fav") {
        if (typeof toggleFavorite === "function") {
          toggleFavorite(text, btn.dataset.lqTheme || "quote");
          favCacheAt = 0;
          let nowFav = false;
          try {
            nowFav = typeof isFavorited === "function" ? isFavorited(text) : false;
          } catch (_) {}
          toast(nowFav ? "Saved to favourites" : "Removed from favourites");
          btn.innerHTML = icon("star", 13, { className: nowFav ? "lq-icon-filled" : "" }) + " " + (nowFav ? "Favourited" : "Favourite");
          btn.classList.toggle("is-fav", nowFav);
          if (state.view === "universe" || state.view === "explore") {
            renderUniverseDetail();
            if (state.explore.tab === "hall") renderHall();
            drawUniverse(0);
          }
          if (state.view === "archive" && state.arch.favOnly) renderArchive();
        }
      } else if (act === "share") {
        shareQuote(text, btn);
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
      if (textEl) transformInto(null, "tone", textEl.textContent, slot, persona, state.chat.moods, "ai-studio");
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

  function paintDesignCanvas(canvas, st, imgEl) {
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
    if (st.bgType === "image" && imgEl) {
      const img = imgEl;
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

  function drawDesign() {
    const canvas = $("lqDesignCanvas");
    const st = state.design.state;
    if (!canvas || !st) return;
    paintDesignCanvas(canvas, st, state.design.img);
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
      box.innerHTML = '<div class="lq-empty lq-empty-illustrated lq-empty-compact"><div class="lq-empty-art">' + illustration("empty-designs") + '</div>No saved designs yet. Style a card and tap “Save design”.</div>';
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
          '">Load</button><button type="button" class="lq-btn lq-btn-sm lq-btn-queue" data-lq-design-queue="' +
          d.id +
          '" title="Add this saved design to the Bluesky Queue">Add to Queue</button><button type="button" class="lq-btn lq-btn-sm lq-btn-danger" data-lq-design-delete="' +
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
    const queueBtn = $("lqDesignQueue");
    if (queueBtn) queueBtn.addEventListener("click", queueCurrentDesign);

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
        const queueBtn = e.target.closest("[data-lq-design-queue]");
        const loadBtn = e.target.closest("[data-lq-design-load]");
        const delBtn = e.target.closest("[data-lq-design-delete]");
        if (queueBtn) {
          queueSavedDesign(queueBtn.dataset.lqDesignQueue, queueBtn);
        } else if (loadBtn) {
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

  const CLUSTER_BY_ID = {};
  CLUSTERS.forEach((c) => {
    CLUSTER_BY_ID[c.id] = c;
  });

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

  let favCacheAt = 0;
  let favCacheSet = new Set();
  function localFavSet(force) {
    // The universe canvas calls this on every frame; avoid re-parsing
    // localStorage 30-60 times a second.
    const now = Date.now();
    if (!force && now - favCacheAt < 1000) return favCacheSet;
    favCacheAt = now;
    let favs = [];
    try {
      if (typeof loadSavedFavorites === "function") favs = loadSavedFavorites() || [];
    } catch (_) {}
    const set = new Set();
    favs.forEach((f) => {
      if (f && f.quote) set.add(String(f.quote).toLowerCase());
    });
    favCacheSet = set;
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
    // Precompute halo centres once per build instead of filtering the whole
    // layout for every cluster on every animation frame.
    const grouped = {};
    nodes.forEach((n) => {
      (grouped[n.cluster] = grouped[n.cluster] || []).push(n);
    });
    const halos = [];
    CLUSTERS.forEach((c) => {
      const list = grouped[c.id];
      const count = (u.clusterCounts || {})[c.id];
      if (!list || !list.length || !count) return;
      let mx = 0;
      let my = 0;
      list.forEach((n) => {
        mx += n.x;
        my += n.y;
      });
      halos.push({ id: c.id, color: c.color, name: c.name, count, mx: mx / list.length, my: my / list.length });
    });
    u.halos = halos;
    u.lastDraw = 0;
    state.universeSig = mergedArchive().length + "|" + ((state.latest && state.latest.quote) || "");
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
      box.innerHTML = state.archiveLoading
      ? '<div class="lq-empty">Loading quote universe…</div>'
      : '<div class="lq-empty lq-empty-illustrated lq-empty-compact"><div class="lq-empty-art">' + illustration("empty-archive") + '</div>No archived quotes yet. Publish or load posts to populate the universe.</div>';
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
    const compact = window.innerWidth <= 900;
    const dpr = Math.min(window.devicePixelRatio || 1, compact ? 1.5 : 2);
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
    const cx = t.cx;
    const cy = t.cy;
    const scale = t.scale;
    const time = ts || 0;
    const favs = localFavSet();
    const votes = localVoteCounts();
    const filter = u.clusterFilter;

    // Soft cluster halos (precomputed in buildUniverse)
    (u.halos || []).forEach((h) => {
      const px = cx + h.mx * scale;
      const py = cy + h.my * scale;
      const rad = scale * (0.1 + 0.022 * Math.sqrt(h.count));
      const active = !filter || filter === h.id;
      const grad = ctx.createRadialGradient(px, py, 0, px, py, Math.max(12, rad));
      grad.addColorStop(0, h.color + (active ? "22" : "0a"));
      grad.addColorStop(1, h.color + "00");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(12, rad), 0, Math.PI * 2);
      ctx.fill();
      if (active && u.zoom > 0.85) {
        ctx.fillStyle = h.color + "cc";
        ctx.font = "500 10px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(h.name.toUpperCase(), px, py - rad - 14);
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
      const ax = cx + a.x * scale;
      const ay = cy + a.y * scale;
      const bx = cx + b.x * scale;
      const by = cy + b.y * scale;
      const selectedLink = u.selected != null && (u.selected === e.a || u.selected === e.b);
      const hoverLink = u.hover != null && (u.hover === e.a || u.hover === e.b);
      const ca = (CLUSTER_BY_ID[a.cluster] || CLUSTERS[CLUSTERS.length - 1]).color;
      ctx.strokeStyle = selectedLink || hoverLink ? ca + "88" : ca + "26";
      ctx.lineWidth = selectedLink ? 1.6 : hoverLink ? 1.2 : 0.8;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    });

    // Nodes
    const zoomScale = Math.min(1.35, Math.max(0.8, 0.8 + u.zoom * 0.2));
    const showHalo = u.zoom > 0.9;
    u.layout.forEach((n) => {
      const px = cx + n.x * scale;
      const py = cy + n.y * scale;
      n.sx = px;
      n.sy = py;
      if (px < -30 || py < -30 || px > w + 30 || py > h + 30) return;
      const c = CLUSTER_BY_ID[n.cluster] || CLUSTERS[CLUSTERS.length - 1];
      const active = !filter || n.cluster === filter;
      const isSel = u.selected === n.i;
      const isHover = u.hover === n.i;
      const isFav = favs.has(n.quote.toLowerCase());
      const boost = (votes[n.quote] || 0) + (isFav ? 1 : 0);
      const baseR = 3.6 + Math.min(4.5, boost * 1.4) + (n.quote.length > 120 ? 1.2 : 0);
      const r = (isSel || isHover ? baseR + 2.5 : baseR) * zoomScale;
      ctx.globalAlpha = active ? 1 : 0.12;
      if (isSel || isHover) {
        ctx.beginPath();
        ctx.fillStyle = c.color + "30";
        ctx.arc(px, py, r * 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (showHalo && active && !REDUCED_MOTION) {
        const pulse = 0.5 + 0.5 * Math.sin(time / 900 + n.i * 0.7);
        ctx.beginPath();
        ctx.fillStyle = c.color + "12";
        ctx.arc(px, py, r * (1.8 + pulse * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.fillStyle = c.color;
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      if (isSel || isHover) {
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
      }
      if (isFav) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(px + r * 0.8, py - r * 0.8, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  }

  function universeLoop(ts) {
    const u = state.universe;
    if (state.view !== "universe" || !state.initialized || document.hidden) {
      u.raf = 0;
      return;
    }
    if (!u.t0) u.t0 = ts;
    // The pulse is decorative: cap it to ~30fps on phones / reduced motion.
    const compact = window.innerWidth <= 900 || REDUCED_MOTION;
    const minGap = compact ? 31 : 14;
    if (!u.lastDraw || ts - u.lastDraw >= minGap) {
      u.lastDraw = ts;
      drawUniverse(REDUCED_MOTION ? 0 : ts - u.t0);
    }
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
    // Pause the animation loop while the tab is hidden, and resume on return.
    document.addEventListener("visibilitychange", () => {
      if (state.view !== "universe") return;
      const u = state.universe;
      if (document.hidden) {
        if (u.raf) {
          window.cancelAnimationFrame(u.raf);
          u.raf = 0;
        }
      } else {
        resizeUniverseCanvas();
        drawUniverse(REDUCED_MOTION ? 0 : performance.now() - (u.t0 || 0));
        startUniverseLoop();
      }
    });
    onViewHooks.universe = () => {
      resizeUniverseCanvas();
      drawUniverse(0);
      startUniverseLoop();
      if (!state.universe.layout.length) {
        if (state.archiveLoaded) buildUniverse();
        else {
          ensureArchive().then(() => {
            if (state.view === "universe" && !state.universe.layout.length) buildUniverse();
          });
        }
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
        '<div class="lq-empty lq-empty-illustrated"><div class="lq-empty-art">' + illustration("empty-hall") + '</div>The Hall of Fame is empty because there is no engagement data yet. Save quotes as favourites or vote in Quote vs Quote, and your highest-rated lines will appear here.</div>' +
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
          (e.fav ? '<span class="lq-tag live lq-tag-ico">' + icon("star", 11, { className: "lq-icon-filled" }) + ' favourite</span>' : "") +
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
        '<div class="lq-verdict err" style="margin-top:4px;">' + icon("circle-x", 14) + ' Exact duplicate found in your existing archive</div>' +
        '<div class="lq-orig-list" style="margin-top:10px;"><div class="lq-orig-match hot"><div class="lq-quote-text">' +
        esc(exact.text) +
        '</div><div class="lq-quote-tags"><span class="lq-tag live">100% match</span><span class="lq-tag">' +
        esc(exact.meta.source || "archive") +
        "</span></div></div></div>";
      return;
    }
    const best = top.length ? top[0].score : 0;
    let verdict;
    if (best >= 0.6) verdict = '<div class="lq-verdict err" style="margin-top:4px;">' + icon("triangle-alert", 14) + " Near-duplicate — over " + Math.round(best * 100) + "% word overlap</div>";
    else if (best >= 0.4) verdict = '<div class="lq-verdict warn" style="margin-top:4px;">' + icon("circle-dot", 14) + " Similar wording found (" + Math.round(best * 100) + "% overlap) — consider a fresh angle</div>";
    else verdict = '<div class="lq-verdict ok" style="margin-top:4px;">' + icon("circle-check", 14) + " Looks original against your archive (" + pool.length + " quotes checked)</div>";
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
          idleLabel: "Record",
          idleIcon: "mic",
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
                (e.fav ? '<span class="lq-tag live lq-tag-ico">' + icon("star", 11, { className: "lq-icon-filled" }) + ' favourite</span>' : "") +
                (e.votes ? '<span class="lq-tag live">' + e.votes + " battle win" + (e.votes === 1 ? "" : "s") + "</span>" : "") +
                '<span class="lq-tag">score ' +
                e.score +
                "</span></div></div></div>"
            )
            .join("") +
          "</div>";
      }
    }
    renderDigest();
  }

  function weeklyDigestData() {
    const now = Date.now();
    const weekMs = 7 * 86400000;
    const start = now - weekMs;
    const prevStart = start - weekMs;
    const arch = mergedArchive().filter((p) => p && p.ts > 0);
    const current = arch.filter((p) => p.ts >= start && p.ts <= now);
    const prev = arch.filter((p) => p.ts >= prevStart && p.ts < start);
    const days = {};
    const themes = {};
    current.forEach((p) => {
      const k = todayKey(new Date(p.ts));
      days[k] = (days[k] || 0) + 1;
      const th = String(p.theme || "quote").split("(")[0].trim() || "quote";
      themes[th] = (themes[th] || 0) + 1;
    });
    let busiestKey = "";
    let busiestCount = 0;
    Object.keys(days).forEach((k) => {
      if (days[k] > busiestCount) {
        busiestCount = days[k];
        busiestKey = k;
      }
    });
    const topTheme = Object.keys(themes).sort((a, b) => themes[b] - themes[a])[0] || "";
    let longest = null;
    current.forEach((p) => {
      if (!longest || String(p.quote || "").length > String(longest.quote || "").length) longest = p;
    });
    const favSet = localFavSet(true);
    const isFav = (p) => favSet.has(String((p && p.quote) || "").toLowerCase());
    const favCount = current.filter(isFav).length;
    const votes = (state.explore && state.explore.duel && state.explore.duel.votes) || {};
    const featured = current.find(isFav) || current.find((p) => (Number(votes[p.quote]) || 0) > 0) || current[0] || null;
    const avgLen = current.length ? Math.round(current.reduce((s, p) => s + String(p.quote || "").length, 0) / current.length) : 0;
    const activeDays = Object.keys(days).length;
    const busiestLabel = busiestKey
      ? new Date(busiestKey + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })
      : "";
    return {
      now,
      start,
      count: current.length,
      prevCount: prev.length,
      delta: current.length - prev.length,
      activeDays,
      busiestKey,
      busiestLabel,
      busiestCount,
      topTheme,
      topThemeCount: topTheme ? themes[topTheme] : 0,
      avgLen,
      longest,
      favCount,
      featured,
      total: arch.length,
    };
  }

  function weeklyDigestMarkdown(d) {
    const range = todayKey(new Date(d.start)) + " → " + todayKey(new Date(d.now));
    const deltaText = d.delta > 0 ? "+" + d.delta : String(d.delta);
    const lines = [
      "# This week in Hollow Wisdom",
      "_" + range + "_",
      "",
      "- **Published:** " + d.count + " quote" + (d.count === 1 ? "" : "s") + " (" + deltaText + " vs the previous 7 days)",
      "- **Active days:** " + d.activeDays + " of 7" + (d.busiestLabel ? " · busiest: " + d.busiestLabel + " (" + d.busiestCount + ")" : ""),
      "- **Top theme:** " + (d.topTheme ? d.topTheme + " (" + d.topThemeCount + ", " + Math.round((d.topThemeCount / Math.max(1, d.count)) * 100) + "%)" : "—"),
      "- **Average length:** " + d.avgLen + " characters",
      "- **Favourites from this week:** " + d.favCount,
    ];
    if (d.featured) {
      lines.push(
        "",
        "**Quote of the week:**",
        "",
        "> " + String(d.featured.quote).replace(/\n/g, " "),
        "",
        "— *Hollow Wisdom (" + String(d.featured.theme || "quote").split("(")[0].trim() + ")*"
      );
    }
    if (d.longest && (!d.featured || d.longest.quote !== d.featured.quote)) {
      lines.push("", "**Longest quote:**", "", "> " + String(d.longest.quote).replace(/\n/g, " "));
    }
    lines.push("", "_Generated " + new Date().toLocaleString() + " from " + d.total + " archived posts._");
    return lines.join("\n");
  }

  function renderDigest() {
    const body = $("lqDigestBody");
    const range = $("lqDigestRange");
    if (!body) return;
    const d = weeklyDigestData();
    if (range) range.textContent = todayKey(new Date(d.start)) + " → " + todayKey(new Date(d.now));
    if (!state.archiveLoaded && !d.total) {
      body.innerHTML = '<div class="lq-loading"><span class="lq-spinner"></span> Loading archive…</div>';
      return;
    }
    const deltaText = d.delta > 0 ? "+" + d.delta : String(d.delta);
    body.innerHTML =
      '<div class="lq-dna-summary lq-digest-stats">' +
      '<div class="lq-mini-stat"><strong>' +
      d.count +
      "</strong><span>quotes this week</span></div>" +
      '<div class="lq-mini-stat"><strong>' +
      deltaText +
      "</strong><span>vs prior week</span></div>" +
      '<div class="lq-mini-stat"><strong>' +
      d.activeDays +
      " / 7</strong><span>active days</span></div>" +
      '<div class="lq-mini-stat"><strong>' +
      d.favCount +
      "</strong><span>favourites this week</span></div>" +
      "</div>" +
      '<div class="lq-quote-tags lq-digest-tags">' +
      '<span class="lq-tag live">top theme: ' +
      esc(d.topTheme || "—") +
      (d.topTheme ? " · " + d.topThemeCount : "") +
      "</span>" +
      (d.busiestLabel ? '<span class="lq-tag">busiest: ' + esc(d.busiestLabel) + " · " + d.busiestCount + "</span>" : "") +
      '<span class="lq-tag">avg ' + d.avgLen + " chars</span>" +
      "</div>" +
      (d.count === 0
        ? '<div class="lq-empty">No quotes were published in the last 7 days yet. The digest fills in automatically as your archive grows.</div>'
        : '<div class="lq-quote-card lq-digest-featured"><div class="lq-quote-tags"><span class="lq-tag live">' +
          icon("calendar-clock", 11) +
          ' quote of the week</span><span class="lq-tag">' +
          esc(String((d.featured && d.featured.theme) || "quote").split("(")[0].trim()) +
          '</span></div><div class="lq-quote-text">' +
          esc((d.featured && d.featured.quote) || "") +
          "</div></div>") +
      (d.longest
        ? '<div class="lq-note lq-digest-longest"><strong>Longest quote:</strong> ' +
          esc(String(d.longest.quote)) +
          ' <span class="lq-mono">(' +
          String(d.longest.quote).length +
          " chars)</span></div>"
        : "");
  }

  async function copyWeeklyDigest() {
    if (!state.archiveLoaded) {
      try {
        await ensureArchive();
      } catch (_) {}
    }
    await copy(weeklyDigestMarkdown(weeklyDigestData()), null, "Weekly digest copied");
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
    const dCopy = $("lqDigestCopy");
    if (dCopy) dCopy.addEventListener("click", () => copyWeeklyDigest());
    const dDl = $("lqDigestDownload");
    if (dDl) {
      dDl.addEventListener("click", () => {
        const md = weeklyDigestMarkdown(weeklyDigestData());
        downloadBlob(new Blob([md], { type: "text/markdown;charset=utf-8" }), "hollow-wisdom-weekly-" + todayKey() + ".md");
        toast("Weekly digest downloaded");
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
    const favOnly = Boolean(f.favOnly);
    const favSet = favOnly ? localFavSet(true) : null;
    const items = mergedArchive().filter((p) => {
      if (favOnly && !favSet.has(String(p.quote || "").toLowerCase())) return false;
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
    const sort = f.sort || "newest";
    if (sort === "oldest") items.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    else if (sort === "longest") items.sort((a, b) => String(b.quote).length - String(a.quote).length || (b.ts || 0) - (a.ts || 0));
    else if (sort === "shortest") items.sort((a, b) => String(a.quote).length - String(b.quote).length || (b.ts || 0) - (a.ts || 0));
    else items.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    return items;
  }

  function syncArchControls() {
    const f = state.arch;
    const search = $("lqArchSearch");
    const from = $("lqArchFrom");
    const to = $("lqArchTo");
    const theme = $("lqArchTheme");
    const media = $("lqArchMedia");
    const sort = $("lqArchSort");
    const favOnly = $("lqArchFavOnly");
    if (search) search.value = f.query || "";
    if (from) from.value = f.from || "";
    if (to) to.value = f.to || "";
    if (theme) theme.value = f.theme || "";
    if (media) media.value = f.media || "all";
    if (sort) sort.value = f.sort || "newest";
    if (favOnly) {
      favOnly.classList.toggle("is-active", Boolean(f.favOnly));
      favOnly.setAttribute("aria-pressed", f.favOnly ? "true" : "false");
    }
  }

  function applyArchiveFilters(next) {
    const n = next || {};
    const f = state.arch;
    f.query = n.query != null ? String(n.query) : "";
    f.from = n.from != null ? String(n.from) : "";
    f.to = n.to != null ? String(n.to) : "";
    f.theme = n.theme != null ? String(n.theme) : "";
    f.media = n.media || "all";
    f.sort = n.sort || "newest";
    f.favOnly = Boolean(n.favOnly);
    f.visible = 24;
    syncArchControls();
    renderArchive();
  }

  function openArchiveQuote(query) {
    const q = String(query || "").trim();
    if (!q) return;
    setView("archive");
    applyArchiveFilters({ query: q });
    if (!state.archiveLoaded) {
      ensureArchive().then(() => {
        if (state.view === "archive") renderArchive();
      });
    }
    setTimeout(() => {
      const target = $("lqArchList");
      if (target && target.scrollIntoView) target.scrollIntoView({ behavior: REDUCED_MOTION ? "auto" : "smooth", block: "start" });
    }, 60);
  }

  function openArchiveFavourites() {
    setView("archive");
    applyArchiveFilters({ favOnly: true });
    if (!state.archiveLoaded) {
      ensureArchive().then(() => {
        if (state.view === "archive") renderArchive();
      });
    }
    toast("Showing favourite quotes only");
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

  /* --- Duplicate radar (Archive) --- */
  function dupPairKey(a, b) {
    const x = normalizeText(a).slice(0, 300);
    const y = normalizeText(b).slice(0, 300);
    return x < y ? x + "\u0001" + y : y + "\u0001" + x;
  }

  function renderDuplicateRadar() {
    const list = $("lqArchDupList");
    const sub = $("lqArchDupSub");
    if (!list) return;
    if (sub) {
      sub.textContent = dupState.scanning
        ? "Scanning…"
        : dupState.at
          ? dupState.pairs.length +
            " pair" +
            (dupState.pairs.length === 1 ? "" : "s") +
            " flagged · " +
            dupState.total +
            " quotes scanned" +
            (dupState.truncated ? " (most recent 4,000)" : "") +
            (dupState.ignored ? " · " + dupState.ignored + " ignored" : "")
          : "";
    }
    if (dupState.scanning) {
      list.innerHTML = '<div class="lq-loading"><span class="lq-spinner"></span> Comparing quotes…</div>';
      return;
    }
    if (!dupState.at) {
      list.innerHTML = '<div class="lq-empty">Tap Duplicate radar to scan the archive for repeated or near-identical quotes.</div>';
      return;
    }
    if (!dupState.pairs.length) {
      list.innerHTML =
        '<div class="lq-empty">' +
        (dupState.ignored
          ? "No remaining duplicates across " + dupState.total + " quotes — ignored pairs are hidden."
          : "No duplicates or near-duplicates found across " + dupState.total + " quotes.") +
        "</div>" +
        (dupState.ignored
          ? '<div class="lq-actions"><button type="button" class="lq-btn lq-btn-sm lq-btn-ghost" data-lq-dup-reset>Reset ignored pairs (' + dupState.ignored + ")</button></div>"
          : "");
      return;
    }
    const fmtDate = (p) => (p.ts ? new Date(p.ts).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "unknown date");
    const side = (p, pairIdx, sideIdx, label) =>
      '<div class="lq-dup-side"><div class="lq-quote-tags"><span class="lq-tag">' +
      label +
      '</span><span class="lq-tag">' +
      esc(String(p.theme || "quote").split("(")[0].trim()) +
      '</span><span class="lq-tag">' +
      esc(fmtDate(p)) +
      '</span></div><div class="lq-quote-text">' +
      esc(p.quote) +
      '</div><div class="lq-actions"><button type="button" class="lq-btn lq-btn-sm" data-lq-dup-open="' +
      pairIdx +
      ":" +
      sideIdx +
      '">Open in Archive</button></div></div>';
    list.innerHTML =
      dupState.pairs
        .map(
          (pair, i) =>
            '<article class="lq-dup-pair"><div class="lq-dup-head"><span class="lq-tag live">' +
            (pair.exact ? "Exact duplicate" : Math.round(pair.score * 100) + "% overlap") +
            '</span><span class="lq-dup-meta">' +
            esc(fmtDate(pair.a)) +
            " ↔ " +
            esc(fmtDate(pair.b)) +
            '</span><button type="button" class="lq-btn lq-btn-sm lq-btn-ghost" data-lq-dup-ignore="' +
            i +
            '">Ignore pair</button></div><div class="lq-dup-grid">' +
            side(pair.a, i, 0, "Version A") +
            side(pair.b, i, 1, "Version B") +
            "</div></article>"
        )
        .join("") +
      (dupState.ignored
        ? '<div class="lq-actions"><button type="button" class="lq-btn lq-btn-sm lq-btn-ghost" data-lq-dup-reset>Reset ignored pairs (' + dupState.ignored + ")</button></div>"
        : "");
  }

  async function scanArchiveDuplicates() {
    const panel = $("lqArchDupPanel");
    if (panel) panel.hidden = false;
    dupState.open = true;
    dupState.scanning = true;
    dupState.at = 0;
    renderDuplicateRadar();
    if (!state.archiveLoaded) {
      try {
        await ensureArchive();
      } catch (_) {}
    }
    // Yield a frame so the scanning state paints before the CPU work.
    await new Promise((resolve) => setTimeout(resolve, 30));
    const arch = mergedArchive().filter((p) => p && String(p.quote || "").trim());
    const MAX = 4000;
    const truncated = arch.length > MAX;
    const list = truncated ? arch.slice(0, MAX) : arch;
    let ignoredSet = new Set();
    try {
      const raw = readLS(LS.dupIgnore, []);
      ignoredSet = new Set(Array.isArray(raw) ? raw : []);
    } catch (_) {}
    const normMap = new Map();
    const tokenSets = new Array(list.length);
    list.forEach((p, i) => {
      const norm = normalizeText(p.quote);
      if (!norm) return;
      tokenSets[i] = Array.from(new Set(tokenize(p.quote)));
      let arr = normMap.get(norm);
      if (!arr) {
        arr = [];
        normMap.set(norm, arr);
      }
      arr.push(i);
    });
    const pairs = [];
    const seen = new Set();
    const tryAdd = (ia, ib, score, exact) => {
      const a = list[ia];
      const b = list[ib];
      if (!a || !b || pairs.length >= 300) return;
      const key = dupPairKey(a.quote, b.quote);
      if (seen.has(key)) return;
      seen.add(key);
      if (ignoredSet.has(key)) return;
      pairs.push({ a, b, score, exact: Boolean(exact), key });
    };
    // Exact duplicates (after normalising punctuation/case/spacing).
    normMap.forEach((idxs) => {
      if (idxs.length < 2) return;
      for (let x = 0; x < idxs.length; x++) {
        for (let y = x + 1; y < idxs.length; y++) tryAdd(idxs[x], idxs[y], 1, true);
      }
    });
    // Near-duplicates via an inverted index on longer words (bounded buckets).
    const inv = new Map();
    list.forEach((p, i) => {
      const toks = tokenSets[i];
      if (!toks) return;
      toks.forEach((t) => {
        if (t.length < 4) return;
        let arr = inv.get(t);
        if (!arr) {
          arr = [];
          inv.set(t, arr);
        }
        if (arr.length < 60) arr.push(i);
      });
    });
    const shared = new Map();
    inv.forEach((arr) => {
      if (arr.length < 2 || arr.length > 60) return;
      for (let x = 0; x < arr.length; x++) {
        for (let y = x + 1; y < arr.length; y++) {
          const i = arr[x];
          const j = arr[y];
          const key = i < j ? i + "|" + j : j + "|" + i;
          shared.set(key, (shared.get(key) || 0) + 1);
        }
      }
    });
    shared.forEach((count, key) => {
      if (count < 3) return;
      const parts = key.split("|");
      const ia = Number(parts[0]);
      const ib = Number(parts[1]);
      const ta = tokenSets[ia];
      const tb = tokenSets[ib];
      if (!ta || !tb) return;
      if (normalizeText(list[ia].quote) === normalizeText(list[ib].quote)) return;
      const sb = new Set(tb);
      let inter = 0;
      ta.forEach((w) => {
        if (sb.has(w)) inter += 1;
      });
      const score = inter / (ta.length + tb.length - inter);
      if (score < 0.5) return;
      tryAdd(ia, ib, score, false);
    });
    pairs.sort((p, q) => Number(q.exact) - Number(p.exact) || q.score - p.score || (q.a.ts || 0) - (p.a.ts || 0));
    dupState.pairs = pairs.slice(0, 15);
    dupState.total = list.length;
    dupState.ignored = ignoredSet.size;
    dupState.truncated = truncated;
    dupState.at = Date.now();
    dupState.scanning = false;
    renderDuplicateRadar();
  }

  function renderArchive() {
    const list = $("lqArchList");
    const summary = $("lqArchSummary");
    const moreBtn = $("lqArchMore");
    if (!list) return;
    renderArchiveThemeOptions();
    syncArchControls();
    const items = filteredArchive();
    const arch = mergedArchive();
    const f = state.arch;
    const hasFilters = Boolean(f.query || f.theme || f.media !== "all" || f.from || f.to || f.favOnly);
    const sortLabel =
      f.sort === "oldest" ? "oldest first" : f.sort === "longest" ? "longest first" : f.sort === "shortest" ? "shortest first" : "";
    if (summary) {
      summary.textContent = state.archiveLoading
        ? "Loading full archive…"
        : items.length +
          " of " +
          arch.length +
          " quotes" +
          (hasFilters ? " match your filters" : " in chronological order") +
          (sortLabel ? " · " + sortLabel : "") +
          (state.total ? " · " + state.total + " published total" : "");
    }
    if (!items.length) {
      list.innerHTML =
        '<div class="lq-empty lq-empty-illustrated">' +
        '<div class="lq-empty-art">' + illustration(arch.length ? "empty-search" : "empty-archive") + "</div>" +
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
    const favSet = localFavSet(true);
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
              highlightMatchHtml(p.quote, f.query) +
              "</div>" +
              '<div class="lq-quote-tags"><span class="lq-tag">' +
              esc(String(p.theme || "quote").split("(")[0].trim()) +
              "</span>" +
              (p.image_source ? '<span class="lq-tag live">image</span>' : '<span class="lq-tag">text</span>') +
              (p.source ? '<span class="lq-tag">' + esc(p.source) + "</span>" : "") +
              (isFav ? '<span class="lq-tag live lq-tag-ico">' + icon("star", 11, { className: "lq-icon-filled" }) + ' favourite</span>' : "") +
              "</div>" +
              '<div class="lq-quote-meta"><span>' +
              esc(time) +
              '</span><div class="lq-actions">' +
              '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="copy" data-lq-text="' + esc(p.quote) + '">Copy</button>' +
              '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="share" data-lq-text="' + esc(p.quote) + '" title="Share or copy a Deep Link to this quote">Link</button>' +
              '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="draft" data-lq-text="' + esc(p.quote) + '" data-lq-persona-meta="archive">Save draft</button>' +
              '<button type="button" class="lq-btn lq-btn-sm lq-btn-accent" data-lq-act="design" data-lq-text="' + esc(p.quote) + '">Design</button>' +
              '<button type="button" class="lq-btn lq-btn-sm" data-lq-act="fav" data-lq-text="' + esc(p.quote) + '" data-lq-theme="' + esc(String(p.theme || "quote").split("(")[0].trim()) + '">' + icon("star", 13, { className: isFav ? "lq-icon-filled" : "" }) + " " + (isFav ? "Favourited" : "Favourite") + "</button>" +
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
    const sort = $("lqArchSort");
    const favOnlyBtn = $("lqArchFavOnly");
    const apply = () => {
      state.arch.query = search ? search.value : "";
      state.arch.from = from ? from.value : "";
      state.arch.to = to ? to.value : "";
      state.arch.theme = theme ? theme.value : "";
      state.arch.media = media ? media.value : "all";
      state.arch.sort = sort ? sort.value : "newest";
      state.arch.visible = 24;
      renderArchive();
    };
    if (search) search.addEventListener("input", debounce(apply, 140));
    if (from) from.addEventListener("change", apply);
    if (to) to.addEventListener("change", apply);
    if (theme) theme.addEventListener("change", apply);
    if (media) media.addEventListener("change", apply);
    if (sort) sort.addEventListener("change", apply);
    if (favOnlyBtn) {
      favOnlyBtn.addEventListener("click", () => {
        state.arch.favOnly = !state.arch.favOnly;
        state.arch.visible = 24;
        renderArchive();
      });
    }
    const exportCsv = $("lqArchExportCsv");
    if (exportCsv) {
      exportCsv.addEventListener("click", () => {
        const rows = [["timestamp", "date", "theme", "source", "media", "quote"]];
        filteredArchive().forEach((p) => {
          rows.push([
            p.timestamp || "",
            p.ts ? todayKey(new Date(p.ts)) : "",
            String(p.theme || "quote").split("(")[0].trim(),
            p.source || "",
            p.image_source ? "image" : "text",
            p.quote || "",
          ]);
        });
        const csv = rows
          .map((r) => r.map((cell) => '"' + String(cell).replace(/"/g, '""') + '"').join(","))
          .join("\r\n");
        downloadBlob(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }), "hollow-wisdom-archive-" + todayKey() + ".csv");
        toast("Exported " + (rows.length - 1) + " quote" + (rows.length - 1 === 1 ? "" : "s") + " to CSV");
      });
    }
    const clear = $("lqArchClear");
    if (clear) {
      clear.addEventListener("click", () => {
        state.arch.favOnly = false;
        state.arch.sort = "newest";
        if (sort) sort.value = "newest";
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
    const dupBtn = $("lqArchDupScan");
    if (dupBtn) dupBtn.addEventListener("click", () => scanArchiveDuplicates());
    const dupPanel = $("lqArchDupPanel");
    if (dupPanel) {
      dupPanel.addEventListener("click", (e) => {
        const openBtn = e.target.closest("[data-lq-dup-open]");
        if (openBtn) {
          const parts = String(openBtn.dataset.lqDupOpen || "").split(":");
          const pair = dupState.pairs[Number(parts[0])];
          if (!pair) return;
          const target = parts[1] === "1" ? pair.b : pair.a;
          if (target && target.quote) openArchiveQuote(String(target.quote).slice(0, 160));
          return;
        }
        const ignBtn = e.target.closest("[data-lq-dup-ignore]");
        if (ignBtn) {
          const idx = Number(ignBtn.dataset.lqDupIgnore);
          const pair = dupState.pairs[idx];
          if (!pair) return;
          const ignored = new Set(readLS(LS.dupIgnore, []));
          ignored.add(pair.key);
          writeLS(LS.dupIgnore, Array.from(ignored).slice(-300));
          dupState.pairs = dupState.pairs.filter((p) => p.key !== pair.key);
          dupState.ignored = ignored.size;
          renderDuplicateRadar();
          toast("Pair ignored — it will stay hidden");
          return;
        }
        if (e.target.closest("[data-lq-dup-reset]")) {
          try {
            localStorage.removeItem(LS.dupIgnore);
          } catch (_) {}
          dupState.ignored = 0;
          scanArchiveDuplicates();
          toast("Ignored pairs restored");
        }
      });
    }
    syncArchControls();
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
        icon(m.icon, 13) +
        " <span>" +
        esc(m.name) +
        "</span></button>"
    ).join("");
  }

  function renderSettingsDefaults(resetDraft) {
    const sel = $("lqSetPersonality");
    if (sel) {
      sel.innerHTML = optionsHtml(
        [{ value: "", label: "Neutral voice" }].concat(PERSONALITIES.map((p) => ({ value: p.id, label: p.name }))),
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
    const installBtn = $("lqInstallBtn");
    if (installBtn) installBtn.addEventListener("click", () => promptInstallApp());
    updateInstallUi();
    onViewHooks.settings = () => {
      renderSettingsDefaults(true);
      renderStorageList();
      updateInstallUi();
    };
  }

  /* ------------------------------ Command palette ------------------------------ */
  const paletteState = { open: false, items: [], index: 0, lastFocus: null, pool: [], poolAt: 0 };

  function setupPalette() {
    if ($("lqPalette") || $("lqQuickBtn")) return;
    const fab = document.createElement("button");
    fab.type = "button";
    fab.id = "lqQuickBtn";
    fab.className = "lq-quick-fab";
    fab.title = "Quick jump (Ctrl+K)";
    fab.setAttribute("aria-label", "Open quick jump and search");
    fab.innerHTML =
      icon("search", 18) +
      '<span class="lq-quick-fab-label">Jump</span>' +
      '<kbd class="lq-quick-fab-kbd">Ctrl K</kbd>';
    document.body.appendChild(fab);

    const wrap = document.createElement("div");
    wrap.id = "lqPalette";
    wrap.className = "lq-palette";
    wrap.hidden = true;
    wrap.innerHTML =
      '<div class="lq-palette-backdrop" data-lq-palette-close></div>' +
      '<div class="lq-palette-card" role="dialog" aria-modal="true" aria-label="Quick jump and commands">' +
      '  <div class="lq-palette-search">' +
      '    <span class="lq-palette-search-ico" aria-hidden="true">' + icon("search", 17) + "</span>" +
      '    <input type="search" id="lqPaletteInput" class="lq-palette-input" placeholder="Jump to a view, find a quote, or run a command…" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search views, quotes and commands" aria-controls="lqPaletteList" />' +
      '    <kbd class="lq-palette-esc">Esc</kbd>' +
      "  </div>" +
      '  <div class="lq-palette-list" id="lqPaletteList" role="listbox" aria-label="Results"></div>' +
      '  <div class="lq-palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> open</span><span><kbd>Esc</kbd> close</span></div>' +
      "</div>";
    document.body.appendChild(wrap);

    const input = $("lqPaletteInput");
    const list = $("lqPaletteList");

    const getPool = () => {
      if (paletteState.pool.length && Date.now() - paletteState.poolAt < 4000) return paletteState.pool;
      paletteState.poolAt = Date.now();
      let pool = [];
      try {
        pool = allQuotePool().filter(
          (p) => p && p.text && (!p.meta || (p.meta.source !== "draft" && p.meta.source !== "generated"))
        );
      } catch (_) {
        pool = mergedArchive().map((p) => ({ text: p.quote, meta: { theme: p.theme, source: p.source, ts: p.ts } }));
      }
      const seen = new Set();
      paletteState.pool = pool.filter((p) => {
        const k = String(p.text).toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      return paletteState.pool;
    };

    const buildItems = (query) => {
      const q = String(query || "").trim().toLowerCase();
      const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
      const matchText = (hay, label) => {
        if (!tokens.length) return 1;
        const h = hay.toLowerCase();
        if (!tokens.every((t) => h.includes(t))) return 0;
        const l = label.toLowerCase();
        let score = 1;
        if (l === q) score = 100;
        else if (l.startsWith(q)) score = 60;
        else if (l.includes(q)) score = 30;
        return score + tokens.length;
      };
      const items = [];

      NAV.forEach((n) => {
        const score = matchText(n.label + " " + n.id, n.label);
        if (!score) return;
        items.push({
          kind: "views",
          group: "Views",
          score: score + 8,
          label: n.label + (state.view === n.id ? " (current)" : ""),
          sub: "View",
          icon: n.icon,
          run: () => {
            setView(n.id);
          },
        });
      });

      const latestQuote = state.latest && state.latest.quote ? String(state.latest.quote) : "";
      const latestTheme =
        state.latest && state.latest.theme ? String(state.latest.theme).split("(")[0].trim() : "quote";
      const actions = [
        {
          label: "Refresh posts now",
          sub: "Fetch latest Bluesky data",
          icon: "refresh",
          keywords: "reload sync update poll",
          run: () => {
            if (typeof window.loadPosted === "function") window.loadPosted();
            toast("Refreshing…");
          },
        },
        {
          label: "Copy latest quote",
          sub: latestQuote ? latestQuote.slice(0, 60) : "No latest quote yet",
          icon: "copy",
          keywords: "clipboard",
          run: () => {
            if (!latestQuote) {
              toast("No latest quote yet");
              return;
            }
            copy(latestQuote).then(() => toast("Latest quote copied"));
          },
        },
        {
          label: "Save latest quote to favourites",
          sub: "Star or unstar the latest post",
          icon: "star",
          keywords: "favorite bookmark",
          run: () => {
            if (!latestQuote) {
              toast("No latest quote yet");
              return;
            }
            let saved = false;
            try {
              if (typeof window.toggleFavorite === "function") saved = window.toggleFavorite(latestQuote, latestTheme);
              if (typeof window.renderHistory === "function") window.renderHistory();
            } catch (_) {}
            toast(saved ? "Saved to favourites" : "Removed from favourites");
          },
        },
        {
          label: "Download latest quote as PNG card",
          sub: "1080 × 1080 shareable card",
          icon: "download",
          keywords: "image export picture",
          run: () => {
            if (!latestQuote) {
              toast("No latest quote yet");
              return;
            }
            if (typeof window.downloadQuoteCardPng === "function") window.downloadQuoteCardPng(latestQuote, latestTheme);
            else toast("Card export unavailable");
          },
        },
        {
          label: "Cycle colour theme",
          sub: "Midnight → Ocean → Paper → Sunset → Forest",
          icon: "palette",
          keywords: "appearance dark light",
          run: () => {
            if (typeof window.cycleUiTheme === "function") window.cycleUiTheme();
          },
        },
        {
          label: "Toggle focus mode",
          sub: "Hide everything except the countdown",
          icon: "eye",
          keywords: "zen clock",
          run: () => {
            const b = $("focusModeBtn");
            if (b) b.click();
          },
        },
        {
          label: "Open site guide",
          sub: "Manual, shortcuts and feature list",
          icon: "book-open",
          keywords: "help manual docs",
          run: () => {
            if (typeof window.openGuide === "function") window.openGuide();
          },
        },
        {
          label: "Pull Daily Oracle",
          sub: "A random piece of wisdom from the void",
          icon: "daily-oracle",
          keywords: "fortune random joke",
          run: () => {
            setView("home");
            if (typeof window.pullOracle === "function") window.pullOracle();
            setTimeout(() => {
              const el = $("oracleBox");
              if (el && el.scrollIntoView) el.scrollIntoView({ behavior: REDUCED_MOTION ? "auto" : "smooth", block: "center" });
            }, 60);
          },
        },
        {
          label: "Deal a new Quote Battle",
          sub: "Pick the stronger of two random quotes",
          icon: "quote-battle",
          keywords: "duel vote game",
          run: () => {
            setView("home");
            if (typeof window.startNewBattle === "function") window.startNewBattle(true);
            setTimeout(() => {
              const el = $("battleA");
              if (el && el.scrollIntoView) el.scrollIntoView({ behavior: REDUCED_MOTION ? "auto" : "smooth", block: "center" });
            }, 60);
          },
        },
        {
          label: "Share latest quote",
          sub: "Native share sheet on mobile, deep link on desktop",
          icon: "external-link",
          keywords: "send link",
          run: () => {
            if (!latestQuote) {
              toast("No latest quote yet");
              return;
            }
            shareQuote(latestQuote, null, true);
          },
        },
        {
          label: "Copy link to latest quote",
          sub: "Shareable ?q= link that opens it in Archive",
          icon: "quote-universe",
          keywords: "url permalink deep link",
          run: () => {
            if (!latestQuote) {
              toast("No latest quote yet");
              return;
            }
            copy(quoteLink(latestQuote), null, "Quote link copied");
          },
        },
        {
          label: "Copy latest quote as Markdown",
          sub: "Blockquote with theme attribution",
          icon: "copy",
          keywords: "md blockquote",
          run: () => {
            if (!latestQuote) {
              toast("No latest quote yet");
              return;
            }
            copy(`> ${latestQuote}\n\n— *Hollow Wisdom (${latestTheme})*`, null, "Markdown copied");
          },
        },
        {
          label: "Rediscover a random archived quote",
          sub: "Jump to a random older quote in the Archive",
          icon: "dices",
          keywords: "random shuffle surprise vault",
          run: () => {
            const pool = mergedArchive();
            if (!pool.length) {
              toast("The archive is still loading — try again in a moment");
              return;
            }
            const pick = pool[Math.floor(Math.random() * pool.length)];
            openArchiveQuote(pick.quote);
            toast("Rediscovered a quote from the archive");
          },
        },
        {
          label: "Open a random favourite",
          sub: "Resurface one of your saved quotes",
          icon: "star",
          keywords: "saved bookmark random",
          run: () => {
            let favs = [];
            try {
              favs = typeof window.loadSavedFavorites === "function" ? window.loadSavedFavorites() || [] : [];
            } catch (_) {}
            favs = favs.filter((f) => f && f.quote);
            if (!favs.length) {
              toast("No favourites saved yet — star a quote first");
              return;
            }
            const pick = favs[Math.floor(Math.random() * favs.length)];
            openArchiveQuote(pick.quote);
            toast("Opening a random favourite");
          },
        },
        {
          label: "Archive: favourites only",
          sub: "Filter the Time Machine to your starred quotes",
          icon: "star",
          keywords: "saved starred filter",
          run: () => {
            openArchiveFavourites();
          },
        },
        {
          label: "Scan archive for duplicates",
          sub: "Duplicate radar — exact copies and near-duplicate quotes",
          icon: "search",
          keywords: "radar repeated similar overlap",
          run: () => {
            setView("archive");
            setTimeout(() => {
              scanArchiveDuplicates();
            }, 100);
          },
        },
        {
          label: "Copy weekly digest",
          sub: "Last 7 days as Markdown — counts, top theme, quote of the week",
          icon: "calendar-clock",
          keywords: "week recap summary report markdown",
          run: () => {
            copyWeeklyDigest();
          },
        },
        {
          label: "Copy upcoming posting schedule",
          sub: "Next 5 slot times in your local time",
          icon: "clock",
          keywords: "slots times calendar next posts",
          run: () => {
            copyPostingSchedule();
          },
        },
        {
          label: (() => {
            const b = $("pausePollingBtn");
            return b && b.textContent.trim() === "Paused" ? "Resume live polling" : "Pause live polling";
          })(),
          sub: "Stop or restart automatic background refresh",
          icon: "refresh-ccw",
          keywords: "pause resume live refresh polling",
          run: () => {
            const b = $("pausePollingBtn");
            if (!b) return;
            b.click();
            toast(b.textContent.trim() === "Paused" ? "Live polling paused" : "Live polling resumed");
          },
        },
        {
          label: "Toggle compact Recent Posts",
          sub: "Denser list of the latest posts on the dashboard",
          icon: "list-filter",
          keywords: "dense comfy layout",
          run: () => {
            const b = $("compactToggleBtn");
            if (!b) return;
            b.click();
            toast(b.textContent.trim() === "Comfy" ? "Compact recent posts on" : "Compact recent posts off");
          },
        },
        {
          label: "Install Hollow Wisdom app",
          sub: "Home-screen app with offline shell",
          icon: "download",
          keywords: "pwa offline download add home screen",
          run: () => {
            promptInstallApp();
          },
        },
        {
          label: "Lock dashboard",
          sub: "Sign out of this browser and return to PIN screen",
          icon: "lock",
          keywords: "sign out logout pin",
          run: () => {
            const b = $("lockBtn");
            if (b) b.click();
          },
        },
      ];
      [
        { id: "midnight", label: "Midnight ink" },
        { id: "ocean", label: "Low tide" },
        { id: "paper", label: "Newsprint" },
        { id: "sunset", label: "Last light" },
        { id: "forest", label: "Moss" },
      ].forEach((t) => {
        actions.push({
          label: "Theme: " + t.label,
          sub: "Switch colour theme",
          icon: "palette",
          keywords: "theme " + t.id,
          run: () => {
            if (typeof window.applyUiTheme === "function") window.applyUiTheme(t.id);
          },
        });
      });
      actions.forEach((a) => {
        const score = matchText(a.label + " " + (a.sub || "") + " " + (a.keywords || ""), a.label);
        if (!score) return;
        items.push({ kind: "actions", group: "Actions", score: score + 4, label: a.label, sub: a.sub, icon: a.icon, run: a.run });
      });

      if (tokens.length) {
        const pool = getPool();
        const matches = [];
        for (let i = 0; i < pool.length; i++) {
          const p = pool[i];
          const theme = p.meta && p.meta.theme ? String(p.meta.theme).split("(")[0].trim() : "quote";
          const hay = (p.text + " " + theme + " " + ((p.meta && p.meta.source) || "")).toLowerCase();
          if (!tokens.every((t) => hay.includes(t))) continue;
          const textLower = String(p.text).toLowerCase();
          let score = 2;
          if (textLower.startsWith(q)) score = 12;
          else if (textLower.includes(q)) score = 7;
          matches.push({ p, theme, score });
          if (matches.length >= 80) break;
        }
        matches.sort((a, b) => b.score - a.score || ((b.p.meta && b.p.meta.ts) || 0) - ((a.p.meta && a.p.meta.ts) || 0));
        matches.slice(0, 8).forEach(({ p, theme, score }) => {
          const snippet = String(p.text).trim();
          items.push({
            kind: "quotes",
            group: "Quotes",
            score: score - 2,
            label: snippet,
            sub: theme + (p.meta && p.meta.ts ? " · " + new Date(p.meta.ts).toLocaleDateString() : ""),
            icon: "quote",
            run: () => {
              const needle = snippet.length > 60 ? snippet.slice(0, 60) : snippet;
              openArchiveQuote(needle);
            },
          });
        });
      }
      if (q) items.sort((a, b) => b.score - a.score);
      return items.slice(0, 24);
    };

    const updatePaletteActive = () => {
      const els = list.querySelectorAll(".lq-palette-item");
      els.forEach((el, idx) => {
        const on = idx === paletteState.index;
        el.classList.toggle("active", on);
        el.setAttribute("aria-selected", on ? "true" : "false");
        if (on) {
          input.setAttribute("aria-activedescendant", el.id);
          if (el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
        }
      });
    };

    const renderPalette = () => {
      const items = buildItems(input.value);
      paletteState.items = items;
      if (paletteState.index >= items.length || paletteState.index < 0) paletteState.index = 0;
      list.innerHTML = "";
      if (!items.length) {
        const empty = document.createElement("div");
        empty.className = "lq-palette-empty";
        empty.textContent = "No matches. Try a view name, a quote word, or a theme.";
        list.appendChild(empty);
        input.removeAttribute("aria-activedescendant");
        return;
      }
      let currentGroup = "";
      items.forEach((item, idx) => {
        if (item.group !== currentGroup) {
          currentGroup = item.group;
          const gh = document.createElement("div");
          gh.className = "lq-palette-group";
          gh.textContent = currentGroup;
          list.appendChild(gh);
        }
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lq-palette-item" + (idx === paletteState.index ? " active" : "");
        btn.id = "lqPaletteItem" + idx;
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", idx === paletteState.index ? "true" : "false");
        const ico = document.createElement("span");
        ico.className = "lq-palette-ico";
        ico.setAttribute("aria-hidden", "true");
        ico.innerHTML = icon(item.icon || "sparkles", 16);
        const copyWrap = document.createElement("span");
        copyWrap.className = "lq-palette-copy";
        const lab = document.createElement("span");
        lab.className = "lq-palette-label";
        lab.textContent = item.label;
        copyWrap.appendChild(lab);
        if (item.sub) {
          const sub = document.createElement("span");
          sub.className = "lq-palette-sub";
          sub.textContent = item.sub;
          copyWrap.appendChild(sub);
        }
        const go = document.createElement("span");
        go.className = "lq-palette-go";
        go.setAttribute("aria-hidden", "true");
        go.innerHTML = icon("chevron-right", 14);
        btn.appendChild(ico);
        btn.appendChild(copyWrap);
        btn.appendChild(go);
        btn.addEventListener("click", () => runPaletteItem(idx));
        btn.addEventListener("mousemove", () => {
          if (paletteState.index === idx) return;
          paletteState.index = idx;
          updatePaletteActive();
        });
        list.appendChild(btn);
      });
      updatePaletteActive();
    };

    const runPaletteItem = (idx) => {
      const item = paletteState.items[idx];
      if (!item) return;
      closePalette();
      try {
        item.run();
      } catch (err) {
        console.error("[lemo] palette action failed:", err);
      }
    };

    const movePalette = (delta) => {
      const n = paletteState.items.length;
      if (!n) return;
      paletteState.index = (paletteState.index + delta + n) % n;
      updatePaletteActive();
    };

    const openPalette = () => {
      if (paletteState.open) return;
      const shell = $("appShell");
      if (!shell || shell.classList.contains("hidden")) return;
      paletteState.open = true;
      paletteState.lastFocus = document.activeElement;
      paletteState.index = 0;
      wrap.hidden = false;
      document.body.classList.add("lq-palette-open");
      input.value = "";
      renderPalette();
      setTimeout(() => {
        try {
          input.focus({ preventScroll: true });
        } catch (_) {
          input.focus();
        }
      }, 30);
      if (!state.archiveLoaded) {
        ensureArchive()
          .then(() => {
            paletteState.poolAt = 0;
            if (paletteState.open) renderPalette();
          })
          .catch(() => {});
      }
    };

    const closePalette = () => {
      if (!paletteState.open) return;
      paletteState.open = false;
      wrap.hidden = true;
      document.body.classList.remove("lq-palette-open");
      const prev = paletteState.lastFocus;
      if (prev && prev.focus && document.contains(prev)) {
        try {
          prev.focus({ preventScroll: true });
        } catch (_) {}
      }
    };

    fab.addEventListener("click", openPalette);
    input.addEventListener("input", renderPalette);
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        movePalette(1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        movePalette(-1);
      } else if (e.key === "Enter") {
        e.preventDefault();
        runPaletteItem(paletteState.index);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closePalette();
      } else if (e.key === "Home" && !e.shiftKey) {
        e.preventDefault();
        paletteState.index = 0;
        updatePaletteActive();
      } else if (e.key === "End") {
        e.preventDefault();
        paletteState.index = Math.max(0, paletteState.items.length - 1);
        updatePaletteActive();
      }
    });
    wrap.addEventListener("click", (e) => {
      if (e.target.closest("[data-lq-palette-close]")) closePalette();
    });
    document.addEventListener("keydown", (e) => {
      const key = String(e.key || "").toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && key === "k") {
        e.preventDefault();
        if (paletteState.open) closePalette();
        else openPalette();
        return;
      }
      if (paletteState.open) {
        if (e.key === "Escape") closePalette();
        return;
      }
      if (key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = String((e.target && e.target.tagName) || "").toUpperCase();
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) return;
        const shell = $("appShell");
        if (!shell || shell.classList.contains("hidden")) return;
        e.preventDefault();
        openPalette();
      }
    });
    window.openLemoPalette = openPalette;
  }

  /* ------------------------------ Data hook from dashboard ------------------------------ */
  function lemoOnData(total, latest, recent) {
    const prevTotal = Number(state.total) || 0;
    const nextTotal = Number(total) || 0;
    state.total = nextTotal;
    state.latest = latest || null;
    if (Array.isArray(recent)) state.recent = recent.map(normalizePost).filter(Boolean);
    if (!state.initialized) return;
    // Polls often return identical data; skip every hidden/unchanged render.
    const sig =
      state.total +
      "|" +
      ((state.latest && state.latest.quote) || "") +
      "|" +
      state.recent.map((p) => (p.quote || "") + "@" + (p.timestamp || "")).join("|");
    if (sig === state.dataSig) return;
    state.dataSig = sig;
    if (!state.seenLiveData) {
      state.seenLiveData = true;
    } else if (prevTotal > 0 && nextTotal > prevTotal && Math.floor(nextTotal / 50) > Math.floor(prevTotal / 50)) {
      toast("Milestone reached — " + Math.floor(nextTotal / 50) * 50 + " quotes published!");
    }
    // Render only the visible view; other views refresh through onViewHooks.
    if (state.view === "home") renderHome();
    else if (state.view === "archive") renderArchive();
    else if (state.view === "analytics") renderAnalytics();
    if (state.view === "universe" && state.archiveLoaded) {
      const usig = mergedArchive().length + "|" + ((state.latest && state.latest.quote) || "");
      if (state.universeSig !== usig) {
        state.universeSig = usig;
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
    setupQueue();
    setupPalette();
    onViewHooks.home = () => {
      renderHome();
    };

    const hv = (location.hash || "").replace(/^#\/?/, "");
    state.view = NAV.some((n) => n.id === hv) ? hv : "home";
    setView(state.view, true);

    // Shareable deep link: ?q=<quote text> opens that quote in the Archive.
    try {
      const sharedQ = new URLSearchParams(location.search).get("q");
      if (sharedQ && sharedQ.trim()) {
        openArchiveQuote(sharedQ.trim().slice(0, 220));
        setTimeout(() => toast("Opened shared quote"), 400);
      }
    } catch (_) {}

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

    // Load the full archive after first paint so phones become interactive
    // quickly. Archive/Analytics/Universe view hooks load it on demand too.
    const loadArchiveSoon = () => {
      ensureArchive()
        .then(() => {
          state.universeSig = mergedArchive().length + "|" + ((state.latest && state.latest.quote) || "");
          renderStorageList();
          if (state.view === "archive") renderArchive();
          else if (state.view === "analytics") renderAnalytics();
          else if (state.view === "universe") {
            if (!state.universe.layout.length) buildUniverse();
            else {
              resizeUniverseCanvas();
              drawUniverse(0);
            }
            renderUniverseDetail();
          }
          if (state.view === "explore") {
            if (state.explore.tab === "duel") renderDuel();
            else if (state.explore.tab === "hall") renderHall();
          }
        })
        .catch(() => {});
    };
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(loadArchiveSoon, { timeout: 2200 });
    } else {
      setTimeout(loadArchiveSoon, 350);
    }
  }

  window.lemoQuoteLink = quoteLink;
  window.lemoShareQuote = shareQuote;
  window.lemoOpenQuote = openArchiveQuote;
  window.lemoOpenFavourites = openArchiveFavourites;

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
