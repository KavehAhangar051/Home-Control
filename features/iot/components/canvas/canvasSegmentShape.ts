import { scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { resolveKvStorage } from "@/lib/localDb/indexedKv";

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

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;

  return value < min ? min : Math.min(value, max);
}

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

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

export function oppositeEdgeSide(side: CanvasSegmentEdgeSide): CanvasSegmentEdgeSide {
  switch (side) {
    case "top":
      return "bottom";
    case "bottom":
      return "top";
    case "left":
      return "right";
    case "right":
      return "left";
  }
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

/**
 * Safely parses a stored JSON map of segment shape configurations.
 * Invalid entries are skipped and numeric values are clamped into safe geometric ranges.
 */
export function parseCanvasSegmentShapes(raw: string | null | undefined): CanvasSegmentShapesMap {
  if (!raw) return {};

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    const result: CanvasSegmentShapesMap = {};

    for (const [nodeId, value] of Object.entries(parsed)) {
      if (!nodeId || !value || typeof value !== "object" || Array.isArray(value)) continue;

      const normalized = normalizeSegmentShapeConfig(value as Partial<CanvasSegmentShapeConfig>);

      if (!isDefaultSegmentShapeConfig(normalized)) {
        result[nodeId] = normalized;
      }
    }

    return result;
  } catch {
    return {};
  }
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

let memoryShapesCache: CanvasSegmentShapesMap | null = null;

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;

  return typeof window !== "undefined" ? resolveKvStorage() : null;
}

export function readStoredCanvasSegmentShapes(
  storage?: StorageLike | null,
): CanvasSegmentShapesMap {
  if (storage === undefined && memoryShapesCache !== null) {
    return memoryShapesCache;
  }

  const resolved = resolveStorage(storage);

  if (!resolved) return {};

  try {
    const raw = resolved.getItem(STORAGE_KEYS.CANVAS_SEGMENT_SHAPES);
    const parsed = parseCanvasSegmentShapes(raw);

    if (storage === undefined) memoryShapesCache = parsed;

    return parsed;
  } catch {
    return {};
  }
}

export function writeStoredCanvasSegmentShapes(
  shapes: CanvasSegmentShapesMap,
  storage?: StorageLike | null,
): void {
  const cleaned: CanvasSegmentShapesMap = {};

  for (const [nodeId, cfg] of Object.entries(shapes)) {
    const normalized = normalizeSegmentShapeConfig(cfg);

    if (!isDefaultSegmentShapeConfig(normalized)) {
      cleaned[nodeId] = normalized;
    }
  }

  if (storage === undefined) {
    memoryShapesCache = cleaned;
    scheduleIdleStorageWrite(STORAGE_KEYS.CANVAS_SEGMENT_SHAPES, () => JSON.stringify(cleaned));

    return;
  }

  const resolved = resolveStorage(storage);

  if (!resolved) return;

  try {
    resolved.setItem(STORAGE_KEYS.CANVAS_SEGMENT_SHAPES, JSON.stringify(cleaned));
  } catch {
    // Ignore storage write errors
  }
}
