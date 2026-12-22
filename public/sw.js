/* Nook service worker: app shell + /scenes/** and the site's scene pictures (stale-while-revalidate). Never touches the rest of /api/**.
 * Pages: only the room ("/") is kept. Every other page (/admin, /login, a password-reset link with its token, /study…)
 * goes to the network every time and is never stored; offline, it falls back to the room. v1 kept them all (a shared
 * computer could show the last person's admin page offline), so v2 drops that cache on activate.
 * The room itself comes from the network first (v3): shown from the cache first, the first visit after a deploy was the
 * old version, whose parts not loaded yet no longer existed on the server. Offline, or on a very slow line, the copy. */
const CACHE = "nook-v3";
/** how long the network gets for the room before the copy kept here is shown */
const PATIENCE = 2500;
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
  if (req.mode === "navigate" && url.pathname !== "/") {
    e.respondWith(fetch(req).catch(async () => (await caches.match("/")) || Response.error()));
    return;
  }

  if (req.mode === "navigate") {
    e.respondWith(
      caches.open(CACHE).then(async (cache) => {
        let kept;
        const network = fetch(req)
          .then((res) => {
            // (addressed without its query: one copy of the room, not one per link into it)
            if (res.ok && res.type === "basic" && !url.search) kept = cache.put(req, res.clone()).catch(() => {});
            // the server is restarting (502 / 503 from the proxy): the copy, if there is one
            return res.status >= 500 ? undefined : res;
          })
          .catch(() => undefined);
        // held open until the copy is written, also when the line was too slow and the old copy has been shown
        e.waitUntil(network.then(() => kept));
        const first = await Promise.race([network, new Promise((r) => setTimeout(r, PATIENCE))]);
        return first || (await cache.match(req)) || (await cache.match("/")) || (await network) || Response.error();
      }),
    );
    return;
  }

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
      return (await network) || Response.error();
    }),
  );
});
