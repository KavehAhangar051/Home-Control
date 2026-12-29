/**
 * @file lib/gpuLut/gpuLutTrig.ts
 * @description Half-wave sine and full-circle sin/cos lookup tables.
 */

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

  return SIN_PI_LUT[idx]! + (SIN_PI_LUT[idx + 1]! - SIN_PI_LUT[idx]!) * frac;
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

  if (norm < 0 || norm >= TRIG_STEPS) {
    norm -= Math.floor(norm * (1 / TRIG_STEPS)) * TRIG_STEPS;
  }

  const idx = norm | 0;
  const frac = norm - idx;
  const o = idx << 1;

  return TRIG_UNIT_LUT[o]! + (TRIG_UNIT_LUT[o + 2]! - TRIG_UNIT_LUT[o]!) * frac;
}

/** O(1) interpolated `cos(radians)` lookup replacing hot-path `Math.cos`. */
export function lookupCos(radians: number): number {
  let norm = radians * INV_TWO_PI;

  if (norm < 0 || norm >= TRIG_STEPS) {
    norm -= Math.floor(norm * (1 / TRIG_STEPS)) * TRIG_STEPS;
  }

  const idx = norm | 0;
  const frac = norm - idx;
  const o = (idx << 1) + 1;

  return TRIG_UNIT_LUT[o]! + (TRIG_UNIT_LUT[o + 2]! - TRIG_UNIT_LUT[o]!) * frac;
}
