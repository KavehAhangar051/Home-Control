/**
 * @file features/iot/components/canvas/canvasSegmentShape/canvasSegmentShapeTypes.ts
 * @description Types, default values and limits for segment edge shapes and
 * transform configuration.
 */

export type EdgeShapeKind = "flat" | "tab" | "notch";
export type CanvasSegmentEdgeSide = "top" | "right" | "bottom" | "left";
export type SegmentOrientation = "horizontal" | "vertical";

export interface CanvasSegmentEdgeShapes {
  top: EdgeShapeKind;
  right: EdgeShapeKind;
  bottom: EdgeShapeKind;
  left: EdgeShapeKind;
}

export interface CanvasSegmentShapeConfig {
  edges: CanvasSegmentEdgeShapes;
  tabRatio: number;
  tabDepthPx: number;
  tabOffsetRatio: number;
  orientation: SegmentOrientation;
  rotationDeg: number;
  skewXDeg: number;
  skewYDeg: number;
}

export type CanvasSegmentShapesMap = Record<string, CanvasSegmentShapeConfig>;

export const CANVAS_EDGE_SIDES: readonly CanvasSegmentEdgeSide[] = [
  "top",
  "right",
  "bottom",
  "left",
] as const;

export const DEFAULT_TAB_RATIO = 0.42;
export const MIN_TAB_RATIO = 0.2;
export const MAX_TAB_RATIO = 0.72;

export const DEFAULT_TAB_DEPTH_PX = 20;
export const MIN_TAB_DEPTH_PX = 10;
export const MAX_TAB_DEPTH_PX = 36;

export const DEFAULT_TAB_OFFSET_RATIO = 0;
export const MIN_TAB_OFFSET_RATIO = -0.25;
export const MAX_TAB_OFFSET_RATIO = 0.25;

export const MIN_SKEW_DEG = -30;
export const MAX_SKEW_DEG = 30;
export const ROTATION_ANGLE_PRESETS = [-45, -15, 0, 15, 45, 90] as const;
export const DEFAULT_SEGMENT_CORNER_RADIUS = 16;

export const DEFAULT_SEGMENT_EDGE_SHAPES: CanvasSegmentEdgeShapes = Object.freeze({
  top: "flat",
  right: "flat",
  bottom: "flat",
  left: "flat",
});

export const DEFAULT_SEGMENT_SHAPE_CONFIG: CanvasSegmentShapeConfig = Object.freeze({
  edges: DEFAULT_SEGMENT_EDGE_SHAPES,
  tabRatio: DEFAULT_TAB_RATIO,
  tabDepthPx: DEFAULT_TAB_DEPTH_PX,
  tabOffsetRatio: DEFAULT_TAB_OFFSET_RATIO,
  orientation: "horizontal",
  rotationDeg: 0,
  skewXDeg: 0,
  skewYDeg: 0,
});
