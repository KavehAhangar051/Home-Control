/**
 * @file lib/gpuLut.ts
 * @description Precomputed typed-array Lookup Tables (LUTs) that replace repetitive CPU math
 * (gamma pow, hex formatting, palette ramps, hue-to-RGB, Gaussian slider wave crests,
 * frame-rate-independent exponential decay, cubic easing, and cubic Bezier Bernstein basis)
 * with O(1) table lookups across 60Hz–360Hz displays.
 */

export interface ThemeSurfacePalette {
  readonly deepest: string;
  readonly bg: string;
  readonly card: string;
  readonly cardSolid: string;
  readonly cardHover: string;
  readonly border: string;
}

export interface CubicBezierCurve {
  startX: number;
  startY: number;
  control1X: number;
  control1Y: number;
  control2X: number;
  control2Y: number;
  endX: number;
  endY: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface RgbChannels {
  r: number;
  g: number;
  b: number;
}

// ---------------------------------------------------------------------------
// 1. Hex Byte LUT (0..255 -> "00".."ff")
// ---------------------------------------------------------------------------

const HEX_BYTE_LUT: readonly string[] = Array.from({ length: 256 }, (_, i) =>
  i < 16 ? `0${i.toString(16)}` : i.toString(16),
);

/** O(1) clamped byte-to-2-digit-hex lookup without per-call string padding or radix math. */
export function byteToHex(value: number): string {
  const idx = value <= 0 ? 0 : value >= 255 ? 255 : Math.round(value);

  return HEX_BYTE_LUT[idx];
}

// ---------------------------------------------------------------------------
// 2. WCAG 2.1 sRGB -> Linear Luminance LUT (eliminates Math.pow(..., 2.4))
// ---------------------------------------------------------------------------

const SRGB_TO_LINEAR_LUT: Float32Array = (() => {
  const table = new Float32Array(256);

  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    table[i] = c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }

  return table;
})();

/** Computes WCAG 2.1 relative luminance from 8-bit RGB channels using the sRGB gamma LUT. */
export function lookupRelativeLuminance(r: number, g: number, b: number): number {
  const ri = r <= 0 ? 0 : r >= 255 ? 255 : r | 0;
  const gi = g <= 0 ? 0 : g >= 255 ? 255 : g | 0;
  const bi = b <= 0 ? 0 : b >= 255 ? 255 : b | 0;

  return (
    0.2126 * SRGB_TO_LINEAR_LUT[ri] +
    0.7152 * SRGB_TO_LINEAR_LUT[gi] +
    0.0722 * SRGB_TO_LINEAR_LUT[bi]
  );
}

// ---------------------------------------------------------------------------
// 3. Dark & Light Surface Palette LUTs (0..100 darkness / whiteness steps)
// ---------------------------------------------------------------------------

function buildDarkPaletteEntry(blackness: number): ThemeSurfacePalette {
  const t = (100 - blackness) / 100;
  const bgVal = Math.round(8 + t * 40);
  const deepestVal = Math.max(6, bgVal - 5);
  const cardVal = bgVal + 5;
  const hoverVal = bgVal + 15;
  const borderVal = bgVal + 19;

  const deepest = `#${HEX_BYTE_LUT[deepestVal]}${HEX_BYTE_LUT[deepestVal]}${HEX_BYTE_LUT[deepestVal + 1]}`;
  const bg = `#${HEX_BYTE_LUT[bgVal]}${HEX_BYTE_LUT[bgVal]}${HEX_BYTE_LUT[bgVal + 1]}`;
  const cardSolid = `#${HEX_BYTE_LUT[cardVal]}${HEX_BYTE_LUT[cardVal]}${HEX_BYTE_LUT[cardVal + 2]}`;
  const cardHover = `#${HEX_BYTE_LUT[hoverVal]}${HEX_BYTE_LUT[hoverVal]}${HEX_BYTE_LUT[hoverVal + 2]}`;
  const border = `#${HEX_BYTE_LUT[borderVal]}${HEX_BYTE_LUT[borderVal]}${HEX_BYTE_LUT[borderVal + 3]}`;

  return { deepest, bg, card: cardSolid, cardSolid, cardHover, border };
}

