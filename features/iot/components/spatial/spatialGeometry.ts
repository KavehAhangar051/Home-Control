/**
 * @file features/iot/components/spatial/spatialGeometry.ts
 * @description Pure coordinate conversion between Z-up domain space and Three.js Y-up
 * renderer space, 3-axis (width, length, elevation height) snapping/clamping rules,
 * deterministic 2D Free Canvas -> 3D tabletop floor migration, non-overlapping default
 * tabletop layouts, and Fit All / Top View / Reset camera calculations.
 */

import type { CanvasNodeRect } from "@/features/iot/components/canvas/canvasTypes";
import type { Segment } from "@/features/iot/hooks/store/types";
import { isJsonNumber, isJsonObject, type JsonObject } from "@/lib/json";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import type {
  SpatialCameraState,
  SpatialNodeKind,
  SpatialNodeTransform,
  SpatialSubMode,
  SpatialVec3,
} from "./spatialTypes";

export const SPATIAL_SCHEMA_VERSION = 2;

/** 1 spatial world unit maps to 100 CSS pixels on the top UI face. */
export const SPATIAL_PX_PER_UNIT = 100;

/** Snap increment on the horizontal floor plane in world units. */
const SPATIAL_GRID_SNAP = 0.25;

/** Snap increment for 3D vertical height/elevation resizing in world units. */
const SPATIAL_HEIGHT_SNAP = 0.05;

/** Rounded corner radius in world units (0.14 = 14 CSS px matching card rounded-[14px]). */
export const SPATIAL_CORNER_RADIUS = 0.14;

/** Grounded rubberized base undercut thickness resting flush on Z = 0. */
export const SPATIAL_FOOT_HEIGHT = 0.024;

/** Default 3D vertical elevations (thickness rising off the floor) in world units. */
const SPATIAL_SEGMENT_DEPTH = 0.28;
const SPATIAL_GROUP_DEPTH = 0.34;

export const SPATIAL_DEFAULT_FOV = 40;
export const SPATIAL_MIN_CAMERA_DISTANCE = 2.4;
export const SPATIAL_MAX_CAMERA_DISTANCE = 48;

/** Oblique elevated tabletop perspective angles (radians). */
const SPATIAL_OBLIQUE_ELEVATION_RAD = 0.86; // ~49 deg architectural tabletop angle
const SPATIAL_OBLIQUE_AZIMUTH_RAD = 0.24; // ~14 deg perspective turn
const SPATIAL_TOP_ELEVATION_RAD = 1.42; // ~81 deg crisp bird's-eye plan view

const SPATIAL_BOUNDS = {
  segment: {
    minWidth: 1.76,
    maxWidth: 5.2,
    minHeight: 1.2,
    maxHeight: 4.2,
    minDepth: 0.14,
    maxDepth: 2.2,
    defaultWidth: 2.36,
    defaultHeight: 1.48,
    defaultDepth: SPATIAL_SEGMENT_DEPTH,
  },
  group: {
    minWidth: 2.8,
    maxWidth: 8.8,
    minHeight: 2.0,
    maxHeight: 7.2,
    minDepth: 0.16,
    maxDepth: 2.6,
    defaultWidth: 4.32,
    defaultHeight: 3.16,
    defaultDepth: SPATIAL_GROUP_DEPTH,
  },
} as const;

export function spatialSegmentNodeId(segmentId: string): string {
  return `segment:${segmentId}`;
}

export function spatialGroupNodeId(groupName: string): string {
  return `group:${groupName}`;
}

export interface ThreeCoordinates {
  x: number;
  y: number;
  z: number;
}

export interface SpatialDimensions {
  width: number;
  height: number;
  depth: number;
}

export function resolveSpatialNodeKind(nodeId: string): SpatialNodeKind {
  return nodeId.startsWith("group:") ? "group" : "segment";
}

/**
 * Converts a Z-up domain vector `(x, y, z)` to Three.js Y-up renderer coordinates `(tx, ty, tz)`.
 * Ground plane `z = 0` maps strictly to `ty = 0`.
 */
