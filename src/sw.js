const cacheName = "horst-court-v11";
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
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter(
        (k) => /^horst-court-v\d+$/.test(k) && k !== cacheName,
      );
      await Promise.all(old.map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    e.request.method !== "GET" ||
    u.origin !== self.location.origin ||
    !files.includes(u.pathname)
  )
    return;
  // Match only the current install. Static artwork and the engine can start
  // immediately. UI code remains network-first so releases reach old clients.
  const cached = () =>
    caches.match(u.pathname, { cacheName }).catch(() => undefined);
  if (/\.(?:webp|png)$/.test(u.pathname) || u.pathname === "/bot.js") {
    e.respondWith(cached().then((asset) => asset || fetch(e.request)));
    return;
  }
  const network = fetch(e.request);
  e.waitUntil(
    network
      .then((res) => {
        if (res.ok && !u.search) {
          const copy = res.clone();
          return caches
            .open(cacheName)
            .then((cache) => cache.put(e.request, copy));
        }
      })
      .catch(() => {}),
  );
  e.respondWith(
    network.catch(async () => (await cached()) || Response.error()),
  );
});
