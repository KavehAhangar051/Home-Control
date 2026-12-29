/**
 * @file features/iot/components/canvas/canvasGeometry/canvasGeometryViewport.ts
 * @description Focal zoom anchoring and bounding-box viewport fitting for the
 * canvas and workflow workspace.
 */

import type { CanvasNodeRect, CanvasViewport } from "../canvasTypes";
import { clampCanvasZoom } from "./canvasGeometryGrid";

const FIT_DEFAULT_MIN_BOUNDS_WIDTH = 160;
const FIT_DEFAULT_MIN_BOUNDS_HEIGHT = 120;
const FIT_MIN_AVAILABLE_EXTENT = 120;
const FIT_DEFAULT_MAX_ZOOM = 1.15;

/**
 * Computes the next viewport so the world point under `(anchorX, anchorY)` stays pinned
 * across a zoom transition. Returns `prev` unchanged when the clamped zoom does not move.
 */
export function computeFocalZoomViewport(
  prev: CanvasViewport,
  targetZoom: number,
  anchorX: number,
  anchorY: number,
): CanvasViewport {
  const nextZoom = clampCanvasZoom(targetZoom);

  if (nextZoom === prev.zoom) return prev;

  const worldX = (anchorX - prev.x) / prev.zoom;
  const worldY = (anchorY - prev.y) / prev.zoom;

  return {
    x: Math.round((anchorX - worldX * nextZoom) * 10) / 10,
    y: Math.round((anchorY - worldY * nextZoom) * 10) / 10,
    zoom: nextZoom,
  };
}

export interface CanvasViewportInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface FitViewportCalculationOptions {
  padding: number;
  insets?: Partial<CanvasViewportInsets>;
  minBoundsWidth?: number;
  minBoundsHeight?: number;
  maxZoom?: number;
  emptyFallback?: CanvasViewport;
}

/**
 * Shared bounding-box viewport fitter used by both the Home Canvas and Workflow Studio.
 * Computes the bounding rectangle of `rects`, scales to fit within `containerWidth x containerHeight`
 * respecting symmetric `padding` or asymmetric floating-chrome `insets`, and centers the viewport.
 */
function isCanvasPadding(value: number | Partial<CanvasViewportInsets>): value is number {
  return typeof value === "number";
}

function computeViewportFromBounds(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  containerWidth: number,
  containerHeight: number,
  insetTop: number,
  insetRight: number,
  insetBottom: number,
  insetLeft: number,
  minBoundsWidth: number,
  minBoundsHeight: number,
  maxZoom: number,
): CanvasViewport {
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const boundsWidth = spanX > minBoundsWidth ? spanX : minBoundsWidth;
  const boundsHeight = spanY > minBoundsHeight ? spanY : minBoundsHeight;

  const rawAvailW = containerWidth - insetLeft - insetRight;
  const rawAvailH = containerHeight - insetTop - insetBottom;

  const availableWidth =
    rawAvailW > FIT_MIN_AVAILABLE_EXTENT ? rawAvailW : FIT_MIN_AVAILABLE_EXTENT;

  const availableHeight =
    rawAvailH > FIT_MIN_AVAILABLE_EXTENT ? rawAvailH : FIT_MIN_AVAILABLE_EXTENT;

  const scaleX = availableWidth / boundsWidth;
  const scaleY = availableHeight / boundsHeight;
  let targetZoom = scaleX < scaleY ? scaleX : scaleY;

  if (maxZoom < targetZoom) targetZoom = maxZoom;

  const zoom = clampCanvasZoom(targetZoom);
  const centerX = minX + boundsWidth * 0.5;
  const centerY = minY + boundsHeight * 0.5;
  const viewportCenterX = insetLeft + availableWidth * 0.5;
  const viewportCenterY = insetTop + availableHeight * 0.5;

  return {
    x: Math.round(viewportCenterX - centerX * zoom),
    y: Math.round(viewportCenterY - centerY * zoom),
    zoom,
  };
}

