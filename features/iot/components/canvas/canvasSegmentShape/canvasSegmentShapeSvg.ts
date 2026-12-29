/**
 * @file features/iot/components/canvas/canvasSegmentShape/canvasSegmentShapeSvg.ts
 * @description SVG path geometry for rounded segments with tab/notch edges.
 */

import { clampNumber, roundCoord } from "./canvasSegmentShapeMath";
import {
  type CanvasSegmentShapeConfig,
  DEFAULT_SEGMENT_CORNER_RADIUS,
  DEFAULT_SEGMENT_SHAPE_CONFIG,
  DEFAULT_TAB_DEPTH_PX,
  DEFAULT_TAB_OFFSET_RATIO,
  DEFAULT_TAB_RATIO,
  type EdgeShapeKind,
  MAX_TAB_DEPTH_PX,
  MAX_TAB_OFFSET_RATIO,
  MAX_TAB_RATIO,
  MIN_TAB_DEPTH_PX,
  MIN_TAB_OFFSET_RATIO,
  MIN_TAB_RATIO,
} from "./canvasSegmentShapeTypes";

interface EdgeSegmentMetrics {
  tStart: number;
  tEnd: number;
  depth: number;
  shoulder: number;
}

function resolveEdgeMetrics(
  edgeLength: number,
  cornerRadius: number,
  kind: EdgeShapeKind,
  tabRatio: number,
  tabDepthPx: number,
  tabOffsetRatio: number,
): EdgeSegmentMetrics | null {
  if (kind === "flat") return null;

  const safeMargin = cornerRadius + 6;
  const maxSpan = edgeLength - safeMargin * 2;

  if (maxSpan < 26) return null;

  const desiredSpan =
    edgeLength * clampNumber(tabRatio, MIN_TAB_RATIO, MAX_TAB_RATIO, DEFAULT_TAB_RATIO);
  const span = Math.min(maxSpan, Math.max(26, desiredSpan));
  const halfSpan = span * 0.5;
  const minCenter = safeMargin + halfSpan;
  const maxCenter = edgeLength - safeMargin - halfSpan;
  const rawCenter =
    edgeLength * 0.5 +
    maxSpan * clampNumber(tabOffsetRatio, MIN_TAB_OFFSET_RATIO, MAX_TAB_OFFSET_RATIO, 0);
  const center = clampNumber(rawCenter, minCenter, maxCenter, edgeLength * 0.5);
  const maxNotchDepth = Math.max(MIN_TAB_DEPTH_PX, Math.min(MAX_TAB_DEPTH_PX, tabDepthPx));
  const shoulder = Math.min(8, maxNotchDepth * 0.45, halfSpan * 0.4);

  return {
    tStart: roundCoord(center - halfSpan),
    tEnd: roundCoord(center + halfSpan),
    depth: roundCoord(kind === "tab" ? maxNotchDepth : -maxNotchDepth),
    shoulder: roundCoord(shoulder),
  };
}

export interface SegmentShapeSvgGeometry {
  path: string;
  outsetPx: number;
  viewBox: string;
  svgWidth: number;
  svgHeight: number;
  hasCustomEdges: boolean;
  notchInset: { top: number; right: number; bottom: number; left: number };
}

/**
 * Generates a closed SVG path representing a rounded rectangle with optional smooth U-shaped
 * interlocking protrusions (`tab`) and indentations (`notch`) on any combination of its 4 edges.
 * Coordinates live directly in `[0..width, 0..height]`; outward tabs extend up to `-outsetPx`.
 */
