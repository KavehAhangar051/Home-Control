/**
 * @file features/iot/components/spatial/geometry/spatialCamera.ts
 * @description Perspective camera framing (oblique tabletop and top view) and
 * saved camera-state validation.
 */

import { isJsonNumber, isJsonObject } from "@/lib/json";
import type { SpatialCameraState, SpatialNodeTransform, SpatialVec3 } from "../spatialTypes";
import { roundSpatial } from "./spatialCoordinates";

export const SPATIAL_DEFAULT_FOV = 40;
export const SPATIAL_MIN_CAMERA_DISTANCE = 2.4;
export const SPATIAL_MAX_CAMERA_DISTANCE = 48;

/** Oblique elevated tabletop perspective angles (radians). */
const SPATIAL_OBLIQUE_ELEVATION_RAD = 0.86; // ~49 deg architectural tabletop angle
const SPATIAL_OBLIQUE_AZIMUTH_RAD = 0.24; // ~14 deg perspective turn
const SPATIAL_TOP_ELEVATION_RAD = 1.42; // ~81 deg crisp bird's-eye plan view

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
