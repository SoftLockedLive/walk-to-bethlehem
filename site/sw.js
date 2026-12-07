// Keeps the walk working with no signal. Files come from the cache straight away and
// refresh in the background, so a new version shows up on the next open.
const CACHE = "bethlehem-v3";
const FILES = ["./", "style.css", "app.js", "logic.js", "journey.js", "manifest.json", "icon.svg", "icon-192.png",
  "fonts/fraunces-normal.woff2", "fonts/fraunces-italic.woff2", "fonts/inter-normal.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      const fresh = fetch(e.request)
        .then((res) => { if (res.ok) cache.put(e.request, res.clone()); return res; })
        .catch(() => hit || (e.request.mode === "navigate" ? cache.match("./") : Response.error()));
      return hit || fresh;
    })
  );
});
