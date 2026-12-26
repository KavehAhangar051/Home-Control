/**
 * Dashboard "pixel" font plumbing.
 *
 * The pixel theme renders Latin text (labels, digits, icons) in a crisp retro
 * bitmap face while Persian glyphs fall back to the selected dashboard font.
 * The face ships inside the app (`public/Fonts/Pixel/`) and is registered via
 * the FontFace API — no external font host is contacted.
 */

import { createTimeoutSignal } from "@/lib/resilience";

const PIXEL_FONT_FETCH_TIMEOUT_MS = 10_000;

export const PIXEL_FONT_FAMILY = "dashboard-pixel";
const PIXEL_FONT_PATH = "/Fonts/Pixel/PressStart2P.woff2";

const PIXEL_FONT_CACHE_NAME = "dashboard-pixel-font-v1";

let pixelFontLoaded = false;
let pendingPixelFontLoad: Promise<boolean> | null = null;

/**
 * Resolves a `public/` asset path against the deployed base path. GitHub Pages
 * serves the dashboard under `/Home-Control-Dashboard`, where a root-absolute
 * `/Fonts/...` URL would otherwise 404.
 */
function resolvePixelFontAssetUrl(path: string): string {
  if (typeof document === "undefined") return path;

  try {
    const basePath = new URL("./", document.baseURI).pathname.replace(/\/+$/, "");

    return `${basePath}${path}`;
  } catch {
    return path;
  }
}

/** Opens the per-origin font cache; unavailable sessions load without reuse. */
function getPixelFontCache(): Promise<Cache | null> {
  if (typeof caches === "undefined") return Promise.resolve(null);

  return caches.open(PIXEL_FONT_CACHE_NAME).catch(() => null);
}

async function readPixelFontBytes(url: string): Promise<ArrayBuffer> {
  const cache = await getPixelFontCache();
  const cached = cache ? await cache.match(url).catch(() => undefined) : undefined;

  if (cached) return cached.arrayBuffer();

  const { signal, cleanup } = createTimeoutSignal(PIXEL_FONT_FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, { signal });

    if (!response.ok) throw new Error(`Unable to load pixel font asset: ${url}`);

    const bytes = await response.arrayBuffer();

    if (cache) {
      await cache
        .put(url, new Response(bytes.slice(0), { headers: { "content-type": "font/woff2" } }))
        .catch(() => undefined);
    }

    return bytes;
  } finally {
    cleanup();
  }
}

/**
 * Registers the pixel face once. Resolves to `false` (never rejects) so the
 * dashboard can keep working in fallback fonts when FontFace is unavailable.
 */
export function ensureDashboardPixelFont(): Promise<boolean> {
  if (typeof document === "undefined") return Promise.resolve(false);

  if (typeof FontFace === "undefined" || !document.fonts) return Promise.resolve(false);

  if (pixelFontLoaded) return Promise.resolve(true);

  if (pendingPixelFontLoad) return pendingPixelFontLoad;

  pendingPixelFontLoad = (async () => {
    try {
      const url = resolvePixelFontAssetUrl(PIXEL_FONT_PATH);
      const bytes = await readPixelFontBytes(url);

      const face = new FontFace(PIXEL_FONT_FAMILY, bytes, {
        weight: "400",
        style: "normal",
        display: "swap",
      });

      await face.load();
      document.fonts.add(face);
      pixelFontLoaded = true;

      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    pendingPixelFontLoad = null;
  });

  return pendingPixelFontLoad;
}