function buildLightPaletteEntry(whiteness: number): ThemeSurfacePalette {
  const t = whiteness / 100;
  const r = Math.round(222 + t * 31);
  const g = Math.round(222 + t * 31);
  const b = Math.round(226 + t * 29);

  const deepestR = Math.max(210, r - 8);
  const deepestG = Math.max(210, g - 8);
  const deepestB = Math.max(214, b - 6);

  const cardVal = Math.min(255, Math.round(236 + t * 19));
  const hoverR = Math.max(208, r - 10);
  const hoverG = Math.max(208, g - 10);
  const hoverB = Math.max(212, b - 8);

  const borderR = Math.max(188, r - 26);
  const borderG = Math.max(188, g - 26);
  const borderB = Math.max(194, b - 24);

  const cardByte = HEX_BYTE_LUT[cardVal];
  const deepest = `#${HEX_BYTE_LUT[deepestR]}${HEX_BYTE_LUT[deepestG]}${HEX_BYTE_LUT[deepestB]}`;
  const bg = `#${HEX_BYTE_LUT[r]}${HEX_BYTE_LUT[g]}${HEX_BYTE_LUT[b]}`;
  const card = `#${cardByte}${cardByte}${cardByte}`;
  const cardHover = `#${HEX_BYTE_LUT[hoverR]}${HEX_BYTE_LUT[hoverG]}${HEX_BYTE_LUT[hoverB]}`;
  const border = `#${HEX_BYTE_LUT[borderR]}${HEX_BYTE_LUT[borderG]}${HEX_BYTE_LUT[borderB]}`;

  return { deepest, bg, card, cardSolid: card, cardHover, border };
}

const DARK_PALETTE_LUT: readonly ThemeSurfacePalette[] = Array.from({ length: 101 }, (_, i) =>
  buildDarkPaletteEntry(i),
);

const LIGHT_PALETTE_LUT: readonly ThemeSurfacePalette[] = Array.from({ length: 101 }, (_, i) =>
  buildLightPaletteEntry(i),
);

/** O(1) dark surface palette lookup for blackness in 0..100. */
export function lookupDarkPalette(blackness = 70): ThemeSurfacePalette {
  const idx = blackness <= 0 ? 0 : blackness >= 100 ? 100 : Math.round(blackness);

  return DARK_PALETTE_LUT[idx];
}

/** O(1) light surface palette lookup for whiteness in 0..100. */
export function lookupLightPalette(whiteness = 70): ThemeSurfacePalette {
  const idx = whiteness <= 0 ? 0 : whiteness >= 100 ? 100 : Math.round(whiteness);

  return LIGHT_PALETTE_LUT[idx];
}

// ---------------------------------------------------------------------------
// 4. Hue -> Pure RGB Sector LUT (361 degrees x 3 normalized channels)
// ---------------------------------------------------------------------------

const HUE_RGB_LUT: Float32Array = (() => {
  const table = new Float32Array(361 * 3);

  for (let deg = 0; deg <= 360; deg++) {
    const sector = (deg % 360) / 60;

    const f = (n: number) => {
      const k = (n + sector) % 6;

      return 1 - Math.max(0, Math.min(k, 4 - k, 1));
    };

    const offset = deg * 3;
    table[offset] = f(5);
    table[offset + 1] = f(3);
    table[offset + 2] = f(1);
  }

  return table;
})();

/** Fast LUT-backed HSV -> 8-bit RGB conversion avoiding per-frame modulo/branching. */
export function lookupHsvToRgb(h: number, s: number, v: number): RgbChannels {
  const wrapped = ((h % 360) + 360) % 360;
  const lo = wrapped | 0;
  const hi = lo < 360 ? lo + 1 : 0;
  const frac = wrapped - lo;

  const loIdx = lo * 3;
  const hiIdx = hi * 3;

  const hr = HUE_RGB_LUT[loIdx] + (HUE_RGB_LUT[hiIdx] - HUE_RGB_LUT[loIdx]) * frac;
  const hg = HUE_RGB_LUT[loIdx + 1] + (HUE_RGB_LUT[hiIdx + 1] - HUE_RGB_LUT[loIdx + 1]) * frac;
  const hb = HUE_RGB_LUT[loIdx + 2] + (HUE_RGB_LUT[hiIdx + 2] - HUE_RGB_LUT[loIdx + 2]) * frac;

  const sat = s / 100;
  const val255 = (v / 100) * 255;

  return {
    r: Math.round(val255 * (1 - sat + sat * hr)),
    g: Math.round(val255 * (1 - sat + sat * hg)),
    b: Math.round(val255 * (1 - sat + sat * hb)),
  };
}

