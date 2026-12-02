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
export const SPATIAL_GRID_SNAP = 0.25;

/** Snap increment for 3D vertical height/elevation resizing in world units. */
export const SPATIAL_HEIGHT_SNAP = 0.05;

/** Rounded corner radius in world units (0.14 = 14 CSS px matching card rounded-[14px]). */
export const SPATIAL_CORNER_RADIUS = 0.14;

/** Grounded rubberized base undercut thickness resting flush on Z = 0. */
export const SPATIAL_FOOT_HEIGHT = 0.024;

/** Default 3D vertical elevations (thickness rising off the floor) in world units. */
export const SPATIAL_SEGMENT_DEPTH = 0.28;
export const SPATIAL_GROUP_DEPTH = 0.34;

export const SPATIAL_DEFAULT_FOV = 40;
export const SPATIAL_MIN_CAMERA_DISTANCE = 2.4;
export const SPATIAL_MAX_CAMERA_DISTANCE = 48;

/** Oblique elevated tabletop perspective angles (radians). */
export const SPATIAL_OBLIQUE_ELEVATION_RAD = 0.86; // ~49 deg architectural tabletop angle
export const SPATIAL_OBLIQUE_AZIMUTH_RAD = 0.24; // ~14 deg perspective turn
export const SPATIAL_TOP_ELEVATION_RAD = 1.42; // ~81 deg crisp bird's-eye plan view