export function domainToThreeCoords(v: SpatialVec3): ThreeCoordinates {
  return { x: v.x, y: v.z, z: v.y };
}

/**
 * Converts Three.js Y-up renderer coordinates `(tx, ty, tz)` back to Z-up domain coordinates.
 */
export function threeToDomainCoords(v: ThreeCoordinates): SpatialVec3 {
  return {
    x: roundSpatial(v.x),
    y: roundSpatial(v.z),
    z: roundSpatial(v.y),
  };
}

function roundSpatial(value: number): number {
  if (!Number.isFinite(value)) return 0;

  return Math.round(value * 1000) * 0.001;
}

export function snapSpatialCoordinate(value: number, snapEnabled: boolean): number {
  if (!Number.isFinite(value)) return 0;

  if (!snapEnabled) return Math.round(value * 100) * 0.01;

  return Math.round(value * 4) * SPATIAL_GRID_SNAP;
}

function snapSpatialElevation(value: number, snapEnabled: boolean): number {
  if (!Number.isFinite(value)) return SPATIAL_SEGMENT_DEPTH;

  if (!snapEnabled) return Math.round(value * 100) * 0.01;

  return Math.round(value / SPATIAL_HEIGHT_SNAP) * SPATIAL_HEIGHT_SNAP;
}

export function clampSpatialDimensions(
  kind: SpatialNodeKind,
  width: number,
  height: number,
  depth?: number,
  snapEnabled = false,
): SpatialDimensions {
  const limits = SPATIAL_BOUNDS[kind];
  const rawW = Number.isFinite(width) ? width : limits.defaultWidth;
  const rawH = Number.isFinite(height) ? height : limits.defaultHeight;
  const rawD = depth !== undefined && Number.isFinite(depth) ? depth : limits.defaultDepth;

  const clampedW = Math.min(limits.maxWidth, Math.max(limits.minWidth, rawW));
  const clampedH = Math.min(limits.maxHeight, Math.max(limits.minHeight, rawH));
  const clampedD = Math.min(limits.maxDepth, Math.max(limits.minDepth, rawD));

  return {
    width: snapEnabled
      ? Math.min(limits.maxWidth, Math.max(limits.minWidth, snapSpatialCoordinate(clampedW, true)))
      : roundSpatial(clampedW),
    height: snapEnabled
      ? Math.min(
          limits.maxHeight,
          Math.max(limits.minHeight, snapSpatialCoordinate(clampedH, true)),
        )
      : roundSpatial(clampedH),
    depth: snapEnabled
      ? Math.min(limits.maxDepth, Math.max(limits.minDepth, snapSpatialElevation(clampedD, true)))
      : roundSpatial(clampedD),
  };
}

type SpatialTransformInput = Partial<SpatialNodeTransform> | JsonObject | null | undefined;

export function normalizeSpatialTransform(
  input: SpatialTransformInput,
  kind: SpatialNodeKind,
  fallback: SpatialNodeTransform,
  snapEnabled = false,
): SpatialNodeTransform {
  if (!isJsonObject(input)) {
    return { ...fallback, z: 0 };
  }

  const x = isJsonNumber(input.x) ? input.x : fallback.x;
  const y = isJsonNumber(input.y) ? input.y : fallback.y;

  const dims = clampSpatialDimensions(
    kind,
    isJsonNumber(input.width) ? input.width : fallback.width,
    isJsonNumber(input.height) ? input.height : fallback.height,
    isJsonNumber(input.depth) ? input.depth : fallback.depth,
    snapEnabled,
  );

  const order =
    isJsonNumber(input.order) && input.order >= 1 ? Math.round(input.order) : fallback.order;

  return {
    x: snapSpatialCoordinate(Math.max(-60, Math.min(60, x)), snapEnabled),
    y: snapSpatialCoordinate(Math.max(-60, Math.min(60, y)), snapEnabled),
    z: 0,
    width: dims.width,
    height: dims.height,
    depth: dims.depth,
    order,
  };
}

/**
 * Deterministically maps existing 2D Free Canvas rectangles onto the 3D tabletop floor (Z = 0),
 * centered cleanly around the origin with comfortable clearance for beveled 3D shadows.
 */
