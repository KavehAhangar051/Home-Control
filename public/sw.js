const SHELL_CACHE_NAME = "home-control-shell-v1";
const SHELL_CACHE_PREFIX = "home-control-shell-";
const FONT_CACHE_NAME = "home-control-fonts-v1";
const FONT_CACHE_PREFIX = "home-control-fonts-";
const MAX_CACHED_FONTS = 48;
const MAX_CACHED_STATIC_ASSETS = 160;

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

async function cacheFontResponse(cache, request, response) {
  try {
    await cache.put(request, response.clone());
    const keys = await cache.keys();
    const excessCount = keys.length - MAX_CACHED_FONTS;

    if (excessCount > 0) {
      await Promise.all(keys.slice(0, excessCount).map((key) => cache.delete(key)));
    }
  } catch {
    // Font delivery must continue even when the browser's storage quota is exhausted.
  }
}

function isCacheableStaticPath(pathname) {
  return (
    pathname.includes("/_next/static/") ||
    pathname.includes("/Fonts/") ||
    pathname.includes("/icons/") ||
    pathname.endsWith(".woff2") ||
    pathname.endsWith(".woff") ||
    pathname.endsWith(".svg") ||
    pathname.endsWith(".png") ||
    pathname.endsWith(".ico") ||
    pathname.endsWith(".webp") ||
    pathname.endsWith(".avif") ||
    pathname.endsWith(".jpg") ||
    pathname.endsWith(".jpeg") ||
    pathname.endsWith(".gif")
  );
}

async function trimStaticCache(cache) {
  const keys = await cache.keys();
  const staticKeys = keys.filter((key) => {
    const pathname = new URL(key.url).pathname;
    return isCacheableStaticPath(pathname) && !PRECACHE_PATHNAMES.has(pathname);
  });
  const excessCount = staticKeys.length - MAX_CACHED_STATIC_ASSETS;

  if (excessCount > 0) {
    await Promise.all(staticKeys.slice(0, excessCount).map((key) => cache.delete(key)));
  }
}

async function cacheStaticResponse(cache, request, response) {
  try {
    await cache.put(request, response.clone());
    await trimStaticCache(cache);
  } catch {
    // Static asset delivery must continue if storage is unavailable or full.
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
                (key.startsWith(FONT_CACHE_PREFIX) && key !== FONT_CACHE_NAME),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() =>
        caches
          .open(SHELL_CACHE_NAME)
          .then(trimStaticCache)
          .catch(() => {}),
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

  // Never intercept cross-origin APIs (Cloudflare Worker, EMQX MQTT, Archive.org audio streams)
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === "basic") {
            void caches
              .open(SHELL_CACHE_NAME)
              .then((cache) => cacheStaticResponse(cache, request, response))
              .catch(() => {});
          }

          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);

          if (cached) return cached;

          const fallback = await caches.match("./");

          return fallback || new Response("Offline", { status: 503, statusText: "Offline" });
        }),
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
      caches.match(request).then((cached) => {
        if (cached) return cached;

        return fetch(request).then((response) => {
          if (response && response.ok && response.type === "basic") {
            void caches
              .open(SHELL_CACHE_NAME)
              .then((cache) => cacheStaticResponse(cache, request, response))
              .catch(() => {});
          }

          return response;
        });
      }),
    );

    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(SHELL_CACHE_NAME).then((cache) => cache.put(request, copy));
          }

          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    }),
  );
});
