/**
 * @file features/iot/components/canvas/canvasGeometry/canvasGeometryLayout.ts
 * @description Deterministic default node layout for canvas graph, groups and
 * free-segment sub-modes across viewport tiers.
 */

import type { Macro, Segment } from "@/features/iot/hooks/store/types";
import { getSegmentGroups } from "@/features/iot/utils/hwModuleUtils";
import type { CanvasNodeRect, CanvasSubMode } from "../canvasTypes";
import { snapCanvasCoordinate } from "./canvasGeometryGrid";
import {
  canvasGroupNodeId,
  canvasMacroNodeId,
  canvasSegmentNodeId,
} from "./canvasGeometryIds";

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
