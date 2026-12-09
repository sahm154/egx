// Sahm PWA Service Worker — Stale-While-Revalidate (فتح فوري من الكاش + تحديث في الخلفية)
const CACHE_NAME = "sahm-pwa-shell-v4";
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

  // Stale-While-Revalidate: اعرض النسخة المحفوظة فوراً (فتح لحظي) وحدّث الكاش من الشبكة في الخلفية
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
