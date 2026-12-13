const CACHE_NAME = "monitor-shell-v4";
const SHELL_ASSETS = [
  "/dashboard",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
];

const NEVER_CACHE_PREFIXES = ["/api/", "/auth/", "/passkey/", "/ping", "/ws"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith("monitor-shell-") && key !== CACHE_NAME,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isNeverCached(url) {
  return NEVER_CACHE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

function putInCache(request, response) {
  if (!response.ok) return;
  const clone = response.clone();
  caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;
  if (request.method !== "GET") return;
  if (isNeverCached(url)) return;
  // Next.js RSC payload fetches (client router prefetch/navigation data):
  // always go to the network or they desync from the loaded page after a deploy.
  if (request.headers.get("RSC") || url.searchParams.has("_rsc")) return;

  // Pages: network-first so a deploy takes effect immediately; the cached copy
  // is only an offline fallback. Cache-first here is what broke loads after
  // deploys — stale HTML pointed at build files the server no longer serves.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          putInCache(request, response);
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match("/dashboard")),
        ),
    );
    return;
  }

  // Webpack reuses chunk URLs in development. Only store assets Next marks
  // immutable, and let the browser HTTP cache handle online revalidation.
  if (url.pathname.startsWith("/_next/")) {
    if (!url.pathname.startsWith("/_next/static/")) return;
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (
            /\bimmutable\b/i.test(response.headers.get("Cache-Control") || "")
          ) {
            putInCache(request, response);
          }
          return response;
        })
        .catch(() => caches.match(request, { cacheName: CACHE_NAME })),
    );
    return;
  }

  // Everything else (icons, fonts…): stale-while-revalidate.
  event.respondWith(
    caches.match(request).then((cached) => {
      const refresh = fetch(request)
        .then((response) => {
          putInCache(request, response);
          return response;
        })
        .catch(() => cached);
      return cached || refresh;
    }),
  );
});
