/**
 * @file lib/gpuLut/gpuLutTypes.ts
 * @description Shared interfaces for LUT-backed palette, color, Bezier and
 * point sampling helpers.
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
