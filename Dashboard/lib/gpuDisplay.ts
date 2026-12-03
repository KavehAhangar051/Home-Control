/**
 * @file lib/gpuDisplay.ts
 * @description Native display resolution, devicePixelRatio (DPR), refresh-rate cadence probe,
 * and WebGL2 VRAM 3D LUT capability helpers. Runs a short one-shot rAF probe on mount/resize
 * (zero idle polling) so compositor transforms align 1:1 with physical display pixels at
 * 60Hz, 90Hz, 120Hz, 144Hz, 165Hz, 240Hz, or 360Hz.
 */

export type GpuRenderBackend = "webgl2" | "webgl" | "compositor";

export type DisplayColorGamut = "rec2020" | "p3" | "srgb";

export type DisplayDynamicRange = "high" | "standard";

const STANDARD_REFRESH_RATES = [60, 75, 90, 120, 144, 165, 180, 240, 360] as const;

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

export interface GpuVramCapability {
  backend: GpuRenderBackend;
  maxTextureSize: number;
  max3dTextureSize: number;
}

let cachedBackendCapability: GpuVramCapability | null = null;

/** Snaps a raw measured Hz frequency to the closest standard display refresh rate. */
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

/** Detects display color gamut (`rec2020`, `p3`, `srgb`) via standard CSS Media Queries Level 4. */
/** Detects HDR display capability (`high` vs `standard`) via CSS Media Queries Level 5. */
/** Reads the current native logical + physical display resolution snapshot. */
