/**
 * @file lib/gpuLut/gpuLutBezier.ts
 * @description Cubic Bezier Bernstein basis LUT and equal-arc-length point
 * samplers.
 */

import type { CubicBezierCurve, Point2D } from "./gpuLutTypes";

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

function populateBezierArcSamples(curve: CubicBezierCurve): number {
  const sx = curve.startX;
  const sy = curve.startY;
  const c1x = curve.control1X;
  const c1y = curve.control1Y;
  const c2x = curve.control2X;
  const c2y = curve.control2Y;
  const ex = curve.endX;
  const ey = curve.endY;

  BEZIER_SAMPLE_XS[0] = sx;
  BEZIER_SAMPLE_YS[0] = sy;
  BEZIER_SAMPLE_ARC_LENGTHS[0] = 0;

  let prevX = sx;
  let prevY = sy;
  let accLen = 0;

  for (let i = 1; i <= BEZIER_FINE_SAMPLES; i++) {
    const o = i << 2;
    const b0 = BEZIER_BASIS_LUT[o]!;
    const b1 = BEZIER_BASIS_LUT[o + 1]!;
    const b2 = BEZIER_BASIS_LUT[o + 2]!;
    const b3 = BEZIER_BASIS_LUT[o + 3]!;

    const px = b0 * sx + b1 * c1x + b2 * c2x + b3 * ex;
    const py = b0 * sy + b1 * c1y + b2 * c2y + b3 * ey;
    const dx = px - prevX;
    const dy = py - prevY;
    accLen += Math.sqrt(dx * dx + dy * dy);

    BEZIER_SAMPLE_XS[i] = px;
    BEZIER_SAMPLE_YS[i] = py;
    BEZIER_SAMPLE_ARC_LENGTHS[i] = accLen;
    prevX = px;
    prevY = py;
  }

  return accLen;
}

/**
 * Samples a cubic Bezier curve into `outputSteps + 1` equal-arc-length points using
 * the precomputed Bernstein basis LUT so GPU-composited wire particles glide at constant speed.
 */
export function sampleEqualArcCubicBezier(
  curve: CubicBezierCurve,
  outputSteps = 24,
): readonly Point2D[] {
  const totalLength = populateBezierArcSamples(curve);
  const count = Math.max(2, outputSteps);
  const points: Point2D[] = [];

  if (totalLength <= 0.001) {
    const sx = curve.startX;
    const sy = curve.startY;

    for (let k = 0; k <= count; k++) {
      points.push({ x: sx, y: sy });
    }

    return points;
  }

  const stepDist = totalLength / count;
  let fineCursor = 0;

  for (let k = 0; k <= count; k++) {
    const targetDist = k * stepDist;

    while (
      fineCursor < BEZIER_FINE_SAMPLES - 1 &&
      BEZIER_SAMPLE_ARC_LENGTHS[fineCursor + 1]! < targetDist
    ) {
      fineCursor += 1;
    }

    const segStart = BEZIER_SAMPLE_ARC_LENGTHS[fineCursor]!;
    const segLen = BEZIER_SAMPLE_ARC_LENGTHS[fineCursor + 1]! - segStart;
    const alpha = segLen > 0 ? (targetDist - segStart) / segLen : 0;
    const x0 = BEZIER_SAMPLE_XS[fineCursor]!;
    const y0 = BEZIER_SAMPLE_YS[fineCursor]!;

    points.push({
      x: Math.round((x0 + (BEZIER_SAMPLE_XS[fineCursor + 1]! - x0) * alpha) * 100) * 0.01,
      y: Math.round((y0 + (BEZIER_SAMPLE_YS[fineCursor + 1]! - y0) * alpha) * 100) * 0.01,
    });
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
  const requiredLength = (count + 1) << 1;

  if (output.length < requiredLength) {
    throw new RangeError(`Bezier output buffer requires at least ${requiredLength} values.`);
  }

  const totalLength = populateBezierArcSamples(curve);

  if (totalLength <= 0.001) {
    const sx = curve.startX;
    const sy = curve.startY;

    for (let index = 0; index <= count; index++) {
      const offset = index << 1;
      output[offset] = sx;
      output[offset + 1] = sy;
    }

    return;
  }

  const stepDist = totalLength / count;
  let fineCursor = 0;

  for (let index = 0; index <= count; index++) {
    const targetDistance = index * stepDist;

    while (
      fineCursor < BEZIER_FINE_SAMPLES - 1 &&
      BEZIER_SAMPLE_ARC_LENGTHS[fineCursor + 1]! < targetDistance
    ) {
      fineCursor += 1;
    }

    const segmentStart = BEZIER_SAMPLE_ARC_LENGTHS[fineCursor]!;
    const segmentLength = BEZIER_SAMPLE_ARC_LENGTHS[fineCursor + 1]! - segmentStart;
    const alpha = segmentLength > 0 ? (targetDistance - segmentStart) / segmentLength : 0;
    const x0 = BEZIER_SAMPLE_XS[fineCursor]!;
    const y0 = BEZIER_SAMPLE_YS[fineCursor]!;
    const offset = index << 1;

    output[offset] =
      Math.round((x0 + (BEZIER_SAMPLE_XS[fineCursor + 1]! - x0) * alpha) * 100) * 0.01;
    output[offset + 1] =
      Math.round((y0 + (BEZIER_SAMPLE_YS[fineCursor + 1]! - y0) * alpha) * 100) * 0.01;
  }
}
