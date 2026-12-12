// Offline: the visit page and its scripts open without signal once they have been opened once.
// Network first (so a new release is always picked up online), the last copy when offline.
// The register's API is never cached: saves wait in the page's own outbox.
const CACHE = "ghar-bhet-v1";
const SHELL = ["/visit", "/js/visit.js", "/js/understand.js", "/js/rules.js", "/js/voice.js", "/js/ui.js", "/js/ask.js", "/js/body.js", "/js/stage.js", "/css/app.css", "/css/visit.css", "/css/body.css", "/favicon.svg", "/manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.pathname.startsWith("/api/")) return;
  const local = url.origin === self.location.origin;
  if (!local && !/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok && (local || res.type === "cors" || res.type === "opaque")) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === "navigate" ? caches.match("/visit") : Response.error())))
  );
});