export function migrateCanvasNodesToSpatial(
  canvasNodes: Record<string, CanvasNodeRect>,
  subMode: SpatialSubMode,
) {
  const prefix = subMode === "groups" ? "group:" : "segment:";
  const ids: string[] = [];
  const rects: CanvasNodeRect[] = [];
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const id in canvasNodes) {
    if (!id.startsWith(prefix)) continue;

    const rect = canvasNodes[id];

    if (!rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.y)) continue;

    ids.push(id);
    rects.push(rect);
    const cx = rect.x + rect.width * 0.5;
    const cy = rect.y + rect.height * 0.5;

    if (cx < minX) minX = cx;

    if (cx > maxX) maxX = cx;

    if (cy < minY) minY = cy;

    if (cy > maxY) maxY = cy;
  }

  const count = ids.length;

  if (count === 0) return {};

  const centerX = (minX + maxX) * 0.5;
  const centerY = (minY + maxY) * 0.5;
  const invPxPerUnit = 1 / SPATIAL_PX_PER_UNIT;
  const worldScale = invPxPerUnit * 1.08;
  const result: Record<string, SpatialNodeTransform> = {};

  for (let i = 0; i < count; i++) {
    const id = ids[i]!;
    const rect = rects[i]!;
    const kind = resolveSpatialNodeKind(id);
    const cx = rect.x + rect.width * 0.5;
    const cy = rect.y + rect.height * 0.5;

    const worldX = snapSpatialCoordinate((cx - centerX) * worldScale, true);
    const worldY = snapSpatialCoordinate((cy - centerY) * worldScale, true);

    const dims = clampSpatialDimensions(
      kind,
      rect.width * invPxPerUnit,
      rect.height * invPxPerUnit,
      undefined,
      true,
    );

    result[id] = {
      x: worldX,
      y: worldY,
      z: 0,
      width: dims.width,
      height: dims.height,
      depth: dims.depth,
      order: Number.isFinite(rect.zIndex) && rect.zIndex >= 1 ? Math.round(rect.zIndex) : i + 1,
    };
  }

  return result;
}

/**
 * Builds deterministic non-overlapping tabletop 3D floor coordinates for all active
 * segments or groups, centered at `(0, 0, 0)` with generous breathing room for cast shadows.
 */