// ---------------------------------------------------------------------------
// 5. WaveSlider Gaussian Bell Crest LUT (spread = 2.6 bars)
// ---------------------------------------------------------------------------

const WAVE_SPREAD = 2.6;
const WAVE_MAX_DISTANCE = 12;
const WAVE_LUT_STEPS = 240; // 0.05-bar resolution
const WAVE_INV_STEP = WAVE_LUT_STEPS / WAVE_MAX_DISTANCE;

const WAVE_CREST_LUT: Float32Array = (() => {
  const table = new Float32Array(WAVE_LUT_STEPS + 1);
  const denom = 2 * WAVE_SPREAD * WAVE_SPREAD;

  for (let i = 0; i <= WAVE_LUT_STEPS; i++) {
    const d = i / WAVE_INV_STEP;
    table[i] = Math.exp(-(d * d) / denom);
  }

  return table;
})();

/** O(1) Gaussian bell lookup with linear interpolation for WaveSlider bars. */
export function lookupWaveCrest(distance: number): number {
  const d = distance < 0 ? -distance : distance;

  if (d >= WAVE_MAX_DISTANCE) return 0;

  const scaled = d * WAVE_INV_STEP;
  const idx = scaled | 0;

  if (idx >= WAVE_LUT_STEPS) return WAVE_CREST_LUT[WAVE_LUT_STEPS];

  const frac = scaled - idx;

  return WAVE_CREST_LUT[idx] + (WAVE_CREST_LUT[idx + 1] - WAVE_CREST_LUT[idx]) * frac;
}

// ---------------------------------------------------------------------------
// 6. Easing & Frame-Delta Physics LUTs (60Hz / 90Hz / 120Hz / 144Hz / 240Hz+)
// ---------------------------------------------------------------------------

const EASE_LUT_STEPS = 256;

const EASE_OUT_CUBIC_LUT: Float32Array = (() => {
  const table = new Float32Array(EASE_LUT_STEPS + 1);

  for (let i = 0; i <= EASE_LUT_STEPS; i++) {
    const inv = 1 - i / EASE_LUT_STEPS;
    table[i] = 1 - inv * inv * inv;
  }

  return table;
})();

/** O(1) easeOutCubic lookup with linear interpolation for sub-frame 120Hz–360Hz precision. */
export function lookupEaseOutCubic(progress: number): number {
  if (progress <= 0) return 0;

  if (progress >= 1) return 1;

  const scaled = progress * EASE_LUT_STEPS;
  const idx = scaled | 0;
  const frac = scaled - idx;

  return EASE_OUT_CUBIC_LUT[idx] + (EASE_OUT_CUBIC_LUT[idx + 1] - EASE_OUT_CUBIC_LUT[idx]) * frac;
}

const DT_MAX_MS = 64;
const DT_LUT_STEPS = 256; // 0.25ms resolution (accurate up to 4000Hz)
const DT_INV_STEP = DT_LUT_STEPS / DT_MAX_MS;
const INERTIA_FRICTION_PER_60HZ_FRAME = 0.915;
const CURSOR_LERP_PER_60HZ_FRAME = 0.26;

const ZOOM_ALPHA_LUT: Float32Array = (() => {
  const table = new Float32Array(DT_LUT_STEPS + 1);

  for (let i = 0; i <= DT_LUT_STEPS; i++) {
    const dt = i / DT_INV_STEP;
    table[i] = 1 - 0.001 ** (dt / 170);
  }

  return table;
})();

