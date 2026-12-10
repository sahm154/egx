// Sahm PWA Service Worker — فتح لحظي من الكاش + تحديث تلقائي فوري عند نزول نسخة جديدة
const CACHE_NAME = "sahm-pwa-shell-v11";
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
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== "sahm-logos-v1").map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // شعارات الأسهم: كاش دائم على الجهاز (ثابتة لكل سهم) — تظهر لحظياً بعد أول تحميل
  if (url.hostname === "s3-symbol-logo.tradingview.com") {
    event.respondWith(
      caches.open("sahm-logos-v1").then(async (cache) => {
        const hit = await cache.match(req);
        const net = fetch(req).then((res) => { if (res) cache.put(req, res.clone()).catch(() => {}); return res; }).catch(() => null);
        if (hit) return hit;
        const fresh = await net;
        return fresh || Response.error();
      })
    );
    return;
  }
  // لا تتدخل أبداً في روابط خارجية (Firebase Auth / TradingView / Cloudflare Worker / Yahoo)
  if (url.origin !== self.location.origin) return;

  const isShell = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
  const cacheKey = isShell ? "./index.html" : req;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(cacheKey);
      const network = fetch(req, { cache: "no-cache" })
        .then(async (res) => {
          if (res && res.ok) {
            if (isShell && cached) {
              // لو وصلت نسخة أحدث من الصفحة: حدّث الكاش واعمل إعادة تحميل تلقائية مرة واحدة
              const oldTag = cached.headers.get("etag") || cached.headers.get("content-length");
              const newTag = res.headers.get("etag") || res.headers.get("content-length");
              await cache.put(cacheKey, res.clone()).catch(() => {});
              if (oldTag && newTag && oldTag !== newTag) {
                const wins = await self.clients.matchAll({ type: "window" });
                wins.forEach((c) => { try { c.postMessage({ type: "sahm-shell-updated" }); } catch (e) {} });
              }
            } else {
              cache.put(cacheKey, res.clone()).catch(() => {});
            }
          }
          return res;
        })
        .catch(() => null);
      // النسخة المحفوظة تظهر فوراً (فتح لحظي)، والشبكة تحدّث في الخلفية
      if (cached) return cached;
      const fresh = await network;
      return fresh || Response.error();
    })
  );
});
