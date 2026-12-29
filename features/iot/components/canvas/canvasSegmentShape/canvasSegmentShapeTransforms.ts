/**
 * @file features/iot/components/canvas/canvasSegmentShape/canvasSegmentShapeTransforms.ts
 * @description Edge kind helpers, angle math, pointer projection, config
 * normalization and CSS transform builder for segment shapes.
 */

import { clampNumber, roundCoord } from "./canvasSegmentShapeMath";
import {
  type CanvasSegmentEdgeShapes,
  type CanvasSegmentShapeConfig,
  DEFAULT_TAB_DEPTH_PX,
  DEFAULT_TAB_OFFSET_RATIO,
  DEFAULT_TAB_RATIO,
  type EdgeShapeKind,
  MAX_SKEW_DEG,
  MAX_TAB_DEPTH_PX,
  MAX_TAB_OFFSET_RATIO,
  MAX_TAB_RATIO,
  MIN_SKEW_DEG,
  MIN_TAB_DEPTH_PX,
  MIN_TAB_OFFSET_RATIO,
  MIN_TAB_RATIO,
  type SegmentOrientation,
} from "./canvasSegmentShapeTypes";

export function isEdgeShapeKind(value: unknown): value is EdgeShapeKind {
  return value === "flat" || value === "tab" || value === "notch";
}

export function isSegmentOrientation(value: unknown): value is SegmentOrientation {
  return value === "horizontal" || value === "vertical";
}

export function cycleEdgeShape(current: EdgeShapeKind): EdgeShapeKind {
  if (current === "flat") return "tab";

  if (current === "tab") return "notch";

  return "flat";
}

export function invertEdgeShape(kind: EdgeShapeKind): EdgeShapeKind {
  if (kind === "tab") return "notch";

  if (kind === "notch") return "tab";

  return "flat";
}

export function invertSegmentEdges(edges: CanvasSegmentEdgeShapes): CanvasSegmentEdgeShapes {
  return {
    top: invertEdgeShape(edges.top),
    right: invertEdgeShape(edges.right),
    bottom: invertEdgeShape(edges.bottom),
    left: invertEdgeShape(edges.left),
  };
}

export function hasCustomEdgeShapes(config: CanvasSegmentShapeConfig | null | undefined): boolean {
  if (!config) return false;

  const { edges } = config;

  return (
    edges.top !== "flat" ||
    edges.right !== "flat" ||
    edges.bottom !== "flat" ||
    edges.left !== "flat"
  );
}

export function isDefaultSegmentShapeConfig(
  config: CanvasSegmentShapeConfig | null | undefined,
): boolean {
  if (!config) return true;

  return (
    !hasCustomEdgeShapes(config) &&
    config.orientation === "horizontal" &&
    normalizeAngleDeg(config.rotationDeg) === 0 &&
    Math.abs(config.skewXDeg ?? 0) < 0.01 &&
    Math.abs(config.skewYDeg ?? 0) < 0.01
  );
}

export function normalizeAngleDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;

  let normalized = ((((deg + 180) % 360) + 360) % 360) - 180;

  if (normalized === -180) normalized = 180;

  if (Math.abs(normalized) < 0.01) return 0;

  return Math.round(normalized * 10) / 10;
}

export function snapAngleDeg(deg: number, step = 15): number {
  const safeStep = Number.isFinite(step) && step > 0 ? step : 15;

  return normalizeAngleDeg(Math.round(deg / safeStep) * safeStep);
}

/**
 * Projects a world-space drag delta `(dx, dy)` into the local coordinate frame
 * of a node rotated by `rotationDeg` degrees clockwise.
 */
export function projectDeltaToLocalFrame(
  dx: number,
  dy: number,
  rotationDeg: number,
): { dx: number; dy: number } {
  const normalized = normalizeAngleDeg(rotationDeg);

  if (normalized === 0) return { dx, dy };

  const rad = (-normalized * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  return {
    dx: dx * cos - dy * sin,
    dy: dx * sin + dy * cos,
  };
}

/**
 * Computes pointer angle in degrees relative to the node center, where 0° points straight up (12 o'clock)
 * and positive angles rotate clockwise.
 */
export function computePointerAngleDeg(
  centerX: number,
  centerY: number,
  pointerX: number,
  pointerY: number,
): number {
  const dx = pointerX - centerX;
  const dy = pointerY - centerY;
  const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;

  return normalizeAngleDeg(rawDeg);
}

export function normalizeSegmentShapeConfig(
  input: Partial<CanvasSegmentShapeConfig> | null | undefined,
): CanvasSegmentShapeConfig {
  const rawEdges = input?.edges;

  return {
    edges: {
      top: isEdgeShapeKind(rawEdges?.top) ? rawEdges.top : "flat",
      right: isEdgeShapeKind(rawEdges?.right) ? rawEdges.right : "flat",
      bottom: isEdgeShapeKind(rawEdges?.bottom) ? rawEdges.bottom : "flat",
      left: isEdgeShapeKind(rawEdges?.left) ? rawEdges.left : "flat",
    },
    tabRatio: roundCoord(
      clampNumber(
        input?.tabRatio ?? DEFAULT_TAB_RATIO,
        MIN_TAB_RATIO,
        MAX_TAB_RATIO,
        DEFAULT_TAB_RATIO,
      ),
    ),
    tabDepthPx: Math.round(
      clampNumber(
        input?.tabDepthPx ?? DEFAULT_TAB_DEPTH_PX,
        MIN_TAB_DEPTH_PX,
        MAX_TAB_DEPTH_PX,
        DEFAULT_TAB_DEPTH_PX,
      ),
    ),
    tabOffsetRatio: roundCoord(
      clampNumber(
        input?.tabOffsetRatio ?? DEFAULT_TAB_OFFSET_RATIO,
        MIN_TAB_OFFSET_RATIO,
        MAX_TAB_OFFSET_RATIO,
        DEFAULT_TAB_OFFSET_RATIO,
      ),
    ),
    orientation: isSegmentOrientation(input?.orientation) ? input.orientation : "horizontal",
    rotationDeg: normalizeAngleDeg(input?.rotationDeg ?? 0),
    skewXDeg: Math.round(clampNumber(input?.skewXDeg ?? 0, MIN_SKEW_DEG, MAX_SKEW_DEG, 0)),
    skewYDeg: Math.round(clampNumber(input?.skewYDeg ?? 0, MIN_SKEW_DEG, MAX_SKEW_DEG, 0)),
  };
}

export function buildCanvasNodeTransformCss(
  xVar: string,
  yVar: string,
  rotateVar: string | null,
  skewXDeg = 0,
  skewYDeg = 0,
): string {
  const parts: string[] = [`translate(${xVar}, ${yVar})`];

  if (rotateVar) parts.push(`rotate(${rotateVar})`);

  if (Math.abs(skewXDeg) >= 0.01) parts.push(`skewX(${skewXDeg}deg)`);

  if (Math.abs(skewYDeg) >= 0.01) parts.push(`skewY(${skewYDeg}deg)`);

  return parts.join(" ");
}
