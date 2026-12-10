// Sahm PWA Service Worker — فتح لحظي من الكاش + تحديث تلقائي فوري عند نزول نسخة جديدة
const CACHE_NAME = "sahm-pwa-shell-v15";
const LOGO_CACHE = "sahm-logos-v2";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(APP_SHELL.map((u) => cache.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => (k.startsWith("sahm-pwa-shell-") && k !== CACHE_NAME) || (k.startsWith("sahm-logos-") && k !== LOGO_CACHE))
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // شعارات الأسهم: كاش على الجهاز — تظهر لحظياً بعد أول تحميل (نجاح فقط + حد أقصى للعدد)
  if (url.hostname === "s3-symbol-logo.tradingview.com") {
    event.respondWith(
      caches.open(LOGO_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        const net = fetch(req).then(async (res) => {
          if (res && (res.ok || res.type === "opaque")) {
            try {
              await cache.put(req, res.clone());
              const keys = await cache.keys();
              if (keys.length > 400) await Promise.all(keys.slice(0, keys.length - 400).map((k) => cache.delete(k)));
            } catch (e) {}
          }
          return res;
        }).catch(() => null);
        if (hit) return hit;
        const fresh = await net;
        return fresh || Response.error();
      })
    );
    return;
  }
  // لا تتدخل أبداً في روابط خارجية (Firebase Auth / TradingView / Cloudflare Worker / Yahoo)
  if (url.origin !== self.location.origin) return;

  // فقط ملفات التطبيق نفسها تُخزَّن؛ أي مسار آخر على نفس النطاق يمر للشبكة مباشرة
  const scopePath = new URL(self.registration.scope).pathname;
  const rel = url.pathname.startsWith(scopePath) ? url.pathname.slice(scopePath.length) : null;
  const isShell = req.mode === "navigate" || rel === "" || rel === "index.html";
  const isManifest = rel === "manifest.json";
  if (!isShell && !isManifest) return;
  const cacheKey = isShell ? "./index.html" : "./manifest.json";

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
