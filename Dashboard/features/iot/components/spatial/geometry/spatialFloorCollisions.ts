/**
 * @file features/iot/components/spatial/geometry/spatialFloorCollisions.ts
 * @description 2D horizontal floor AABB collision resolution for 3D tabletop blocks:
 * a directional BFS cascade phase followed by iterative relaxation.
 */

import type { SpatialNodeTransform } from "../spatialTypes";
import { roundSpatial } from "./spatialCoordinates";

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
