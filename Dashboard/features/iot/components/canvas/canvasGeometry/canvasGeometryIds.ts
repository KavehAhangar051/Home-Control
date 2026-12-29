/**
 * @file features/iot/components/canvas/canvasGeometry/canvasGeometryIds.ts
 * @description Local-storage keys and stable canvas node ids.
 */

import type { CanvasSubMode } from "../canvasTypes";

const CANVAS_STORAGE_VERSION = 1;

export function getCanvasStorageKey(subMode: CanvasSubMode): string {
  return `iot_canvas_sheet_${subMode}_v${CANVAS_STORAGE_VERSION}`;
}

export function getCanvasViewportStorageKey(subMode: CanvasSubMode): string {
  return `iot_canvas_viewport_${subMode}_v${CANVAS_STORAGE_VERSION}`;
}

export function getCanvasSettingsStorageKey(scope: "home" | "workflows" = "home"): string {
  return `iot_canvas_settings_${scope}_v${CANVAS_STORAGE_VERSION}`;
}

export function canvasGroupNodeId(groupName: string): string {
  return `group:${groupName}`;
}

export function canvasSegmentNodeId(segmentId: string): string {
  return `segment:${segmentId}`;
}

export function canvasMacroNodeId(macroId: string): string {
  return `macro:${macroId}`;
}