export function buildDefaultSpatialNodes(
  subMode: SpatialSubMode,
  groupsOrder: string[],
  segments: Segment[],
) {
  const nodes: Record<string, SpatialNodeTransform> = {};

  if (subMode === "groups") {
    const segmentCounts = new Map<string, number>();

    for (let i = 0; i < groupsOrder.length; i++) {
      segmentCounts.set(groupsOrder[i]!, 0);
    }

    for (let i = 0; i < segments.length; i++) {
      const key = resolveSegmentGroup(segments[i]!.group);
      segmentCounts.set(key, (segmentCounts.get(key) ?? 0) + 1);
    }

    const count = segmentCounts.size;

    if (count === 0) return nodes;

    const groupNames: string[] = [];
    const groupDims: SpatialDimensions[] = [];
    const cellW = 4.32;
    const gapX = 0.68;
    const gapY = 0.68;

    for (const [groupName, segCount] of segmentCounts) {
      groupNames.push(groupName);
      const internalRows = segCount > 2 ? (segCount + 1) >> 1 : 1;
      const rawH = Math.min(5.2, Math.max(2.32, 0.96 + internalRows * 1.2));
      groupDims.push(clampSpatialDimensions("group", cellW, rawH, SPATIAL_GROUP_DEPTH, true));
    }

    const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(count))));
    const rowCount = Math.ceil(count / cols);
    const rowMaxHeights: number[] = [];
    let totalHeight = rowCount > 1 ? (rowCount - 1) * gapY : 0;

    for (let r = 0; r < rowCount; r++) {
      let maxH = 0;
      const rowBase = r * cols;
      const rowEnd = rowBase + cols < count ? rowBase + cols : count;

      for (let idx = rowBase; idx < rowEnd; idx++) {
        const h = groupDims[idx]!.height;

        if (h > maxH) maxH = h;
      }

      rowMaxHeights.push(maxH);
      totalHeight += maxH;
    }

    let cursorY = -totalHeight * 0.5;
    const strideX = cellW + gapX;

    for (let r = 0; r < rowCount; r++) {
      const rowH = rowMaxHeights[r]!;
      const rowCenterY = snapSpatialCoordinate(cursorY + rowH * 0.5, true);
      const rowBase = r * cols;
      const colsInRow = count - rowBase < cols ? count - rowBase : cols;
      const halfSpan = (colsInRow - 1) * 0.5;

      for (let c = 0; c < colsInRow; c++) {
        const idx = rowBase + c;
        const dims = groupDims[idx]!;
        const x = (c - halfSpan) * strideX;

        nodes[spatialGroupNodeId(groupNames[idx]!)] = {
          x: snapSpatialCoordinate(x, true),
          y: rowCenterY,
          z: 0,
          width: dims.width,
          height: dims.height,
          depth: dims.depth,
          order: idx + 1,
        };
      }

      cursorY += rowH + gapY;
    }

    return nodes;
  }

  const count = segments.length;

  if (count === 0) return nodes;

  const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(count * 1.25))));
  const rows = Math.ceil(count / cols);
  const cardW = SPATIAL_BOUNDS.segment.defaultWidth;
  const cardH = SPATIAL_BOUNDS.segment.defaultHeight;
  const strideX = cardW + 0.5;
  const strideY = cardH + 0.5;
  const halfRows = (rows - 1) * 0.5;

  for (let i = 0; i < count; i++) {
    const seg = segments[i]!;
    const row = (i / cols) | 0;
    const col = i - row * cols;
    const remaining = count - row * cols;
    const colsInRow = remaining < cols ? remaining : cols;
    const x = (col - (colsInRow - 1) * 0.5) * strideX;
    const y = (row - halfRows) * strideY;

    nodes[spatialSegmentNodeId(seg.id)] = {
      x: snapSpatialCoordinate(x, true),
      y: snapSpatialCoordinate(y, true),
      z: 0,
      width: cardW,
      height: cardH,
      depth: SPATIAL_SEGMENT_DEPTH,
      order: i + 1,
    };
  }

  return nodes;
}

export interface SpatialBoundingBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  maxZ: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  radius: number;
}

function computeSpatialBounds(
  nodes: Record<string, SpatialNodeTransform>,
  visibleIds: readonly string[],
): SpatialBoundingBox {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = 0;
  let found = 0;

  for (let i = 0; i < visibleIds.length; i++) {
    const node = nodes[visibleIds[i]!];

    if (!node) continue;

    found += 1;
    // Lying flat on Z = 0: X footprint = width, Y footprint = height, vertical Z elevation = depth
    const hw = node.width * 0.5;
    const hh = node.height * 0.5;
    const lx = node.x - hw;
    const rx = node.x + hw;
    const ty = node.y - hh;
    const by = node.y + hh;

    if (lx < minX) minX = lx;

    if (rx > maxX) maxX = rx;

    if (ty < minY) minY = ty;

    if (by > maxY) maxY = by;

    if (node.depth > maxZ) maxZ = node.depth;
  }

  if (found === 0) {
    return {
      minX: -2,
      maxX: 2,
      minY: -1.6,
      maxY: 1.6,
      maxZ: 0.4,
      centerX: 0,
      centerY: 0,
      centerZ: 0.16,
      radius: 2.8,
    };
  }

  const centerX = (minX + maxX) * 0.5;
  const centerY = (minY + maxY) * 0.5;
  const centerZ = maxZ * 0.45 > 0.14 ? maxZ * 0.45 : 0.14;
  const spanHalfW = (maxX - minX) * 0.5;
  const spanHalfL = (maxY - minY) * 0.5;
  const spanHalfH = maxZ * 0.5;
  const halfW = spanHalfW > 1.2 ? spanHalfW : 1.2;
  const halfL = spanHalfL > 1.0 ? spanHalfL : 1.0;
  const halfH = spanHalfH > 0.25 ? spanHalfH : 0.25;
  const radius = Math.sqrt(halfW * halfW + halfL * halfL + halfH * halfH);

  return {
    minX,
    maxX,
    minY,
    maxY,
    maxZ,
    centerX: roundSpatial(centerX),
    centerY: roundSpatial(centerY),
    centerZ: roundSpatial(centerZ),
    radius: roundSpatial(radius),
  };
}

