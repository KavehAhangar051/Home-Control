/**
 * @file features/iot/components/spatial/geometry/spatialCoordinates.ts
 * @description Spatial world constants, node ids, Z-up <-> Three.js Y-up coordinate
 * conversion, snapping, dimension clamping and transform normalization.
 */

import { isJsonNumber, isJsonObject, type JsonObject } from "@/lib/json";
import type { SpatialNodeKind, SpatialNodeTransform, SpatialVec3 } from "../spatialTypes";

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
export const SPATIAL_SEGMENT_DEPTH = 0.28;
export const SPATIAL_GROUP_DEPTH = 0.34;

/** Shared width/height/depth limits used for every spatial node kind. */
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

/** Rounds a finite world coordinate to 0.001 precision; non-finite values become 0. */
export function roundSpatial(value: number): number {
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
