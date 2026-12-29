/**
 * @file features/iot/components/canvas/canvasSegmentShape/canvasSegmentShapeMath.ts
 * @description Internal numeric clamp and coordinate rounding helpers shared by
 * segment shape modules. Not re-exported from the public barrel.
 */

export function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;

  return value < min ? min : Math.min(value, max);
}

export function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}