/**
 * Computes an oblique tabletop or crisp Top View perspective camera framing all visible 3D nodes.
 */
export function computeSpatialFitCamera(
  nodes: Record<string, SpatialNodeTransform>,
  visibleIds: readonly string[],
  viewportAspect: number,
  preset: "oblique" | "top" = "oblique",
  fov = SPATIAL_DEFAULT_FOV,
): SpatialCameraState {
  const bounds = computeSpatialBounds(nodes, visibleIds);
  const safeAspect = Number.isFinite(viewportAspect) && viewportAspect > 0.2 ? viewportAspect : 1.5;
  const vFovRad = (fov * Math.PI) / 180;
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * safeAspect);
  const limitingHalfFov = Math.min(vFovRad, hFovRad) / 2;

  const paddingFactor = safeAspect < 0.85 ? 1.32 : 1.18;
  const rawDistance = (bounds.radius / Math.sin(Math.max(0.2, limitingHalfFov))) * paddingFactor;

  const distance = Math.min(
    SPATIAL_MAX_CAMERA_DISTANCE * 0.85,
    Math.max(SPATIAL_MIN_CAMERA_DISTANCE + 1.4, rawDistance),
  );

  const elevation = preset === "top" ? SPATIAL_TOP_ELEVATION_RAD : SPATIAL_OBLIQUE_ELEVATION_RAD;
  const azimuth = preset === "top" ? 0 : SPATIAL_OBLIQUE_AZIMUTH_RAD;
  const horizontalDist = distance * Math.cos(elevation);

  const target: SpatialVec3 = {
    x: bounds.centerX,
    y: bounds.centerY,
    z: preset === "top" ? bounds.centerZ * 0.5 : bounds.centerZ,
  };

  const position: SpatialVec3 = {
    x: roundSpatial(target.x + horizontalDist * Math.sin(azimuth)),
    y: roundSpatial(target.y + horizontalDist * Math.cos(azimuth)),
    z: roundSpatial(Math.max(1.2, target.z + distance * Math.sin(elevation))),
  };

  return {
    position,
    target,
    fov,
    preset,
  };
}

export function isValidSpatialCameraState(input: unknown): input is SpatialCameraState {
  if (!isJsonObject(input) || !isJsonObject(input["position"]) || !isJsonObject(input["target"])) {
    return false;
  }

  const position = input["position"];
  const target = input["target"];

  return (
    isJsonNumber(position["x"]) &&
    isJsonNumber(position["y"]) &&
    isJsonNumber(position["z"]) &&
    position["z"] >= 0.35 &&
    isJsonNumber(target["x"]) &&
    isJsonNumber(target["y"]) &&
    isJsonNumber(target["z"]) &&
    isJsonNumber(input["fov"])
  );
}

/** Tactile clearance gap between beveled rounded chassis footprints on the horizontal floor. */
const SPATIAL_COLLISION_GAP = 0.09;

export interface ResolveSpatialCollisionsOptions {
  nodes: Record<string, SpatialNodeTransform>;
  visibleIds: readonly string[];
  anchorNodeId: string | null;
  moveDirX?: number;
  moveDirY?: number;
  maxFloorExtent?: number;
}

export interface ResolveSpatialCollisionsResult {
  nodes: Record<string, SpatialNodeTransform>;
  changedIds: string[];
}