const INERTIA_DECAY_LUT: Float32Array = (() => {
  const table = new Float32Array(DT_LUT_STEPS + 1);

  for (let i = 0; i <= DT_LUT_STEPS; i++) {
    const dt = i / DT_INV_STEP;
    table[i] = INERTIA_FRICTION_PER_60HZ_FRAME ** (dt / 16.6667);
  }

  return table;
})();

const CURSOR_LERP_LUT: Float32Array = (() => {
  const table = new Float32Array(DT_LUT_STEPS + 1);

  for (let i = 0; i <= DT_LUT_STEPS; i++) {
    const dt = i / DT_INV_STEP;
    table[i] = 1 - (1 - CURSOR_LERP_PER_60HZ_FRAME) ** (dt / 16.6667);
  }

  return table;
})();

function sampleDtTable(table: Float32Array, dtMs: number): number {
  if (dtMs <= 0) return table[0];

  if (dtMs >= DT_MAX_MS) return table[DT_LUT_STEPS];

  const scaled = dtMs * DT_INV_STEP;
  const idx = scaled | 0;
  const frac = scaled - idx;

  return table[idx] + (table[idx + 1] - table[idx]) * frac;
}

/** Frame-rate-independent focal zoom interpolation alpha via O(1) LUT. */
export function lookupZoomAlpha(dtMs: number): number {
  return sampleDtTable(ZOOM_ALPHA_LUT, dtMs);
}

/** Frame-rate-independent pan inertia velocity decay factor via O(1) LUT. */
export function lookupInertiaDecay(dtMs: number): number {
  return sampleDtTable(INERTIA_DECAY_LUT, dtMs);
}

/** Frame-rate-independent custom cursor kinematic LERP alpha via O(1) LUT. */
export function lookupCursorLerpAlpha(dtMs: number): number {
  return sampleDtTable(CURSOR_LERP_LUT, dtMs);
}

// ---------------------------------------------------------------------------
// 7. Cubic Bezier Bernstein Basis LUT & Equal-Arc-Length Resampler
// ---------------------------------------------------------------------------

const BEZIER_FINE_SAMPLES = 48;

/** Packed `[B0, B1, B2, B3]` Bernstein polynomial weights for `t = i / 48`. */
const BEZIER_SAMPLE_XS = new Float32Array(BEZIER_FINE_SAMPLES + 1);
const BEZIER_SAMPLE_YS = new Float32Array(BEZIER_FINE_SAMPLES + 1);
const BEZIER_SAMPLE_ARC_LENGTHS = new Float32Array(BEZIER_FINE_SAMPLES + 1);

const BEZIER_BASIS_LUT: Float32Array = (() => {
  const table = new Float32Array((BEZIER_FINE_SAMPLES + 1) * 4);

  for (let i = 0; i <= BEZIER_FINE_SAMPLES; i++) {
    const t = i / BEZIER_FINE_SAMPLES;
    const inv = 1 - t;
    const inv2 = inv * inv;
    const t2 = t * t;
    const offset = i * 4;

    table[offset] = inv2 * inv;
    table[offset + 1] = 3 * inv2 * t;
    table[offset + 2] = 3 * inv * t2;
    table[offset + 3] = t2 * t;
  }

  return table;
})();

/**
 * Samples a cubic Bezier curve into `outputSteps + 1` equal-arc-length points using
 * the precomputed Bernstein basis LUT so GPU-composited wire particles glide at constant speed.
 */
