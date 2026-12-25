/* Hollow Wisdom — offline shell service worker.
   Static assets are network-first with a cache fallback, so updates show up
   immediately when online and the dashboard still opens when offline.
   API routes (/api/*) are never cached or intercepted. */
const CACHE = "hw-shell-v1";
const PRECACHE = [
  "./",
  "./index.html",
  "./lemo.css",
  "./lemo.js",
  "./lemo-icons.js",
  "./manifest.webmanifest",
  "./posted.json",
  "./icon-192.png",
  "./icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" }))))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/") || url.pathname.indexOf("/api/") !== -1) return;
  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res && res.ok && (res.type === "basic" || res.type === "default")) {
      try {
        const key = new URL(req.url);
        key.search = "";
        cache.put(key.href, res.clone()).catch(() => {});
      } catch (_) {}
    }
    return res;
  } catch (err) {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    if (req.mode === "navigate") {
      const shell = (await cache.match("./index.html")) || (await cache.match("./"));
      if (shell) return shell;
    }
    throw err;
  }
}