// Reusable synchronous scratch buffers for spatial floor collision resolution (zero per-frame GC).
let collisionScratchCapacity = 0;
let collisionXs = new Float64Array(0);
let collisionYs = new Float64Array(0);
let collisionHalfWs = new Float64Array(0);
let collisionHalfHs = new Float64Array(0);
let collisionOrigXs = new Float64Array(0);
let collisionOrigYs = new Float64Array(0);
let collisionVisited = new Uint8Array(0);
let collisionQueue = new Int32Array(0);
const collisionActiveIds: string[] = [];

function ensureCollisionScratch(needed: number): void {
  if (needed <= collisionScratchCapacity) return;

  const nextCap = Math.max(32, needed * 2);
  collisionScratchCapacity = nextCap;
  collisionXs = new Float64Array(nextCap);
  collisionYs = new Float64Array(nextCap);
  collisionHalfWs = new Float64Array(nextCap);
  collisionHalfHs = new Float64Array(nextCap);
  collisionOrigXs = new Float64Array(nextCap);
  collisionOrigYs = new Float64Array(nextCap);
  collisionVisited = new Uint8Array(nextCap);
  collisionQueue = new Int32Array(nextCap);
}

function choosePushSign(delta: number, dirFallback: number, idxA: number, idxB: number): number {
  if (delta > 1e-4) return 1;

  if (delta < -1e-4) return -1;

  if (dirFallback > 1e-4) return 1;

  if (dirFallback < -1e-4) return -1;

  return idxB > idxA ? 1 : -1;
}

function clampFloorCoord(val: number, maxExtent: number): number {
  return val < -maxExtent ? -maxExtent : val > maxExtent ? maxExtent : val;
}

/**
 * Resolves 2D horizontal floor AABB collisions (`X, Y`) among visible 3D tabletop blocks.
 * When `anchorNodeId` is dragged or resized into another block, a directional BFS wave pushes
 * colliding blocks (and chains of blocks behind them) smoothly along the minimum-penetration
 * axis so two modules move together and never clip inside each other.
 */
