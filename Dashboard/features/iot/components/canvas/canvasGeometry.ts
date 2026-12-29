import type { Macro, Segment } from "@/features/iot/hooks/store/types";
import { getSegmentGroups } from "@/features/iot/utils/hwModuleUtils";
import type {
  CanvasNodeRect,
  CanvasSizePreset,
  CanvasSubMode,
  CanvasViewport,
} from "./canvasTypes";

const CANVAS_GRID_STEP = 16;
const CANVAS_MIN_ZOOM = 0.35;
const CANVAS_MAX_ZOOM = 2.0;
const CANVAS_STORAGE_VERSION = 1;

const WIRE_MIN_CONTROL_OFFSET = 56;
const WIRE_MAX_CONTROL_OFFSET = 180;
const FIT_DEFAULT_MIN_BOUNDS_WIDTH = 160;
const FIT_DEFAULT_MIN_BOUNDS_HEIGHT = 120;
const FIT_MIN_AVAILABLE_EXTENT = 120;
const FIT_DEFAULT_MAX_ZOOM = 1.15;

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

export function clampCanvasZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;

  const rounded = Math.round(zoom * 1000) * 0.001;

  return rounded < CANVAS_MIN_ZOOM
    ? CANVAS_MIN_ZOOM
    : rounded > CANVAS_MAX_ZOOM
      ? CANVAS_MAX_ZOOM
      : rounded;
}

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

function groupSegmentsByGroupName(
  groupsOrder: string[],
  segments: Segment[],
): Map<string, Segment[]> {
  const segmentsByGroup = new Map<string, Segment[]>();

  for (const groupName of groupsOrder) {
    segmentsByGroup.set(groupName, []);
  }

  for (const seg of segments) {
    const segGroups = getSegmentGroups(seg);

    for (const groupKey of segGroups) {
      const list = segmentsByGroup.get(groupKey);

      if (list) {
        list.push(seg);
      } else {
        segmentsByGroup.set(groupKey, [seg]);
      }
    }
  }

  return segmentsByGroup;
}

export type CanvasViewportTier = "mobile" | "tablet" | "desktop";

export function resolveCanvasViewportTier(width: number): CanvasViewportTier {
  if (width < 640) return "mobile";

  if (width < 1024) return "tablet";

  return "desktop";
}

function normalizeViewportTier(input: boolean | CanvasViewportTier): CanvasViewportTier {
  if (input === true) return "mobile";

  if (input === false) return "desktop";

  return input;
}

interface CanvasNodeRectMap {
  [nodeId: string]: CanvasNodeRect;
}

function buildDefaultGraphNodes(
  segmentsByGroup: Map<string, Segment[]>,
  tier: CanvasViewportTier,
): CanvasNodeRectMap {
  const nodes: CanvasNodeRectMap = {};
  let zCursor = 1;
  let currentY = 64;
  const isCompactTier = tier !== "desktop";
  const groupX = tier === "mobile" ? 336 : tier === "tablet" ? 448 : 688;
  const groupWidth = tier === "mobile" ? 224 : tier === "tablet" ? 256 : 272;
  const groupHeight = 160;
  const segWidth = isCompactTier ? 176 : 224;
  const segHeight = 128;
  const segGapX = 32;
  const segGapY = 16;
  const segCols = tier === "mobile" ? 1 : 2;

  for (const [groupName, groupSegments] of segmentsByGroup.entries()) {
    const gId = canvasGroupNodeId(groupName);
    const rows = Math.max(1, Math.ceil(groupSegments.length / segCols));
    const clusterHeight = Math.max(groupHeight, rows * segHeight + (rows - 1) * segGapY);

    const groupY = snapCanvasCoordinate(
      currentY + Math.max(0, Math.round((clusterHeight - groupHeight) / 2)),
      true,
    );

    nodes[gId] = {
      x: snapCanvasCoordinate(groupX, true),
      y: groupY,
      width: groupWidth,
      height: groupHeight,
      zIndex: zCursor++,
    };

    for (let i = 0; i < groupSegments.length; i++) {
      const seg = groupSegments[i];
      if (!seg) continue;
      const col = i % segCols;
      const row = Math.floor(i / segCols);
      const segX = groupX - 80 - (col + 1) * segWidth - col * segGapX;
      const segY = currentY + row * (segHeight + segGapY);

      nodes[canvasSegmentNodeId(seg.id)] = {
        x: snapCanvasCoordinate(segX, true),
        y: snapCanvasCoordinate(segY, true),
        width: segWidth,
        height: segHeight,
        zIndex: zCursor++,
      };
    }

    currentY += clusterHeight + 64;
  }

  return nodes;
}

