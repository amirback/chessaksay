const cacheName = "horst-court-v10";
const files = [
  "/",
  "/app.js",
  "/bot.js",
  "/style.css",
  "/steel.webp",
  "/court.webp",
  "/yard.webp",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.webmanifest",
];
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(cacheName)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    e.request.method !== "GET" ||
    u.origin !== self.location.origin ||
    !files.includes(u.pathname)
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then(async (r) => {
        if (r.ok) {
          const c = await caches.open(cacheName);
          await c.put(e.request, r.clone());
        }
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});