export function sampleEqualArcCubicBezier(
  curve: CubicBezierCurve,
  outputSteps = 24,
): readonly Point2D[] {
  const xs = new Float32Array(BEZIER_FINE_SAMPLES + 1);
  const ys = new Float32Array(BEZIER_FINE_SAMPLES + 1);
  const arcLengths = new Float32Array(BEZIER_FINE_SAMPLES + 1);

  for (let i = 0; i <= BEZIER_FINE_SAMPLES; i++) {
    const o = i * 4;
    const b0 = BEZIER_BASIS_LUT[o];
    const b1 = BEZIER_BASIS_LUT[o + 1];
    const b2 = BEZIER_BASIS_LUT[o + 2];
    const b3 = BEZIER_BASIS_LUT[o + 3];

    const px = b0 * curve.startX + b1 * curve.control1X + b2 * curve.control2X + b3 * curve.endX;
    const py = b0 * curve.startY + b1 * curve.control1Y + b2 * curve.control2Y + b3 * curve.endY;

    xs[i] = px;
    ys[i] = py;

    if (i > 0) {
      const dx = px - xs[i - 1];
      const dy = py - ys[i - 1];
      arcLengths[i] = arcLengths[i - 1] + Math.hypot(dx, dy);
    }
  }

  const totalLength = arcLengths[BEZIER_FINE_SAMPLES];
  const count = Math.max(2, outputSteps);
  const points: Point2D[] = [];
  points.length = count + 1;

  if (totalLength <= 0.001) {
    for (let k = 0; k <= count; k++) {
      points[k] = { x: curve.startX, y: curve.startY };
    }

    return points;
  }

  let fineCursor = 0;

  for (let k = 0; k <= count; k++) {
    const targetDist = (k / count) * totalLength;

    while (fineCursor < BEZIER_FINE_SAMPLES - 1 && arcLengths[fineCursor + 1] < targetDist) {
      fineCursor += 1;
    }

    const segStart = arcLengths[fineCursor];
    const segLen = arcLengths[fineCursor + 1] - segStart;
    const alpha = segLen > 0 ? (targetDist - segStart) / segLen : 0;

    points[k] = {
      x: Math.round((xs[fineCursor] + (xs[fineCursor + 1] - xs[fineCursor]) * alpha) * 100) / 100,
      y: Math.round((ys[fineCursor] + (ys[fineCursor + 1] - ys[fineCursor]) * alpha) * 100) / 100,
    };
  }

  return points;
}

/**
 * Samples a cubic Bezier curve into a caller-owned packed x/y buffer.
 * Shared scratch arrays avoid allocating three temporary LUTs and per-point objects
 * for each active wire. The function is synchronous and never retains the output.
 */
export function sampleEqualArcCubicBezierInto(
  curve: CubicBezierCurve,
  outputSteps: number,
  output: Float32Array,
): void {
  const count = Math.max(2, outputSteps);
  const requiredLength = (count + 1) * 2;

  if (output.length < requiredLength) {
    throw new RangeError(`Bezier output buffer requires at least ${requiredLength} values.`);
  }

  for (let i = 0; i <= BEZIER_FINE_SAMPLES; i++) {
    const offset = i * 4;
    const b0 = BEZIER_BASIS_LUT[offset];
    const b1 = BEZIER_BASIS_LUT[offset + 1];
    const b2 = BEZIER_BASIS_LUT[offset + 2];
    const b3 = BEZIER_BASIS_LUT[offset + 3];

    const px = b0 * curve.startX + b1 * curve.control1X + b2 * curve.control2X + b3 * curve.endX;
    const py = b0 * curve.startY + b1 * curve.control1Y + b2 * curve.control2Y + b3 * curve.endY;

    BEZIER_SAMPLE_XS[i] = px;
    BEZIER_SAMPLE_YS[i] = py;

    if (i > 0) {
      const dx = px - BEZIER_SAMPLE_XS[i - 1];
      const dy = py - BEZIER_SAMPLE_YS[i - 1];
      BEZIER_SAMPLE_ARC_LENGTHS[i] =
        BEZIER_SAMPLE_ARC_LENGTHS[i - 1] + Math.hypot(dx, dy);
    } else {
      BEZIER_SAMPLE_ARC_LENGTHS[i] = 0;
    }
  }

  const totalLength = BEZIER_SAMPLE_ARC_LENGTHS[BEZIER_FINE_SAMPLES];

  if (totalLength <= 0.001) {
    for (let index = 0; index <= count; index++) {
      const offset = index * 2;
      output[offset] = curve.startX;
      output[offset + 1] = curve.startY;
    }

    return;
  }

  let fineCursor = 0;

  for (let index = 0; index <= count; index++) {
    const targetDistance = (index / count) * totalLength;

    while (
      fineCursor < BEZIER_FINE_SAMPLES - 1 &&
      BEZIER_SAMPLE_ARC_LENGTHS[fineCursor + 1] < targetDistance
    ) {
      fineCursor += 1;
    }

    const segmentStart = BEZIER_SAMPLE_ARC_LENGTHS[fineCursor];

    const segmentLength =
      BEZIER_SAMPLE_ARC_LENGTHS[fineCursor + 1] - segmentStart;

    const alpha = segmentLength > 0 ? (targetDistance - segmentStart) / segmentLength : 0;
    const offset = index * 2;

    output[offset] =
      Math.round(
        (BEZIER_SAMPLE_XS[fineCursor] +
          (BEZIER_SAMPLE_XS[fineCursor + 1] - BEZIER_SAMPLE_XS[fineCursor]) * alpha) *
          100,
      ) / 100;
    output[offset + 1] =
      Math.round(
        (BEZIER_SAMPLE_YS[fineCursor] +
          (BEZIER_SAMPLE_YS[fineCursor + 1] - BEZIER_SAMPLE_YS[fineCursor]) * alpha) *
          100,
      ) / 100;
  }
}

