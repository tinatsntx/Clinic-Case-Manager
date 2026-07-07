const STATIC_CACHE_NAME = "ccm-app-shell-v3";
const APP_SHELL_URLS = [
  "/",
  "/index.html",
  "/ccm-logo.png",
  "/favicon.svg",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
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
            .filter((key) => key !== STATIC_CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function shouldBypassCache(request, url) {
  return (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname === "/version.json" ||
    url.pathname === "/sw.js" ||
    url.pathname.startsWith("/v1/") ||
    url.pathname.startsWith("/auth/")
  );
}

function cacheFreshResponse(request, response) {
  if (!response || !response.ok) {
    return response;
  }

  const copy = response.clone();
  caches.open(STATIC_CACHE_NAME).then((cache) => cache.put(request, copy));
  return response;
}

function fetchFresh(request) {
  return fetch(request, { cache: "no-store" });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (shouldBypassCache(request, url)) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetchFresh(request)
        .then((response) => cacheFreshResponse("/index.html", response))
        .catch(() => caches.match("/index.html")),
    );
    return;
  }

  if (APP_SHELL_URLS.includes(url.pathname)) {
    event.respondWith(
      fetchFresh(request)
        .then((response) => cacheFreshResponse(request, response))
        .catch(() => caches.match(request)),
    );
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches
        .match(request)
        .then((cached) => cached || fetch(request).then((response) => cacheFreshResponse(request, response))),
    );
  }
});
