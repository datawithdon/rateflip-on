// Offline shell: same-origin files are served from cache and refreshed in the
// background. The app makes no other requests.

const CACHE = "rateflip-v1";
const SHELL = [
  "./", "index.html", "manifest.webmanifest", "css/styles.css", "icons/icon.svg",
  "js/app.js", "js/tt.js", "js/dom.js", "js/rates.js", "js/periods.js", "js/parse.js", "js/calc.js", "js/sample.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("rateflip-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then((res) => {
      if (res.ok && res.type === "basic") cache.put(e.request, res.clone());
      return res;
    }).catch(() => hit);
    return hit || fresh;
  }));
});