// ---------------------------------------------------------------------------
// 8. Half-Wave Sine LUT (`sin(pi * t)`, t in [0, 1]) & Full-Circle Trig LUT
// ---------------------------------------------------------------------------

const SIN_PI_STEPS = 256;

/** Precomputed `sin(pi * t)` LUT for Dissolve grain arcs, shrink bells, and stream swells. */
const SIN_PI_LUT: Float32Array = (() => {
  const table = new Float32Array(SIN_PI_STEPS + 1);

  for (let i = 0; i <= SIN_PI_STEPS; i++) {
    table[i] = Math.sin((Math.PI * i) / SIN_PI_STEPS);
  }

  table[0] = 0;
  table[SIN_PI_STEPS] = 0;

  return table;
})();

/** O(1) interpolated `sin(pi * t)` lookup for `t in [0, 1]`. */
export function lookupSinPi(t: number): number {
  if (t <= 0 || t >= 1) return 0;

  const scaled = t * SIN_PI_STEPS;
  const idx = scaled | 0;
  const frac = scaled - idx;

  return SIN_PI_LUT[idx] + (SIN_PI_LUT[idx + 1] - SIN_PI_LUT[idx]) * frac;
}

const TRIG_STEPS = 1024;
const TWO_PI = Math.PI * 2;
const INV_TWO_PI = TRIG_STEPS / TWO_PI;

/** Packed `[sin, cos]` unit-circle LUT (1024 segments, ~0.35 deg step + linear interpolation). */
const TRIG_UNIT_LUT: Float32Array = (() => {
  const table = new Float32Array((TRIG_STEPS + 1) * 2);

  for (let i = 0; i <= TRIG_STEPS; i++) {
    const rad = (TWO_PI * i) / TRIG_STEPS;
    const o = i * 2;
    table[o] = Math.sin(rad);
    table[o + 1] = Math.cos(rad);
  }

  table[0] = 0;
  table[1] = 1;
  table[TRIG_STEPS * 2] = 0;
  table[TRIG_STEPS * 2 + 1] = 1;

  return table;
})();

/** O(1) interpolated `sin(radians)` lookup replacing hot-path `Math.sin`. */
export function lookupSin(radians: number): number {
  let norm = radians * INV_TWO_PI;
  norm -= Math.floor(norm / TRIG_STEPS) * TRIG_STEPS;

  const idx = norm | 0;
  const frac = norm - idx;
  const o = idx * 2;

  return TRIG_UNIT_LUT[o] + (TRIG_UNIT_LUT[o + 2] - TRIG_UNIT_LUT[o]) * frac;
}

/** O(1) interpolated `cos(radians)` lookup replacing hot-path `Math.cos`. */
export function lookupCos(radians: number): number {
  let norm = radians * INV_TWO_PI;
  norm -= Math.floor(norm / TRIG_STEPS) * TRIG_STEPS;

  const idx = norm | 0;
  const frac = norm - idx;
  const o = idx * 2 + 1;

  return TRIG_UNIT_LUT[o] + (TRIG_UNIT_LUT[o + 2] - TRIG_UNIT_LUT[o]) * frac;
}

// ---------------------------------------------------------------------------
// 9. RulerPicker Gaussian Wake LUT (sigma = 24px) & Momentum Decay LUT
// ---------------------------------------------------------------------------