export const SPATIAL_BOUNDS = {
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

export function roundSpatial(value: number): number {
  if (!Number.isFinite(value)) return 0;

  return Math.round(value * 1000) / 1000;
}

export function snapSpatialCoordinate(value: number, snapEnabled: boolean): number {
  if (!Number.isFinite(value)) return 0;

  if (!snapEnabled) return Math.round(value * 100) / 100;

  return Math.round(value / SPATIAL_GRID_SNAP) * SPATIAL_GRID_SNAP;
}

export function snapSpatialElevation(value: number, snapEnabled: boolean): number {
  if (!Number.isFinite(value)) return SPATIAL_SEGMENT_DEPTH;

  if (!snapEnabled) return Math.round(value * 100) / 100;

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
  const entries = Object.entries(canvasNodes).filter(([id, rect]) => {
    if (!rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.y)) return false;

    return subMode === "groups" ? id.startsWith("group:") : id.startsWith("segment:");
  });

  if (entries.length === 0) return {};

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < entries.length; i++) {
    const rect = entries[i][1];
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    minX = Math.min(minX, cx);
    maxX = Math.max(maxX, cx);
    minY = Math.min(minY, cy);
    maxY = Math.max(maxY, cy);
  }

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const scaleFactor = 1.08;
  const result: Record<string, SpatialNodeTransform> = {};

  for (let i = 0; i < entries.length; i++) {
    const [id, rect] = entries[i];
    const kind = resolveSpatialNodeKind(id);
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;

    const worldX = snapSpatialCoordinate(
      ((cx - centerX) / SPATIAL_PX_PER_UNIT) * scaleFactor,
      true,
    );

    const worldY = snapSpatialCoordinate(
      ((cy - centerY) / SPATIAL_PX_PER_UNIT) * scaleFactor,
      true,
    );

    const dims = clampSpatialDimensions(
      kind,
      rect.width / SPATIAL_PX_PER_UNIT,
      rect.height / SPATIAL_PX_PER_UNIT,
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

    for (const g of groupsOrder) {
      segmentCounts.set(g, 0);
    }

    for (const seg of segments) {
      const key = resolveSegmentGroup(seg.group);
      segmentCounts.set(key, (segmentCounts.get(key) ?? 0) + 1);
    }

    const groupNames = Array.from(segmentCounts.keys());
    const count = groupNames.length;

    if (count === 0) return nodes;

    const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(count))));
    const cellW = 4.32;
    const gapX = 0.68;
    const gapY = 0.68;

    const heights = groupNames.map((groupName) => {
      const segCount = segmentCounts.get(groupName) ?? 0;
      const internalRows = Math.max(1, Math.ceil(segCount / 2));
      const rawH = Math.min(5.2, Math.max(2.32, 0.96 + internalRows * 1.2));

      return clampSpatialDimensions("group", cellW, rawH, SPATIAL_GROUP_DEPTH, true).height;
    });

    const rowCount = Math.ceil(count / cols);
    const rowMaxHeights: number[] = [];

    for (let r = 0; r < rowCount; r++) {
      let maxH = 0;

      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;

        if (idx < count) {
          maxH = Math.max(maxH, heights[idx]);
        }
      }

      rowMaxHeights.push(maxH);
    }

    const totalHeight =
      rowMaxHeights.reduce((acc, h) => acc + h, 0) + Math.max(0, rowCount - 1) * gapY;

    let cursorY = -totalHeight / 2;

    for (let r = 0; r < rowCount; r++) {
      const rowH = rowMaxHeights[r];
      const rowCenterY = cursorY + rowH / 2;
      const colsInRow = Math.min(cols, count - r * cols);

      for (let c = 0; c < colsInRow; c++) {
        const idx = r * cols + c;
        const groupName = groupNames[idx];
        const x = (c - (colsInRow - 1) / 2) * (cellW + gapX);

        const dims = clampSpatialDimensions(
          "group",
          cellW,
          heights[idx],
          SPATIAL_GROUP_DEPTH,
          true,
        );

        nodes[spatialGroupNodeId(groupName)] = {
          x: snapSpatialCoordinate(x, true),
          y: snapSpatialCoordinate(rowCenterY, true),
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
  const gapX = 0.5;
  const gapY = 0.5;

  for (let i = 0; i < count; i++) {
    const seg = segments[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const colsInRow = Math.min(cols, count - row * cols);
    const x = (col - (colsInRow - 1) / 2) * (cardW + gapX);
    const y = (row - (rows - 1) / 2) * (cardH + gapY);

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

export function computeSpatialBounds(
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
    const node = nodes[visibleIds[i]];

    if (!node) continue;

    found += 1;
    // Lying flat on Z = 0: X footprint = width, Y footprint = height, vertical Z elevation = depth
    minX = Math.min(minX, node.x - node.width / 2);
    maxX = Math.max(maxX, node.x + node.width / 2);
    minY = Math.min(minY, node.y - node.height / 2);
    maxY = Math.max(maxY, node.y + node.height / 2);
    maxZ = Math.max(maxZ, node.depth);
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

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const centerZ = Math.max(0.14, maxZ * 0.45);
  const halfW = Math.max(1.2, (maxX - minX) / 2);
  const halfL = Math.max(1.0, (maxY - minY) / 2);
  const halfH = Math.max(0.25, maxZ / 2);
  const radius = Math.hypot(halfW, halfL, halfH);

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
  if (!isJsonObject(input) || !isJsonObject(input.position) || !isJsonObject(input.target)) {
    return false;
  }

  const position = input.position;
  const target = input.target;

  return (
    isJsonNumber(position.x) &&
    isJsonNumber(position.y) &&
    isJsonNumber(position.z) &&
    position.z >= 0.35 &&
    isJsonNumber(target.x) &&
    isJsonNumber(target.y) &&
    isJsonNumber(target.z) &&
    isJsonNumber(input.fov)
  );
}

/** Tactile clearance gap between beveled rounded chassis footprints on the horizontal floor. */
export const SPATIAL_COLLISION_GAP = 0.09;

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
  const activeIds = visibleIds.filter((id) => Boolean(nodes[id]));

  if (activeIds.length <= 1) {
    return { nodes, changedIds: [] };
  }

  const count = activeIds.length;
  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  const halfWs = new Float64Array(count);
  const halfHs = new Float64Array(count);
  const origXs = new Float64Array(count);
  const origYs = new Float64Array(count);
  const idToIndex = new Map<string, number>();

  for (let i = 0; i < count; i++) {
    const id = activeIds[i];
    const node = nodes[id];
    idToIndex.set(id, i);
    xs[i] = node.x;
    ys[i] = node.y;
    origXs[i] = node.x;
    origYs[i] = node.y;
    halfWs[i] = node.width / 2;
    halfHs[i] = node.height / 2;
  }

  const anchorIndex = anchorNodeId !== null ? (idToIndex.get(anchorNodeId) ?? -1) : -1;
  const clampFloor = (val: number) => Math.max(-maxFloorExtent, Math.min(maxFloorExtent, val));

  const chooseSign = (delta: number, dirFallback: number, idxA: number, idxB: number) => {
    if (Math.abs(delta) > 1e-4) return delta > 0 ? 1 : -1;

    if (Math.abs(dirFallback) > 1e-4) return dirFallback > 0 ? 1 : -1;

    return idxB > idxA ? 1 : -1;
  };

  // Phase 1: Directional BFS cascade wave from the actively dragged/resized anchor block
  if (anchorIndex >= 0) {
    const visited = new Uint8Array(count);
    const queue: number[] = [anchorIndex];
    visited[anchorIndex] = 1;

    let head = 0;

    while (head < queue.length) {
      const a = queue[head++];

      for (let b = 0; b < count; b++) {
        if (b === a || visited[b]) continue;

        const minDistX = halfWs[a] + halfWs[b] + SPATIAL_COLLISION_GAP;
        const minDistY = halfHs[a] + halfHs[b] + SPATIAL_COLLISION_GAP;
        const dx = xs[b] - xs[a];
        const dy = ys[b] - ys[a];
        const overlapX = minDistX - Math.abs(dx);
        const overlapY = minDistY - Math.abs(dy);

        if (overlapX > 0.0005 && overlapY > 0.0005) {
          if (overlapX <= overlapY) {
            const sign = chooseSign(dx, moveDirX, a, b);
            xs[b] = clampFloor(xs[a] + sign * minDistX);
          } else {
            const sign = chooseSign(dy, moveDirY, a, b);
            ys[b] = clampFloor(ys[a] + sign * minDistY);
          }

          visited[b] = 1;
          queue.push(b);
        }
      }
    }
  }

  // Phase 2: Iterative relaxation to resolve any secondary branch overlaps cleanly
  const maxIterations = 14;

  for (let iter = 0; iter < maxIterations; iter++) {
    let hadOverlap = false;

    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const minDistX = halfWs[i] + halfWs[j] + SPATIAL_COLLISION_GAP;
        const minDistY = halfHs[i] + halfHs[j] + SPATIAL_COLLISION_GAP;
        const dx = xs[j] - xs[i];
        const dy = ys[j] - ys[i];
        const overlapX = minDistX - Math.abs(dx);
        const overlapY = minDistY - Math.abs(dy);

        if (overlapX <= 0.0005 || overlapY <= 0.0005) continue;

        hadOverlap = true;
        const iFixed = i === anchorIndex;
        const jFixed = j === anchorIndex;

        if (overlapX <= overlapY) {
          const sign = chooseSign(dx, moveDirX, i, j);

          if (iFixed) {
            xs[j] = clampFloor(xs[i] + sign * minDistX);
          } else if (jFixed) {
            xs[i] = clampFloor(xs[j] - sign * minDistX);
          } else {
            const shift = overlapX * 0.5;
            xs[i] = clampFloor(xs[i] - sign * shift);
            xs[j] = clampFloor(xs[j] + sign * shift);
          }
        } else {
          const sign = chooseSign(dy, moveDirY, i, j);

          if (iFixed) {
            ys[j] = clampFloor(ys[i] + sign * minDistY);
          } else if (jFixed) {
            ys[i] = clampFloor(ys[j] - sign * minDistY);
          } else {
            const shift = overlapY * 0.5;
            ys[i] = clampFloor(ys[i] - sign * shift);
            ys[j] = clampFloor(ys[j] + sign * shift);
          }
        }
      }
    }

    if (!hadOverlap) break;
  }

  const changedIds: string[] = [];
  let nextNodes: Record<string, SpatialNodeTransform> | null = null;

  for (let i = 0; i < count; i++) {
    const nextX = roundSpatial(xs[i]);
    const nextY = roundSpatial(ys[i]);

    if (Math.abs(nextX - origXs[i]) > 0.0005 || Math.abs(nextY - origYs[i]) > 0.0005) {
      if (!nextNodes) {
        nextNodes = { ...nodes };
      }

      const id = activeIds[i];
      nextNodes[id] = {
        ...nodes[id],
        x: nextX,
        y: nextY,
        z: 0,
      };
      changedIds.push(id);
    }
  }

  return {
    nodes: nextNodes ?? nodes,
    changedIds,
  };
}
