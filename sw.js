// Sahm PWA Service Worker — الصفحة من الشبكة أولاً (نسخة حديثة دائماً) + كاش كاحتياط عند انقطاع النت
const CACHE_NAME = "sahm-pwa-shell-v5";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // لا تتدخل أبداً في روابط خارجية (Firebase Auth / TradingView / Cloudflare Worker / Yahoo)
  if (url.origin !== self.location.origin) return;

  const isShell = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
  const cacheKey = isShell ? "./index.html" : req;

  if (isShell) {
    // Network-First للصفحة نفسها: أحدث نسخة دائماً، والكاش احتياطي لو الشبكة وقعت
    event.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const cached = await cache.match(cacheKey);
          return cached || Response.error();
        })
    );
    return;
  }

  // باقي الملفات الثابتة: Stale-While-Revalidate
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(cacheKey);
      const network = fetch(req, { cache: "no-cache" })
        .then((res) => {
          if (res && res.ok) cache.put(cacheKey, res.clone()).catch(() => {});
          return res;
        })
        .catch(() => null);
      if (cached) return cached;
      const fresh = await network;
      return fresh || Response.error();
    })
  );
});
