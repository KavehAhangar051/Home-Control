/**
 * @file lib/gpuDisplay.ts
 * @description Tracks devicePixelRatio changes and aligns CSS coordinates to physical pixels.
 */

export type GpuRenderBackend = "webgl2" | "webgl" | "compositor";

export type DisplayColorGamut = "rec2020" | "p3" | "srgb";

export type DisplayDynamicRange = "high" | "standard";

let cachedDpr = 1;
const dprListeners = new Set<(dpr: number) => void>();

/** Subscribes to live native display DPR changes (e.g. moving window between 1080p and 4K displays). */
export function subscribeDisplayDpr(listener: (dpr: number) => void): () => void {
  dprListeners.add(listener);

  return () => {
    dprListeners.delete(listener);
  };
}

/** Broadcasts the refreshed native display DPR to all mounted GPU/Canvas surfaces. */
export function notifyDisplayDprChange(): number {
  const nextDpr = getDisplayDpr();

  for (const listener of dprListeners) {
    listener(nextDpr);
  }

  return nextDpr;
}

/** Reads and caches the active display `devicePixelRatio` safely in SSR or browser contexts. */
export function getDisplayDpr(): number {
  if (typeof window === "undefined") return 1;
  const raw = window.devicePixelRatio;
  cachedDpr = Number.isFinite(raw) && raw > 0 ? Math.min(4, raw) : 1;

  return cachedDpr;
}

/**
 * Aligns a CSS pixel coordinate to the nearest physical device pixel (`1 / dpr`).
 * Prevents integer-pixel micro-judder at 120Hz+ and keeps thin borders/text razor-sharp
 * across 1920x1080 (1x), 2x Retina, and 3x HiDPI displays.
 */
export function snapToDevicePixel(value: number, dpr = cachedDpr): number {
  const safeDpr = dpr > 0 ? dpr : 1;

  return Math.round(value * safeDpr) / safeDpr;
}

