/**
 * @file features/iot/components/canvas/canvasSegmentShape/canvasSegmentShapePresets.ts
 * @description Preset shape patches for segment edge shapes and skew.
 */

import type { CanvasSegmentShapeConfig } from "./canvasSegmentShapeTypes";

export interface SegmentShapePresetSpec {
  id: string;
  label: string;
  patch: Partial<CanvasSegmentShapeConfig>;
}

export const SEGMENT_SHAPE_PRESETS: readonly SegmentShapePresetSpec[] = [
  {
    id: "flat",
    label: "صاف",
    patch: {
      edges: { top: "flat", right: "flat", bottom: "flat", left: "flat" },
      skewXDeg: 0,
      skewYDeg: 0,
      rotationDeg: 0,
    },
  },
  {
    id: "tab-right",
    label: "برآمدگی",
    patch: {
      edges: { top: "flat", right: "tab", bottom: "flat", left: "flat" },
    },
  },
  {
    id: "notch-left",
    label: "تورفتگی",
    patch: {
      edges: { top: "flat", right: "flat", bottom: "flat", left: "notch" },
    },
  },
  {
    id: "cross",
    label: "صلیب +",
    patch: {
      edges: { top: "tab", right: "tab", bottom: "tab", left: "tab" },
      tabRatio: 0.36,
      tabDepthPx: 22,
    },
  },
  {
    id: "slant-right",
    label: "مورب ╱",
    patch: {
      skewXDeg: -14,
      skewYDeg: 0,
    },
  },
  {
    id: "slant-left",
    label: "مورب ╲",
    patch: {
      skewXDeg: 14,
      skewYDeg: 0,
    },
  },
] as const;
