/**
 * @file features/iot/components/canvas/canvasGeometry/canvasGeometryGrid.ts
 * @description Zoom clamps, 16px grid snapping, dot-grid styling, node size
 * clamps and preset dimensions for the canvas sheet.
 */

import type { CanvasNodeRect, CanvasSizePreset, CanvasSubMode } from "../canvasTypes";

const CANVAS_GRID_STEP = 16;
const CANVAS_MIN_ZOOM = 0.35;
const CANVAS_MAX_ZOOM = 2.0;

export function clampCanvasZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;

  const rounded = Math.round(zoom * 1000) * 0.001;

  return rounded < CANVAS_MIN_ZOOM
    ? CANVAS_MIN_ZOOM
    : rounded > CANVAS_MAX_ZOOM
      ? CANVAS_MAX_ZOOM
      : rounded;
}

export function snapCanvasCoordinate(value: number, snapEnabled: boolean): number {
  if (!snapEnabled) return Math.round(value);

  return Math.round(value / CANVAS_GRID_STEP) * CANVAS_GRID_STEP;
}

export interface CanvasDimensions {
  width: number;
  height: number;
}

export interface CanvasGridStyle {
  backgroundImage: string;
  backgroundSize: string;
  backgroundPosition: string;
}

export interface CanvasGridTransform {
  visualStep: number;
  backgroundSize: string;
  transform: string;
}

/**
 * Computes CSS background dot-grid styling whose visual dots sit directly on
 * snapped (k * CANVAS_GRID_STEP, m * CANVAS_GRID_STEP) world intersections at any zoom.
 */
export function getCanvasGridStyle(x: number, y: number, zoom: number): CanvasGridStyle {
  const safeZoom = clampCanvasZoom(zoom);
  const rawStep = CANVAS_GRID_STEP * safeZoom;
  // Double only when zoomed far out so dots stay locked to exact 2x snap intersections
  const visualStep = rawStep < 8 ? rawStep * 2 : rawStep;
  const halfStep = visualStep * 0.5;
  let posX = x % visualStep;

  if (posX < 0) posX += visualStep;

  let posY = y % visualStep;

  if (posY < 0) posY += visualStep;

  return {
    backgroundImage: "radial-gradient(circle, var(--border-color) 1.25px, transparent 1.25px)",
    backgroundSize: `${visualStep}px ${visualStep}px`,
    backgroundPosition: `${posX - halfStep}px ${posY - halfStep}px`,
  };
}

/**
 * Computes GPU-composited `translate3d` offset + tile step for an oversized dot-grid
 * layer (`inset: -48px`, fixed `backgroundPosition: 48px 48px`) so panning never
 * triggers full-viewport CSS gradient repaints.
 */
export function getCanvasGridTransform(x: number, y: number, zoom: number): CanvasGridTransform {
  const safeZoom = clampCanvasZoom(zoom);
  const rawStep = CANVAS_GRID_STEP * safeZoom;
  const visualStep = rawStep < 8 ? rawStep * 2 : rawStep;
  const halfStep = visualStep * 0.5;
  let tx = x % visualStep;

  if (tx < 0) tx += visualStep;
  tx -= halfStep;

  let ty = y % visualStep;

  if (ty < 0) ty += visualStep;
  ty -= halfStep;

  return {
    visualStep,
    backgroundSize: `${visualStep}px ${visualStep}px`,
    transform: `translate3d(${Math.round(tx * 100) * 0.01}px, ${Math.round(ty * 100) * 0.01}px, 0)`,
  };
}

/**
 * Enforces minimum and maximum bounds for group and segment nodes on the sheet
 * according to the active sub-mode so nodes remain legible and aligned on the 16px grid.
 */
export function clampCanvasNodeSize(
  kind: "group" | "segment",
  subMode: CanvasSubMode,
  width: number,
  height: number,
  snapEnabled = false,
): CanvasDimensions {
  const minWidth =
    kind === "group" ? (subMode === "groups" ? 256 : 208) : subMode === "segments" ? 96 : 160;
  const maxWidth =
    kind === "group" ? (subMode === "groups" ? 960 : 480) : subMode === "segments" ? 640 : 512;
  const minHeight =
    kind === "group" ? (subMode === "groups" ? 192 : 128) : subMode === "segments" ? 96 : 112;
  const maxHeight =
    kind === "group" ? (subMode === "groups" ? 864 : 336) : subMode === "segments" ? 640 : 416;

  const rawWidth = Math.min(maxWidth, Math.max(minWidth, width));
  const rawHeight = Math.min(maxHeight, Math.max(minHeight, height));

  return {
    width: snapCanvasCoordinate(rawWidth, snapEnabled),
    height: snapCanvasCoordinate(rawHeight, snapEnabled),
  };
}

/**
 * Normalizes a persisted node rectangle onto the 16px snap lattice while enforcing mode bounds.
 */
export function snapNodeRectToGrid(
  rect: CanvasNodeRect,
  kind: "group" | "segment",
  subMode: CanvasSubMode,
): CanvasNodeRect {
  const clamped = clampCanvasNodeSize(kind, subMode, rect.width, rect.height, true);

  return {
    ...rect,
    x: snapCanvasCoordinate(rect.x, true),
    y: snapCanvasCoordinate(rect.y, true),
    width: clamped.width,
    height: clamped.height,
  };
}

export function getPresetDimensions(
  kind: "group" | "segment",
  subMode: CanvasSubMode,
  preset: CanvasSizePreset,
  segmentCount = 2,
): CanvasDimensions {
  if (kind === "segment") {
    if (preset === "sm") return { width: 176, height: 112 };

    if (preset === "lg") return { width: 304, height: 192 };

    return { width: 224, height: 144 };
  }

  if (subMode === "graph") {
    if (preset === "sm") return { width: 224, height: 144 };

    if (preset === "lg") return { width: 336, height: 192 };

    return { width: 272, height: 160 };
  }

  const rows = Math.max(
    1,
    Math.ceil(segmentCount / (preset === "lg" ? 3 : preset === "md" ? 2 : 1)),
  );

  if (preset === "sm") {
    return { width: 288, height: Math.min(640, 80 + rows * 128) };
  }

  if (preset === "lg") {
    return { width: 640, height: Math.min(768, 96 + rows * 144) };
  }

  return { width: 432, height: Math.min(688, 96 + rows * 128) };
}
