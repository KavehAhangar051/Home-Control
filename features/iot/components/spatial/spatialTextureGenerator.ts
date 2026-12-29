export const SPATIAL_CONTACT_SHADOW_SIZE = 256;
export const SPATIAL_MICRO_GRAIN_SIZE = 128;

export interface SpatialTextureBitmapsResult {
  kind: "bitmaps";
  contactShadow: ImageBitmap;
  microRoughness: ImageBitmap;
  anodizedBump: ImageBitmap;
}

export interface SpatialTexturePixelsResult {
  kind: "pixels";
  shadowSize: number;
  shadowRgba: Uint8ClampedArray;
  grainSize: number;
  roughnessRgba: Uint8ClampedArray;
  bumpRgba: Uint8ClampedArray;
}

export type SpatialGeneratedTextures = SpatialTextureBitmapsResult | SpatialTexturePixelsResult;

interface ShadowDrawContext {
  clearRect: (x: number, y: number, w: number, h: number) => void;
  beginPath: () => void;
  moveTo: (x: number, y: number) => void;
  lineTo: (x: number, y: number) => void;
  quadraticCurveTo: (cpx: number, cpy: number, x: number, y: number) => void;
  closePath: () => void;
  fill: () => void;
  fillStyle: string | CanvasGradient | CanvasPattern;
}

/**
 * Draws the multi-shell rounded-rectangle ambient occlusion contact shadow
 * onto either a main-thread Canvas2D or worker OffscreenCanvas2D context.
 */
export function paintRoundedContactShadow(
  ctx: ShadowDrawContext,
  size = SPATIAL_CONTACT_SHADOW_SIZE,
): void {
  ctx.clearRect(0, 0, size, size);

  const drawRounded = (inset: number, radius: number, alpha: number) => {
    const x = inset;
    const y = inset;
    const w = size - inset * 2;
    const h = size - inset * 2;
    const r = Math.min(radius, w * 0.4, h * 0.4);

    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();

    ctx.fillStyle = `rgba(0, 0, 0, ${alpha.toFixed(4)})`;
    ctx.fill();
  };

  // Multi-shell Gaussian-like falloff from outer penumbra to tight core occlusion
  const layers = 18;

  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const inset = 6 + t * 34;
    const radius = 38 - t * 14;
    const alpha = 0.018 + t * t * 0.055;
    drawRounded(inset, radius, alpha);
  }
}

/**
 * Generates deterministic bead-blasted / brushed anodized aluminum RGBA pixel data
 * into a flat `Uint8ClampedArray` suitable for worker transfer or Canvas `ImageData`.
 */
export function fillMicroGrainRgba(
  size: number,
  base: number,
  variance: number,
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(size * size * 4);
  const halfVariance = variance * 0.5;
  let seed = base * 997 + 1337;

  for (let y = 0; y < size; y++) {
    // Subtle horizontal brushed-metal streak component mixed with fine bead-blast noise
    seed = (seed * 16807) % 2147483647;
    const rowBias = ((seed % 11) - 5) * 0.6;
    const rowBase = base + rowBias;
    const rowOffset = y * size * 4;

    for (let x = 0; x < size; x++) {
      seed = (seed * 16807) % 2147483647;
      const noise = (seed % variance) - halfVariance;
      const raw = Math.round(rowBase + noise);
      const v = raw < 0 ? 0 : Math.min(raw, 255);
      const idx = rowOffset + x * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }

  return data;
}

function renderContactShadowRgbaCpu(size = SPATIAL_CONTACT_SHADOW_SIZE): Uint8ClampedArray {
  const data = new Uint8ClampedArray(size * size * 4);
  const layers = 18;

  for (let layer = 0; layer < layers; layer++) {
    const t = layer / (layers - 1);
    const inset = 6 + t * 34;
    const w = size - inset * 2;
    const h = size - inset * 2;
    const r = Math.min(38 - t * 14, w * 0.4, h * 0.4);
    const alpha = 0.018 + t * t * 0.055;
    const left = inset;
    const top = inset;
    const right = inset + w;
    const bottom = inset + h;
    const rSq = r * r;

    const yMin = Math.max(0, Math.floor(top));
    const yMax = Math.min(size - 1, Math.ceil(bottom));
    const xMin = Math.max(0, Math.floor(left));
    const xMax = Math.min(size - 1, Math.ceil(right));

    for (let py = yMin; py <= yMax; py++) {
      const cy = py + 0.5;
      const dyCorner = cy < top + r ? top + r - cy : cy > bottom - r ? cy - (bottom - r) : 0;

      for (let px = xMin; px <= xMax; px++) {
        const cx = px + 0.5;
        const dxCorner = cx < left + r ? left + r - cx : cx > right - r ? cx - (right - r) : 0;

        if (dxCorner > 0 && dyCorner > 0 && dxCorner * dxCorner + dyCorner * dyCorner > rSq) {
          continue;
        }

        const idx = (py * size + px) * 4 + 3;
        const prevA = data[idx]! / 255;
        const nextA = alpha + prevA * (1 - alpha);
        data[idx] = Math.min(255, Math.round(nextA * 255));
      }
    }
  }

  return data;
}

/**
 * Generates all 3 procedural PBR & contact shadow textures inside the current
 * execution context (preferring zero-copy `ImageBitmap` via `OffscreenCanvas` inside Workers).
 */
export async function generateSpatialNodeTextures(): Promise<SpatialGeneratedTextures> {
  const roughnessRgba = fillMicroGrainRgba(SPATIAL_MICRO_GRAIN_SIZE, 196, 32);
  const bumpRgba = fillMicroGrainRgba(SPATIAL_MICRO_GRAIN_SIZE, 128, 46);

  if (
    globalThis.OffscreenCanvas !== undefined &&
    globalThis.createImageBitmap !== undefined &&
    globalThis.ImageData !== undefined
  ) {
    try {
      const shadowCanvas = new OffscreenCanvas(
        SPATIAL_CONTACT_SHADOW_SIZE,
        SPATIAL_CONTACT_SHADOW_SIZE,
      );

      const shadowCtx = shadowCanvas.getContext("2d");

      if (shadowCtx) {
        paintRoundedContactShadow(shadowCtx, SPATIAL_CONTACT_SHADOW_SIZE);
        const contactShadow = shadowCanvas.transferToImageBitmap();

        const roughnessCopy = new Uint8ClampedArray(roughnessRgba);
        const bumpCopy = new Uint8ClampedArray(bumpRgba);

        const [microRoughness, anodizedBump] = await Promise.all([
          createImageBitmap(
            new ImageData(roughnessCopy, SPATIAL_MICRO_GRAIN_SIZE, SPATIAL_MICRO_GRAIN_SIZE),
          ),
          createImageBitmap(
            new ImageData(bumpCopy, SPATIAL_MICRO_GRAIN_SIZE, SPATIAL_MICRO_GRAIN_SIZE),
          ),
        ]);

        return {
          kind: "bitmaps",
          contactShadow,
          microRoughness,
          anodizedBump,
        };
      }
    } catch {
      // Fall through to transferable RGBA buffers when OffscreenCanvas 2D or ImageBitmap fails.
    }
  }

  return {
    kind: "pixels",
    shadowSize: SPATIAL_CONTACT_SHADOW_SIZE,
    shadowRgba: renderContactShadowRgbaCpu(SPATIAL_CONTACT_SHADOW_SIZE),
    grainSize: SPATIAL_MICRO_GRAIN_SIZE,
    roughnessRgba,
    bumpRgba,
  };
}