export function buildSegmentShapeSvgGeometry(
  width: number,
  height: number,
  cornerRadius = DEFAULT_SEGMENT_CORNER_RADIUS,
  config: CanvasSegmentShapeConfig = DEFAULT_SEGMENT_SHAPE_CONFIG,
): SegmentShapeSvgGeometry {
  const w = Math.max(32, roundCoord(width));
  const h = Math.max(32, roundCoord(height));
  const r = roundCoord(Math.max(0, Math.min(cornerRadius, w * 0.25, h * 0.25)));
  const maxDepthAllowed = Math.max(8, Math.min(w, h) * 0.34);
  const effectiveDepth = Math.min(
    clampNumber(config.tabDepthPx, MIN_TAB_DEPTH_PX, MAX_TAB_DEPTH_PX, DEFAULT_TAB_DEPTH_PX),
    maxDepthAllowed,
  );

  const top = resolveEdgeMetrics(
    w,
    r,
    config.edges.top,
    config.tabRatio,
    effectiveDepth,
    config.tabOffsetRatio,
  );
  const right = resolveEdgeMetrics(
    h,
    r,
    config.edges.right,
    config.tabRatio,
    effectiveDepth,
    config.tabOffsetRatio,
  );
  const bottom = resolveEdgeMetrics(
    w,
    r,
    config.edges.bottom,
    config.tabRatio,
    effectiveDepth,
    config.tabOffsetRatio,
  );
  const left = resolveEdgeMetrics(
    h,
    r,
    config.edges.left,
    config.tabRatio,
    effectiveDepth,
    config.tabOffsetRatio,
  );

  const hasCustom = Boolean(top || right || bottom || left);
  const hasTab =
    (top && top.depth > 0) ||
    (right && right.depth > 0) ||
    (bottom && bottom.depth > 0) ||
    (left && left.depth > 0);
  const outsetPx = hasTab ? Math.ceil(effectiveDepth) + 6 : hasCustom ? 4 : 2;

  const commands: string[] = [`M ${r} 0`];

  // Top edge (left -> right, outward normal is -Y)
  if (top) {
    const d = top.depth;
    const s = top.shoulder;
    commands.push(
      `L ${top.tStart} 0`,
      `L ${top.tStart} ${roundCoord(-d + Math.sign(d) * s)}`,
      `Q ${top.tStart} ${roundCoord(-d)} ${roundCoord(top.tStart + s)} ${roundCoord(-d)}`,
      `L ${roundCoord(top.tEnd - s)} ${roundCoord(-d)}`,
      `Q ${top.tEnd} ${roundCoord(-d)} ${top.tEnd} ${roundCoord(-d + Math.sign(d) * s)}`,
      `L ${top.tEnd} 0`,
    );
  }
  commands.push(`L ${roundCoord(w - r)} 0`);
  if (r > 0) commands.push(`A ${r} ${r} 0 0 1 ${w} ${r}`);

  // Right edge (top -> bottom, outward normal is +X)
  if (right) {
    const d = right.depth;
    const s = right.shoulder;
    commands.push(
      `L ${w} ${right.tStart}`,
      `L ${roundCoord(w + d - Math.sign(d) * s)} ${right.tStart}`,
      `Q ${roundCoord(w + d)} ${right.tStart} ${roundCoord(w + d)} ${roundCoord(right.tStart + s)}`,
      `L ${roundCoord(w + d)} ${roundCoord(right.tEnd - s)}`,
      `Q ${roundCoord(w + d)} ${right.tEnd} ${roundCoord(w + d - Math.sign(d) * s)} ${right.tEnd}`,
      `L ${w} ${right.tEnd}`,
    );
  }
  commands.push(`L ${w} ${roundCoord(h - r)}`);
  if (r > 0) commands.push(`A ${r} ${r} 0 0 1 ${roundCoord(w - r)} ${h}`);

  // Bottom edge (right -> left, outward normal is +Y)
  if (bottom) {
    const d = bottom.depth;
    const s = bottom.shoulder;
    commands.push(
      `L ${bottom.tEnd} ${h}`,
      `L ${bottom.tEnd} ${roundCoord(h + d - Math.sign(d) * s)}`,
      `Q ${bottom.tEnd} ${roundCoord(h + d)} ${roundCoord(bottom.tEnd - s)} ${roundCoord(h + d)}`,
      `L ${roundCoord(bottom.tStart + s)} ${roundCoord(h + d)}`,
      `Q ${bottom.tStart} ${roundCoord(h + d)} ${bottom.tStart} ${roundCoord(h + d - Math.sign(d) * s)}`,
      `L ${bottom.tStart} ${h}`,
    );
  }
  commands.push(`L ${r} ${h}`);
  if (r > 0) commands.push(`A ${r} ${r} 0 0 1 0 ${roundCoord(h - r)}`);

  // Left edge (bottom -> top, outward normal is -X)
  if (left) {
    const d = left.depth;
    const s = left.shoulder;
    commands.push(
      `L 0 ${left.tEnd}`,
      `L ${roundCoord(-d + Math.sign(d) * s)} ${left.tEnd}`,
      `Q ${roundCoord(-d)} ${left.tEnd} ${roundCoord(-d)} ${roundCoord(left.tEnd - s)}`,
      `L ${roundCoord(-d)} ${roundCoord(left.tStart + s)}`,
      `Q ${roundCoord(-d)} ${left.tStart} ${roundCoord(-d + Math.sign(d) * s)} ${left.tStart}`,
      `L 0 ${left.tStart}`,
    );
  }
  commands.push(`L 0 ${r}`);
  if (r > 0) commands.push(`A ${r} ${r} 0 0 1 ${r} 0`);
  commands.push("Z");

  return {
    path: commands.join(" "),
    outsetPx,
    viewBox: `${-outsetPx} ${-outsetPx} ${w + outsetPx * 2} ${h + outsetPx * 2}`,
    svgWidth: w + outsetPx * 2,
    svgHeight: h + outsetPx * 2,
    hasCustomEdges: hasCustom,
    notchInset: {
      top: top && top.depth < 0 ? Math.abs(top.depth) : 0,
      right: right && right.depth < 0 ? Math.abs(right.depth) : 0,
      bottom: bottom && bottom.depth < 0 ? Math.abs(bottom.depth) : 0,
      left: left && left.depth < 0 ? Math.abs(left.depth) : 0,
    },
  };
}