export function computeCenteredFitViewport(
  rects: ReadonlyArray<{ x: number; y: number; width: number; height: number }>,
  containerWidth: number,
  containerHeight: number,
  {
    padding,
    insets,
    minBoundsWidth = FIT_DEFAULT_MIN_BOUNDS_WIDTH,
    minBoundsHeight = FIT_DEFAULT_MIN_BOUNDS_HEIGHT,
    maxZoom = FIT_DEFAULT_MAX_ZOOM,
    emptyFallback = { x: 0, y: 0, zoom: 1 },
  }: FitViewportCalculationOptions,
): CanvasViewport {
  if (rects.length === 0 || containerWidth <= 0 || containerHeight <= 0) {
    return { x: emptyFallback.x, y: emptyFallback.y, zoom: emptyFallback.zoom };
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < rects.length; i++) {
    const rect = rects[i];
    if (!rect) continue;
    const rx = rect.x;
    const ry = rect.y;
    const rx2 = rx + rect.width;
    const ry2 = ry + rect.height;

    if (rx < minX) minX = rx;

    if (ry < minY) minY = ry;

    if (rx2 > maxX) maxX = rx2;

    if (ry2 > maxY) maxY = ry2;
  }

  return computeViewportFromBounds(
    minX,
    minY,
    maxX,
    maxY,
    containerWidth,
    containerHeight,
    insets?.top ?? padding,
    insets?.right ?? padding,
    insets?.bottom ?? padding,
    insets?.left ?? padding,
    minBoundsWidth,
    minBoundsHeight,
    maxZoom,
  );
}

/**
 * Computes a viewport translation and zoom that centers and fits all visible nodes inside the container.
 */
export function computeFitCanvasViewport(
  nodes: Record<string, CanvasNodeRect>,
  visibleIds: string[],
  containerWidth: number,
  containerHeight: number,
  paddingOrInsets: number | Partial<CanvasViewportInsets> = 48,
): CanvasViewport {
  if (visibleIds.length === 0 || containerWidth <= 0 || containerHeight <= 0) {
    return { x: 0, y: 0, zoom: 1 };
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let found = false;

  for (let i = 0; i < visibleIds.length; i++) {
    const id = visibleIds[i];
    const rect = id !== undefined ? nodes[id] : undefined;

    if (!rect) continue;

    found = true;
    const rx = rect.x;
    const ry = rect.y;
    const rx2 = rx + rect.width;
    const ry2 = ry + rect.height;

    if (rx < minX) minX = rx;

    if (ry < minY) minY = ry;

    if (rx2 > maxX) maxX = rx2;

    if (ry2 > maxY) maxY = ry2;
  }

  if (!found) {
    return { x: 0, y: 0, zoom: 1 };
  }

  if (isCanvasPadding(paddingOrInsets)) {
    return computeViewportFromBounds(
      minX,
      minY,
      maxX,
      maxY,
      containerWidth,
      containerHeight,
      paddingOrInsets,
      paddingOrInsets,
      paddingOrInsets,
      paddingOrInsets,
      FIT_DEFAULT_MIN_BOUNDS_WIDTH,
      FIT_DEFAULT_MIN_BOUNDS_HEIGHT,
      FIT_DEFAULT_MAX_ZOOM,
    );
  }

  return computeViewportFromBounds(
    minX,
    minY,
    maxX,
    maxY,
    containerWidth,
    containerHeight,
    paddingOrInsets.top ?? 32,
    paddingOrInsets.right ?? 32,
    paddingOrInsets.bottom ?? 32,
    paddingOrInsets.left ?? 32,
    FIT_DEFAULT_MIN_BOUNDS_WIDTH,
    FIT_DEFAULT_MIN_BOUNDS_HEIGHT,
    FIT_DEFAULT_MAX_ZOOM,
  );
}
