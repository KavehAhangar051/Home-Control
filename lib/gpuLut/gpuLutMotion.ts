/**
 * @file lib/gpuLut/gpuLutMotion.ts
 * @description Wave crest, cubic easing, frame-delta physics and ruler wake
 * lookup tables for smooth 60Hz-360Hz motion.
 */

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

  if (idx >= WAVE_LUT_STEPS) return WAVE_CREST_LUT[WAVE_LUT_STEPS]!;

  const frac = scaled - idx;

  return WAVE_CREST_LUT[idx]! + (WAVE_CREST_LUT[idx + 1]! - WAVE_CREST_LUT[idx]!) * frac;
}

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

  return EASE_OUT_CUBIC_LUT[idx]! + (EASE_OUT_CUBIC_LUT[idx + 1]! - EASE_OUT_CUBIC_LUT[idx]!) * frac;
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
  if (dtMs <= 0) return table[0]!;

  if (dtMs >= DT_MAX_MS) return table[DT_LUT_STEPS]!;

  const scaled = dtMs * DT_INV_STEP;
  const idx = scaled | 0;
  const frac = scaled - idx;

  return table[idx]! + (table[idx + 1]! - table[idx]!) * frac;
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

  if (idx >= RULER_WAKE_STEPS) return RULER_WAKE_LUT[RULER_WAKE_STEPS]!;

  const frac = scaled - idx;

  return RULER_WAKE_LUT[idx]! + (RULER_WAKE_LUT[idx + 1]! - RULER_WAKE_LUT[idx]!) * frac;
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
