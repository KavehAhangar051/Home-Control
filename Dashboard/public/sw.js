const SW_VERSION = "home-control-pwa-v6";
const SHELL_CACHE_NAME = `${SW_VERSION}-shell`;
const PAGE_CACHE_NAME = `${SW_VERSION}-pages`;
const FONT_CACHE_NAME = `${SW_VERSION}-fonts`;
const CACHE_PREFIX = "home-control-pwa-";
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
  const matchingKeys = keys.filter(shouldKeep);
  const excessCount = matchingKeys.length - maxEntries;

  if (excessCount > 0) {
    await Promise.all(matchingKeys.slice(0, excessCount).map((key) => cache.delete(key)));
  }
}

async function cacheResponse(cache, request, response, maxEntries, shouldKeep) {
  try {
    await cache.put(request, response.clone());
    await trimCache(cache, maxEntries, shouldKeep);
  } catch {
    // Delivery must continue even when browser storage is unavailable or full.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE_NAME).then(async (cache) => {
      const shellUrl = new URL("./", self.registration.scope);
      const shellRequest = new Request(shellUrl, { cache: "reload" });
      const shellResponse = await fetch(shellRequest);
      if (!shellResponse.ok) throw new Error("The new application shell could not be downloaded.");

      const html = await shellResponse.clone().text();
      await cache.put(shellRequest, shellResponse);

      // Stage referenced Next.js chunks and styles before activation. Skip
      // legacy `nomodule` polyfill scripts that modern browsers never execute.
      // Tags are inspected one at a time; the HTML is never rewritten, so no
      // multi-character replacement can leave markup behind.
      const referencedAssets = new Set();
      for (const tag of html.matchAll(/<[a-z][^>]*>/gi)) {
        const tagText = tag[0];
        if (/^<script\b/i.test(tagText) && /\bnomodule\b/i.test(tagText)) continue;

        for (const match of tagText.matchAll(/(?:src|href)=["']([^"']+)["']/gi)) {
          try {
            const assetUrl = new URL(match[1], self.registration.scope);
            if (
              assetUrl.origin === self.location.origin &&
              assetUrl.pathname.startsWith(new URL(self.registration.scope).pathname) &&
              (assetUrl.pathname.includes("/_next/static/") ||
                assetUrl.pathname.includes("/Fonts/"))
            ) {
              referencedAssets.add(assetUrl.href);
            }
          } catch {
            // Ignore malformed and external references.
          }
        }
      }

      await Promise.all(
        [...referencedAssets].map(async (url) => {
          // Reuse the browser HTTP cache during SW installation instead of
          // downloading already-loaded chunks and fonts a second time.
          const request = new Request(url, { cache: "default" });
          const response = await fetch(request);
          if (!response.ok) throw new Error(`A required application asset failed: ${url}`);
          await cache.put(request, response);
        }),
      );

      await Promise.all(
        PRECACHE_PATHS.slice(1).map(async (path) => {
          const request = new Request(new URL(path, self.registration.scope), { cache: "reload" });
          try {
            const response = await fetch(request);
            if (response.ok) await cache.put(request, response);
          } catch {
            // Optional manifest icons must not block an otherwise valid update.
          }
        }),
      );
    }),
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
                (key.startsWith(CACHE_PREFIX) && !key.startsWith(SW_VERSION)) ||
                key.startsWith("home-control-shell-") ||
                key.startsWith("home-control-pages-") ||
                key.startsWith("home-control-fonts-"),
          )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.origin !== self.location.origin) return;

  const source = event.source;
  if (!source || !("url" in source) || typeof source.url !== "string") return;
  try {
    const sourceUrl = new URL(source.url);
    const scopeUrl = new URL(self.registration.scope);
    const scopePath = scopeUrl.pathname.endsWith("/") ? scopeUrl.pathname : scopeUrl.pathname + "/";
    const insideScope = sourceUrl.pathname === scopeUrl.pathname || sourceUrl.pathname.startsWith(scopePath);
    if (sourceUrl.origin !== scopeUrl.origin || !insideScope) return;
  } catch {
    return;
  }

  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (event.data?.type === "GET_VERSION") {
    event.ports?.[0]?.postMessage({ version: SW_VERSION });
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (
            response.ok &&
            response.type === "basic" &&
            response.headers.get("content-type")?.includes("text/html")
          ) {
            const cache = await caches.open(PAGE_CACHE_NAME);
            await cacheResponse(cache, request, response, MAX_CACHED_PAGES);
          }
          return response;
        } catch {
          const pageCache = await caches.open(PAGE_CACHE_NAME);
          const cachedPage = await pageCache.match(request);
          if (cachedPage) return cachedPage;

          const shellCache = await caches.open(SHELL_CACHE_NAME);
          const fallback = await shellCache.match(new URL("./", self.registration.scope).href);
          return fallback || new Response("Offline", { status: 503, statusText: "Offline" });
        }
      })(),
    );
    return;
  }

  if (isFontRequest(request, url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(FONT_CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          await cacheResponse(cache, request, response, MAX_CACHED_FONTS);
        }
        return response;
      })(),
    );
    return;
  }

  if (isCacheableStaticPath(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          await cacheResponse(
            cache,
            request,
            response,
            MAX_CACHED_STATIC_ASSETS,
            (key) => {
              const pathname = new URL(key.url).pathname;
              return isCacheableStaticPath(pathname) && !PRECACHE_PATHNAMES.has(pathname);
            },
          );
        }
        return response;
      })(),
    );
  }
});

// Dynamic API, MQTT, WebSocket and cross-origin traffic deliberately bypass CacheStorage.


self.addEventListener("push", (event) => {
  if (!event.data) return;

  event.waitUntil((async () => {
    let payload;
    try {
      payload = event.data.json();
    } catch {
      return;
    }

    const title = typeof payload?.title === "string" ? payload.title.trim().slice(0, 80) : "";
    const body = typeof payload?.body === "string" ? payload.body.trim().slice(0, 200) : "";
    if (!title || !body) return;

    const notification = {
      title,
      body,
      tone: ["success", "warning", "error"].includes(payload.tone) ? payload.tone : "info",
      source: typeof payload.source === "string" ? payload.source.slice(0, 80) : "",
    };
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const visibleWindows = windows.filter((client) => client.visibilityState === "visible");

    for (const client of windows) {
      client.postMessage({
        type: "HOME_CONTROL_PUSH_NOTIFICATION",
        notification,
      });
    }

    if (visibleWindows.length > 0) return;

    const appUrl = new URL("./", self.registration.scope);
    await self.registration.showNotification(title, {
      body,
      icon: new URL("./icons/pwa-192x192.png", self.registration.scope).href,
      badge: new URL("./icons/pwa-192x192.png", self.registration.scope).href,
      dir: "rtl",
      lang: "fa",
      tag: notification.source ? `home-control-${notification.source}` : undefined,
      data: { url: appUrl.href, notification },
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const scopeUrl = new URL("./", self.registration.scope);
  const requestedUrl = event.notification.data?.url;
  let targetUrl = scopeUrl.href;

  if (typeof requestedUrl === "string") {
    try {
      const candidate = new URL(requestedUrl, scopeUrl);
      if (candidate.origin === self.location.origin && candidate.pathname.startsWith(scopeUrl.pathname)) {
        targetUrl = candidate.href;
      }
    } catch {
      // Fall back to the registered Dashboard scope.
    }
  }

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(scopeUrl.origin + scopeUrl.pathname) && "focus" in client) {
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow(targetUrl);
  })());
});
