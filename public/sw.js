/* Nook service worker: app shell + /scenes/** and the site's scene pictures (stale-while-revalidate). Never touches the rest of /api/**. */
const CACHE = "nook-v1";
const SHELL = ["/", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // a site scene's pictures are addressed by the hash of their bytes: safe to keep, and they work offline
  if (url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/site-scenes/file/")) return;
  if (req.headers.has("range")) return; // media streaming

  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req);
      const network = fetch(req)
        .then((res) => {
          if (res.ok && res.type === "basic") cache.put(req, res.clone());
          return res;
        })
        .catch(() => undefined);
      if (cached) {
        e.waitUntil(network);
        return cached;
      }
      return (await network) || (req.mode === "navigate" ? await cache.match("/") : undefined) || Response.error();
    }),
  );
});
