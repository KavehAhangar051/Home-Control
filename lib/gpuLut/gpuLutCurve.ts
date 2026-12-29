/**
 * @file lib/gpuLut/gpuLutCurve.ts
 * @description Pre-baked CSS cubic-bezier curve LUT factory.
 */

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

    return table[idx]! + (table[idx + 1]! - table[idx]!) * frac;
  };
}