function buildDefaultGroupContainerNodes(
  segmentsByGroup: Map<string, Segment[]>,
  groupsOrder: string[],
  tier: CanvasViewportTier,
): CanvasNodeRectMap {
  const nodes: CanvasNodeRectMap = {};
  let zCursor = 1;
  const cols = tier === "mobile" ? 1 : Math.min(2, Math.max(1, groupsOrder.length));
  const colWidth = tier === "mobile" ? 312 : tier === "tablet" ? 352 : 448;
  const gapX = tier === "desktop" ? 32 : 24;
  const gapY = tier === "mobile" ? 24 : 32;
  const originX = tier === "mobile" ? 32 : 48;
  const colHeights = Array.from({ length: cols }, () => 48);
  let idx = 0;

  for (const [groupName, groupSegments] of segmentsByGroup.entries()) {
    const col = idx % cols;
    const internalCols = tier === "desktop" ? 2 : 1;
    const rows = Math.max(1, Math.ceil(groupSegments.length / internalCols));
    const height = Math.min(640, Math.max(192, 80 + rows * 128));
    const x = originX + col * (colWidth + gapX);
    const y = colHeights[col] ?? 48;

    nodes[canvasGroupNodeId(groupName)] = {
      x: snapCanvasCoordinate(x, true),
      y: snapCanvasCoordinate(y, true),
      width: colWidth,
      height: snapCanvasCoordinate(height, true),
      zIndex: zCursor++,
    };

    colHeights[col] = y + height + gapY;
    idx++;
  }

  return nodes;
}

function buildDefaultFreeSegmentNodes(
  segments: Segment[],
  tier: CanvasViewportTier,
  macros: Macro[] = [],
): CanvasNodeRectMap {
  const nodes: CanvasNodeRectMap = {};
  let zCursor = 1;

  const totalItems = segments.length + macros.length;
  const cols =
    tier === "mobile"
      ? 2
      : tier === "tablet"
        ? Math.min(3, Math.max(2, Math.ceil(Math.sqrt(segments.length))))
        : Math.min(4, Math.max(2, Math.ceil(Math.sqrt(segments.length))));

  const cardWidth = tier === "mobile" ? 164 : tier === "tablet" ? 192 : 224;
  const cardHeight = tier === "mobile" ? 128 : 144;
  const gap = tier === "mobile" ? 16 : tier === "tablet" ? 24 : 32;
  const origin = tier === "mobile" ? 32 : 48;

  for (let i = 0; i < totalItems; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const rect = {
      x: snapCanvasCoordinate(origin + col * (cardWidth + gap), true),
      y: snapCanvasCoordinate(origin + row * (cardHeight + gap), true),
      width: cardWidth,
      height: cardHeight,
      zIndex: zCursor++,
    };

    if (i < segments.length) {
      const seg = segments[i];
      if (seg) nodes[canvasSegmentNodeId(seg.id)] = rect;
    } else {
      const macro = macros[i - segments.length];
      if (macro) nodes[canvasMacroNodeId(macro.id)] = rect;
    }
  }

  return nodes;
}

/**
 * Builds deterministic initial node positions and dimensions on the infinite sheet
 * for all three sub-modes ("graph" n8n mode, "groups" container mode, "segments" free mode)
 * calibrated for mobile, tablet, and desktop viewports.
 */
export function buildDefaultCanvasNodes(
  subMode: CanvasSubMode,
  groupsOrder: string[],
  segments: Segment[],
  isMobileOrTier: boolean | CanvasViewportTier = false,
  macros: Macro[] = [],
): Record<string, CanvasNodeRect> {
  const tier = normalizeViewportTier(isMobileOrTier);

  if (subMode === "segments") {
    return buildDefaultFreeSegmentNodes(segments, tier, macros);
  }

  const segmentsByGroup = groupSegmentsByGroupName(groupsOrder, segments);

  if (subMode === "graph") {
    return buildDefaultGraphNodes(segmentsByGroup, tier);
  }

  return buildDefaultGroupContainerNodes(segmentsByGroup, groupsOrder, tier);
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
