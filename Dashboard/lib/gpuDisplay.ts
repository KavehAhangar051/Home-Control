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

export interface GpuDisplayProfile {
  dpr: number;
  logicalWidth: number;
  logicalHeight: number;
  physicalWidth: number;
  physicalHeight: number;
  screenPhysicalWidth: number;
  screenPhysicalHeight: number;
  refreshRateHz: number;
  backend: GpuRenderBackend;
  hasWebGpu: boolean;
  colorGamut: DisplayColorGamut;
  dynamicRange: DisplayDynamicRange;
  maxTextureSize: number;
  max3dTextureSize: number;
}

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
function snapRefreshRateHz(rawHz: number): number {
  if (!Number.isFinite(rawHz) || rawHz <= 0) return 60;

  let closest: number = STANDARD_REFRESH_RATES[0];
  let bestDiff = Math.abs(rawHz - closest);

  for (let i = 1; i < STANDARD_REFRESH_RATES.length; i++) {
    const candidate = STANDARD_REFRESH_RATES[i];
    const diff = Math.abs(rawHz - candidate);

    if (diff < bestDiff) {
      bestDiff = diff;
      closest = candidate;
    }
  }

  return closest;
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

/**
 * Probes WebGL2 / WebGL VRAM texture limits once and immediately releases the probe context
 * so the dashboard never wastes persistent WebGL context slots.
 */
function probeGpuVramCapability(): GpuVramCapability {
  if (cachedBackendCapability) return cachedBackendCapability;

  if (typeof document === "undefined") {
    return { backend: "compositor", maxTextureSize: 0, max3dTextureSize: 0 };
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;

    const gl2 = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "default",
      preserveDrawingBuffer: false,
    });

    if (gl2) {
      const maxTextureSize = Number(gl2.getParameter(gl2.MAX_TEXTURE_SIZE)) || 0;
      const max3dTextureSize = Number(gl2.getParameter(gl2.MAX_3D_TEXTURE_SIZE)) || 0;
      gl2.getExtension("WEBGL_lose_context")?.loseContext();
      cachedBackendCapability = { backend: "webgl2", maxTextureSize, max3dTextureSize };

      return cachedBackendCapability;
    }

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      powerPreference: "default",
    });

    if (gl) {
      const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      cachedBackendCapability = { backend: "webgl", maxTextureSize, max3dTextureSize: 0 };

      return cachedBackendCapability;
    }
  } catch {
    // Fallback cleanly to standard GPU compositor backend in restricted WebViews.
  }

  cachedBackendCapability = { backend: "compositor", maxTextureSize: 0, max3dTextureSize: 0 };

  return cachedBackendCapability;
}

/** Detects display color gamut (`rec2020`, `p3`, `srgb`) via standard CSS Media Queries Level 4. */
function detectDisplayColorGamut(): DisplayColorGamut {
  if (typeof window === "undefined" || !window.matchMedia) {
    return "srgb";
  }

  if (window.matchMedia("(color-gamut: rec2020)").matches) return "rec2020";

  if (window.matchMedia("(color-gamut: p3)").matches) return "p3";

  return "srgb";
}

/** Detects HDR display capability (`high` vs `standard`) via CSS Media Queries Level 5. */
function detectDisplayDynamicRange(): DisplayDynamicRange {
  if (typeof window === "undefined" || !window.matchMedia) {
    return "standard";
  }

  return window.matchMedia("(dynamic-range: high)").matches ? "high" : "standard";
}

/** Reads the current native logical + physical display resolution snapshot. */
