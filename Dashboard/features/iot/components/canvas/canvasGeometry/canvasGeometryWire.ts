/**
 * @file features/iot/components/canvas/canvasGeometry/canvasGeometryWire.ts
 * @description Cubic Bezier SVG wire geometry between canvas node ports.
 */

import type { CanvasNodeRect } from "../canvasTypes";

const WIRE_MIN_CONTROL_OFFSET = 56;
const WIRE_MAX_CONTROL_OFFSET = 180;

export interface BezierWireGeometry {
  path: string;
  startX: number;
  startY: number;
  control1X: number;
  control1Y: number;
  control2X: number;
  control2Y: number;
  endX: number;
  endY: number;
}

/**
 * Builds an n8n-style cubic Bezier SVG path connecting a group hub port to a segment node port.
 */
export function buildBezierWireGeometry(
  sourceRect: CanvasNodeRect,
  targetRect: CanvasNodeRect,
): BezierWireGeometry {
  const sx = sourceRect.x;
  const sw = sourceRect.width;
  const tx = targetRect.x;
  const tw = targetRect.width;
  const isTargetLeft = tx + tw * 0.5 <= sx + sw * 0.5;

  const startX = isTargetLeft ? sx : sx + sw;
  const startY = Math.round(sourceRect.y + sourceRect.height * 0.5);
  const endX = isTargetLeft ? tx + tw : tx;
  const endY = Math.round(targetRect.y + targetRect.height * 0.5);

  const deltaX = endX >= startX ? endX - startX : startX - endX;
  const halfDelta = Math.round(deltaX * 0.5);

  const controlOffset =
    halfDelta < WIRE_MIN_CONTROL_OFFSET
      ? WIRE_MIN_CONTROL_OFFSET
      : halfDelta > WIRE_MAX_CONTROL_OFFSET
        ? WIRE_MAX_CONTROL_OFFSET
        : halfDelta;

  const cp1X = isTargetLeft ? startX - controlOffset : startX + controlOffset;
  const cp2X = isTargetLeft ? endX + controlOffset : endX - controlOffset;

  return {
    path: `M ${startX} ${startY} C ${cp1X} ${startY}, ${cp2X} ${endY}, ${endX} ${endY}`,
    startX,
    startY,
    control1X: cp1X,
    control1Y: startY,
    control2X: cp2X,
    control2Y: endY,
    endX,
    endY,
  };
}