const RULER_WAKE_SIGMA = 24;
const RULER_WAKE_MAX_DIST = 128;
const RULER_WAKE_STEPS = 256;
const RULER_WAKE_INV_STEP = RULER_WAKE_STEPS / RULER_WAKE_MAX_DIST;

/** Precomputed Gaussian graduation wake bell `exp(-d^2 / (2 * 24^2))` for RulerPicker. */
const RULER_WAKE_LUT: Float32Array = (() => {
  const table = new Float32Array(RULER_WAKE_STEPS + 1);
  const denom = 2 * RULER_WAKE_SIGMA * RULER_WAKE_SIGMA;

  for (let i = 0; i <= RULER_WAKE_STEPS; i++) {
    const d = i / RULER_WAKE_INV_STEP;
    table[i] = Math.exp(-(d * d) / denom);
  }

  return table;
})();

/** O(1) interpolated Gaussian wake lookup for RulerPicker graduation stretch near the needle. */
export function lookupRulerWake(distancePx: number): number {
  const d = distancePx < 0 ? -distancePx : distancePx;

  if (d >= RULER_WAKE_MAX_DIST) return 0;

  const scaled = d * RULER_WAKE_INV_STEP;
  const idx = scaled | 0;

  if (idx >= RULER_WAKE_STEPS) return RULER_WAKE_LUT[RULER_WAKE_STEPS];

  const frac = scaled - idx;

  return RULER_WAKE_LUT[idx] + (RULER_WAKE_LUT[idx + 1] - RULER_WAKE_LUT[idx]) * frac;
}

/** Precomputed `0.997 ** dt` momentum friction LUT for RulerPicker across 60Hz–360Hz. */
const RULER_DECAY_LUT: Float32Array = (() => {
  const table = new Float32Array(DT_LUT_STEPS + 1);

  for (let i = 0; i <= DT_LUT_STEPS; i++) {
    const dt = i / DT_INV_STEP;
    table[i] = 0.997 ** dt;
  }

  return table;
})();

/** O(1) frame-rate-independent momentum decay factor (`0.997 ** dt`) for RulerPicker. */
export function lookupRulerVelocityDecay(dtMs: number): number {
  return sampleDtTable(RULER_DECAY_LUT, dtMs);
}

// ---------------------------------------------------------------------------
// 10. Pre-Baked Cubic Bezier Curve LUT Factory (eliminates per-frame Newton/bisection)
// ---------------------------------------------------------------------------

const BEZIER_CURVE_STEPS = 256;

/**
 * Solves a CSS cubic-bezier curve once into a 257-entry `Float32Array` LUT (~1 KB)
 * and returns an O(1) linearly-interpolated sampler accurate to <1e-5 at 60Hz–360Hz.
 */
export function createBezierLut(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): (x: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const evalX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const evalDX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const evalY = (t: number) => ((ay * t + by) * t + cy) * t;

  const table = new Float32Array(BEZIER_CURVE_STEPS + 1);
  table[0] = 0;
  table[BEZIER_CURVE_STEPS] = 1;

  for (let s = 1; s < BEZIER_CURVE_STEPS; s++) {
    const x = s / BEZIER_CURVE_STEPS;
    let t = x;

    for (let i = 0; i < 8; i++) {
      const err = evalX(t) - x;
      const d = evalDX(t);

      if (Math.abs(err) < 1e-6 || Math.abs(d) < 1e-6) break;
      t -= err / d;
    }

    if (t < 0 || t > 1 || Math.abs(evalX(t) - x) > 1e-4) {
      let lo = 0;
      let hi = 1;
      t = x;

      for (let i = 0; i < 40; i++) {
        if (evalX(t) < x) lo = t;
        else hi = t;
        t = (lo + hi) / 2;
      }
    }

    table[s] = evalY(t);
  }

  return (x: number) => {
    if (x <= 0) return 0;

    if (x >= 1) return 1;

    const scaled = x * BEZIER_CURVE_STEPS;
    const idx = scaled | 0;
    const frac = scaled - idx;

    return table[idx] + (table[idx + 1] - table[idx]) * frac;
  };
}
