// Chukta service worker.
//
// ┌──────────────────────────────────────────────────────────────────────┐
// │ BUMP VERSION WHENEVER THIS FILE CHANGES. A new VERSION gives a new     │
// │ cache name; the old caches are deleted on activate.                     │
// └──────────────────────────────────────────────────────────────────────┘
//
// What is cached (identical for every user, nothing private):
//   - the offline page and the app icons (precached on install)
//   - /_next/static/* build assets (content-hashed file names), cache-first
//
// What is NEVER cached: HTML pages, RSC payloads, /api/*, /auth/*, downloads,
// images from /_next/image, anything cross-origin, anything that isn't a GET.
// Navigations go to the network every time; if the network fails, the
// offline page is shown instead. Every other request is left to the browser.

const VERSION = "2026-12-05.1";
const CACHE_PREFIX = "chukta-";
const STATIC_CACHE = `${CACHE_PREFIX}static-${VERSION}`;
const OFFLINE_URL = "/offline.html";

// Must stay in sync with the files under public/ (checked by sw.test.ts).
const PRECACHE_URLS = [
  OFFLINE_URL,
  "/favicon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];

// Keeps the hashed-asset cache from growing forever across deploys.
const MAX_STATIC_ENTRIES = 200;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      // cache: "reload" bypasses the HTTP cache so we store the fresh copy.
      .then((cache) => cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          // Removes every older Chukta cache, including the pre-2026-12
          // "chukta-v1" cache that held a copy of the signed-in home page.
          keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== STATIC_CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isHashedBuildAsset(url) {
  return url.pathname.startsWith("/_next/static/");
}

function isPrecached(url) {
  return PRECACHE_URLS.includes(url.pathname);
}

async function trimCache(cache) {
  const keys = await cache.keys();
  const excess = keys.length - MAX_STATIC_ENTRIES;
  for (let i = 0; i < excess; i++) {
    // Never evict the offline page or icons.
    if (!isPrecached(new URL(keys[i].url))) await cache.delete(keys[i]);
  }
}

async function networkOnlyWithOfflineFallback(request) {
  try {
    return await fetch(request);
  } catch {
    const offline = await caches.match(OFFLINE_URL);
    return offline || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  // Only store complete, same-origin, successful responses.
  if (response.ok && response.type === "basic") {
    await cache.put(request, response.clone());
    await trimCache(cache);
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Pages: always from the network, never stored.
  if (request.mode === "navigate") {
    event.respondWith(networkOnlyWithOfflineFallback(request));
    return;
  }

  if (isHashedBuildAsset(url) || isPrecached(url)) {
    event.respondWith(cacheFirst(request));
  }
  // Everything else: not handled here, the browser fetches it normally.
});