export function resolveSpatialFloorCollisions({
  nodes,
  visibleIds,
  anchorNodeId,
  moveDirX = 0,
  moveDirY = 0,
  maxFloorExtent = 58,
}: ResolveSpatialCollisionsOptions): ResolveSpatialCollisionsResult {
  const visLen = visibleIds.length;

  if (visLen <= 1) {
    return { nodes, changedIds: [] };
  }

  ensureCollisionScratch(visLen);
  const xs = collisionXs;
  const ys = collisionYs;
  const halfWs = collisionHalfWs;
  const halfHs = collisionHalfHs;
  const origXs = collisionOrigXs;
  const origYs = collisionOrigYs;

  let count = 0;
  let anchorIndex = -1;

  for (let i = 0; i < visLen; i++) {
    const id = visibleIds[i]!;
    const node = nodes[id];

    if (!node) continue;

    if (id === anchorNodeId) {
      anchorIndex = count;
    }

    collisionActiveIds[count] = id;
    xs[count] = node.x;
    ys[count] = node.y;
    origXs[count] = node.x;
    origYs[count] = node.y;
    halfWs[count] = node.width * 0.5;
    halfHs[count] = node.height * 0.5;
    count++;
  }

  if (count <= 1) {
    return { nodes, changedIds: [] };
  }

  // Phase 1: Directional BFS cascade wave from the actively dragged/resized anchor block
  if (anchorIndex >= 0) {
    const visited = collisionVisited;
    const queue = collisionQueue;

    for (let i = 0; i < count; i++) {
      visited[i] = 0;
    }

    visited[anchorIndex] = 1;
    queue[0] = anchorIndex;
    let head = 0;
    let tail = 1;

    while (head < tail) {
      const a = queue[head++]!;
      const ax = xs[a]!;
      const ay = ys[a]!;
      const ahw = halfWs[a]! + SPATIAL_COLLISION_GAP;
      const ahh = halfHs[a]! + SPATIAL_COLLISION_GAP;

      for (let b = 0; b < count; b++) {
        if (b === a || visited[b]) continue;

        const minDistX = ahw + halfWs[b]!;
        const dx = xs[b]! - ax;
        const absDx = dx >= 0 ? dx : -dx;
        const overlapX = minDistX - absDx;

        if (overlapX <= 0.0005) continue;

        const minDistY = ahh + halfHs[b]!;
        const dy = ys[b]! - ay;
        const absDy = dy >= 0 ? dy : -dy;
        const overlapY = minDistY - absDy;

        if (overlapY <= 0.0005) continue;

        if (overlapX <= overlapY) {
          const sign = choosePushSign(dx, moveDirX, a, b);
          xs[b] = clampFloorCoord(ax + sign * minDistX, maxFloorExtent);
        } else {
          const sign = choosePushSign(dy, moveDirY, a, b);
          ys[b] = clampFloorCoord(ay + sign * minDistY, maxFloorExtent);
        }

        visited[b] = 1;
        queue[tail++] = b;
      }
    }
  }

  // Phase 2: Iterative relaxation to resolve any secondary branch overlaps cleanly
  const maxIterations = 14;

  for (let iter = 0; iter < maxIterations; iter++) {
    let hadOverlap = false;

    for (let i = 0; i < count; i++) {
      const ihw = halfWs[i]! + SPATIAL_COLLISION_GAP;
      const ihh = halfHs[i]! + SPATIAL_COLLISION_GAP;
      const iFixed = i === anchorIndex;

      for (let j = i + 1; j < count; j++) {
        const minDistX = ihw + halfWs[j]!;
        const dx = xs[j]! - xs[i]!;
        const absDx = dx >= 0 ? dx : -dx;
        const overlapX = minDistX - absDx;

        if (overlapX <= 0.0005) continue;

        const minDistY = ihh + halfHs[j]!;
        const dy = ys[j]! - ys[i]!;
        const absDy = dy >= 0 ? dy : -dy;
        const overlapY = minDistY - absDy;

        if (overlapY <= 0.0005) continue;

        hadOverlap = true;
        const jFixed = j === anchorIndex;

        if (overlapX <= overlapY) {
          const sign = choosePushSign(dx, moveDirX, i, j);

          if (iFixed) {
            xs[j] = clampFloorCoord(xs[i]! + sign * minDistX, maxFloorExtent);
          } else if (jFixed) {
            xs[i] = clampFloorCoord(xs[j]! - sign * minDistX, maxFloorExtent);
          } else {
            const shift = sign * overlapX * 0.5;
            xs[i] = clampFloorCoord(xs[i]! - shift, maxFloorExtent);
            xs[j] = clampFloorCoord(xs[j]! + shift, maxFloorExtent);
          }
        } else {
          const sign = choosePushSign(dy, moveDirY, i, j);

          if (iFixed) {
            ys[j] = clampFloorCoord(ys[i]! + sign * minDistY, maxFloorExtent);
          } else if (jFixed) {
            ys[i] = clampFloorCoord(ys[j]! - sign * minDistY, maxFloorExtent);
          } else {
            const shift = sign * overlapY * 0.5;
            ys[i] = clampFloorCoord(ys[i]! - shift, maxFloorExtent);
            ys[j] = clampFloorCoord(ys[j]! + shift, maxFloorExtent);
          }
        }
      }
    }

    if (!hadOverlap) break;
  }

  const changedIds: string[] = [];
  let nextNodes: Record<string, SpatialNodeTransform> | null = null;

  for (let i = 0; i < count; i++) {
    const nextX = roundSpatial(xs[i]!);
    const nextY = roundSpatial(ys[i]!);
    const diffX = nextX - origXs[i]!;
    const diffY = nextY - origYs[i]!;

    if (diffX > 0.0005 || diffX < -0.0005 || diffY > 0.0005 || diffY < -0.0005) {
      if (nextNodes === null) {
        nextNodes = { ...nodes };
      }

      const id = collisionActiveIds[i]!;
      const prev = nodes[id]!;
      nextNodes[id] = {
        x: nextX,
        y: nextY,
        z: 0,
        width: prev.width,
        height: prev.height,
        depth: prev.depth,
        order: prev.order,
      };
      changedIds.push(id);
    }
  }

  return {
    nodes: nextNodes ?? nodes,
    changedIds,
  };
}
