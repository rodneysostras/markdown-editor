const CACHE_PREFIX = "markdown-editor-";
// Bump when the shell contents change; activate deletes older caches.
const CACHE_NAME = CACHE_PREFIX + "v2";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
];
const ALLOWED_CDN_HOSTS = new Set(["esm.sh", "cdn.jsdelivr.net"]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(APP_SHELL);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !ALLOWED_CDN_HOSTS.has(url.hostname)) return;

  if (sameOrigin && request.mode === "navigate") {
    event.respondWith(handleNavigate(request));
  } else if (sameOrigin) {
    event.respondWith(handleCacheFirst(request));
  } else {
    event.respondWith(handleCdnCacheFirst(request));
  }
});

function isCacheable(response) {
  return response.ok && response.status !== 206;
}

async function putInCache(cache, request, response) {
  try {
    await cache.put(request, response.clone());
  } catch {
    // Never break a page load because a response could not be stored.
  }
}

async function handleNavigate(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (isCacheable(response)) await putInCache(cache, request, response);
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;
    const fallback = await caches.match(new URL("./index.html", self.registration.scope).href);
    if (fallback) return fallback;
    throw error;
  }
}

async function handleCacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (isCacheable(response)) {
      const cache = await caches.open(CACHE_NAME);
      await putInCache(cache, request, response);
    }
    return response;
  } catch (error) {
    const again = await caches.match(request);
    if (again) return again;
    throw error;
  }
}

async function handleCdnCacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (isCacheable(response)) await putInCache(cache, request, response);
    return response;
  } catch (error) {
    const again = await cache.match(request);
    if (again) return again;
    throw error;
  }
}
