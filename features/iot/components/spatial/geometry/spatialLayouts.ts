/**
 * @file features/iot/components/spatial/geometry/spatialLayouts.ts
 * @description Deterministic 2D Free Canvas -> 3D tabletop floor migration and
 * non-overlapping default tabletop layouts for segments and groups.
 */

import type { CanvasNodeRect } from "@/features/iot/components/canvas/canvasTypes";
import type { Segment } from "@/features/iot/hooks/store/types";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import type { SpatialNodeTransform, SpatialSubMode } from "../spatialTypes";
import {
  clampSpatialDimensions,
  resolveSpatialNodeKind,
  SPATIAL_BOUNDS,
  SPATIAL_GROUP_DEPTH,
  SPATIAL_PX_PER_UNIT,
  SPATIAL_SEGMENT_DEPTH,
  snapSpatialCoordinate,
  spatialGroupNodeId,
  spatialSegmentNodeId,
  type SpatialDimensions,
} from "./spatialCoordinates";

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
