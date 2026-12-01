const SHELL_CACHE_NAME = "home-control-shell-v2";
const SHELL_CACHE_PREFIX = "home-control-shell-";
const PAGE_CACHE_NAME = "home-control-pages-v1";
const PAGE_CACHE_PREFIX = "home-control-pages-";
const FONT_CACHE_NAME = "home-control-fonts-v1";
const FONT_CACHE_PREFIX = "home-control-fonts-";
const MAX_CACHED_FONTS = 48;
const MAX_CACHED_STATIC_ASSETS = 160;
const MAX_CACHED_PAGES = 24;

const PRECACHE_PATHS = [
  "./",
  "./manifest.webmanifest",
  "./icons/pwa-192x192.png",
  "./icons/pwa-512x512.png",
  "./icons/apple-touch-icon.png",
];

const PRECACHE_PATHNAMES = new Set(
  PRECACHE_PATHS.map((path) => new URL(path, self.registration.scope).pathname),
);

function isFontRequest(request, pathname) {
  return request.destination === "font" || /\.(?:woff2?|ttf|otf)$/i.test(pathname);
}

function isCacheableStaticPath(pathname) {
  if (PRECACHE_PATHNAMES.has(pathname)) return true;

  if (pathname.includes("/api/") || pathname.includes("/worker/")) return false;

  return (
    pathname.includes("/_next/static/") ||
    pathname.includes("/Fonts/") ||
    pathname.includes("/icons/") ||
    /\.(?:css|js|mjs|woff2?|ttf|otf|svg|png|ico|webp|avif|jpe?g|gif)$/i.test(pathname)
  );
}

async function trimCache(cache, maxEntries, shouldKeep = () => true) {
  const keys = await cache.keys();
  const matchingKeys = keys.filter((key) => shouldKeep(key));
  const excessCount = matchingKeys.length - maxEntries;

  if (excessCount > 0) {
    await Promise.all(matchingKeys.slice(0, excessCount).map((key) => cache.delete(key)));
  }
}

async function cacheFontResponse(cache, request, response) {
  try {
    await cache.put(request, response.clone());
    await trimCache(cache, MAX_CACHED_FONTS);
  } catch {
    // Font delivery must continue even when browser storage is unavailable or full.
  }
}

async function cacheStaticResponse(cache, request, response) {
  try {
    await cache.put(request, response.clone());
    await trimCache(cache, MAX_CACHED_STATIC_ASSETS, (key) => {
      const pathname = new URL(key.url).pathname;
      return isCacheableStaticPath(pathname) && !PRECACHE_PATHNAMES.has(pathname);
    });
  } catch {
    // Static asset delivery must continue when browser storage is unavailable or full.
  }
}

async function cachePageResponse(cache, request, response) {
  try {
    await cache.put(request, response.clone());
    await trimCache(cache, MAX_CACHED_PAGES);
  } catch {
    // Navigation delivery must continue when browser storage is unavailable or full.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_PATHS.map((path) => cache.add(new Request(path, { cache: "reload" }))),
        ),
      )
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
              (key) =>
                (key.startsWith(SHELL_CACHE_PREFIX) && key !== SHELL_CACHE_NAME) ||
                (key.startsWith(PAGE_CACHE_PREFIX) && key !== PAGE_CACHE_NAME) ||
                (key.startsWith(FONT_CACHE_PREFIX) && key !== FONT_CACHE_NAME),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() =>
        Promise.all([
          caches.open(SHELL_CACHE_NAME).then((cache) =>
            trimCache(cache, MAX_CACHED_STATIC_ASSETS, (key) => {
              const pathname = new URL(key.url).pathname;
              return isCacheableStaticPath(pathname) && !PRECACHE_PATHNAMES.has(pathname);
            }),
          ).catch(() => {}),
          caches.open(PAGE_CACHE_NAME).then((cache) =>
            trimCache(cache, MAX_CACHED_PAGES),
          ).catch(() => {}),
        ]),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Keep Cloudflare Worker, MQTT, and other cross-origin traffic outside this cache layer.
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);

          if (
            response &&
            response.ok &&
            response.type === "basic" &&
            response.headers.get("content-type")?.includes("text/html")
          ) {
            try {
              const cache = await caches.open(PAGE_CACHE_NAME);
              await cachePageResponse(cache, request, response);
            } catch {
              // A page response must not fail because it could not be cached.
            }
          }

          return response;
        } catch {
          try {
            const pageCache = await caches.open(PAGE_CACHE_NAME);
            const cachedPage = await pageCache.match(request);
            if (cachedPage) return cachedPage;
          } catch {
            // Continue to the precached application shell fallback.
          }

          try {
            const shellCache = await caches.open(SHELL_CACHE_NAME);
            const fallback = await shellCache.match("./");
            if (fallback) return fallback;
          } catch {
            // Return the explicit offline response below.
          }

          return new Response("Offline", { status: 503, statusText: "Offline" });
        }
      })(),
    );

    return;
  }

  if (isFontRequest(request, url.pathname)) {
    event.respondWith(
      (async () => {
        let cache = null;

        try {
          cache = await caches.open(FONT_CACHE_NAME);
          const cached = await cache.match(request);
          if (cached) return cached;
        } catch {
          cache = null;
        }

        const response = await fetch(request);

        if (cache && response.ok && response.type === "basic") {
          await cacheFontResponse(cache, request, response);
        }

        return response;
      })(),
    );

    return;
  }

  if (isCacheableStaticPath(url.pathname)) {
    event.respondWith(
      (async () => {
        let cache = null;

        try {
          cache = await caches.open(SHELL_CACHE_NAME);
          const cached = await cache.match(request);
          if (cached) return cached;
        } catch {
          cache = null;
        }

        const response = await fetch(request);

        if (cache && response.ok && response.type === "basic") {
          await cacheStaticResponse(cache, request, response);
        } else if (response.ok && response.type === "basic") {
          try {
            cache = await caches.open(SHELL_CACHE_NAME);
            await cacheStaticResponse(cache, request, response);
          } catch {
            // Asset delivery must not fail because caching is unavailable.
          }
        }

        return response;
      })(),
    );

    return;
  }

  // Unknown same-origin requests (including API/dynamic data) use the browser's
  // normal network and HTTP-cache behavior; they are never served from CacheStorage.
});
