/**
 * @file features/iot/components/canvas/canvasViewportCulling/canvasCullingRenderer.ts
 * @description Applies cull bounds to canvas nodes and reveals nodes along animated paths.
 */

import type { CanvasSpatialIndex } from "../canvasSpatialIndex";
import type { CanvasViewport } from "../canvasTypes";
import {
  type CanvasNodeBounds,
  type CullBounds,
  computeCullBounds,
  isNodeCulled,
  isNodeInCullBounds,
  setNodeCulled,
} from "./canvasCullingDom";

const CANVAS_CULL_UPDATE_SCREEN_THRESHOLD_PX = 64;

export interface CanvasCullingState {
  nodes: CanvasNodeBounds[];
  spatialIndex: CanvasSpatialIndex | null;
  activeNodeIndices: number[];
  visibleNodes: Set<number>;
  nextVisibleNodes: Set<number>;
  latestViewport: CanvasViewport;
  containerWidth: number;
  containerHeight: number;
  lastCullLeft: number;
  lastCullTop: number;
  lastCullRight: number;
  lastCullBottom: number;
}

export interface CanvasAnimationRange {
  start: CanvasViewport;
  end: CanvasViewport;
  steps: number;
}

/** Checks whether the cull window moved enough to justify a visibility pass. */
export function hasCullWindowMoved(state: CanvasCullingState, bounds: CullBounds): boolean {
  const zoom = Math.max(0.001, state.latestViewport.zoom);
  const thresholdScreen = Math.min(
    CANVAS_CULL_UPDATE_SCREEN_THRESHOLD_PX,
    Math.max(24, Math.min(state.containerWidth, state.containerHeight) * 0.2),
  );
  const thresholdWorld = thresholdScreen / zoom;

  return (
    !Number.isFinite(state.lastCullLeft) ||
    Math.abs(bounds.left - state.lastCullLeft) >= thresholdWorld ||
    Math.abs(bounds.top - state.lastCullTop) >= thresholdWorld ||
    Math.abs(bounds.right - state.lastCullRight) >= thresholdWorld ||
    Math.abs(bounds.bottom - state.lastCullBottom) >= thresholdWorld
  );
}

function revealNode(
  state: CanvasCullingState,
  index: number,
  bounds: CullBounds,
  targetSet: Set<number>,
  onlyIfCulled: boolean,
): void {
  const node = state.nodes[index];

  if (!node || (onlyIfCulled && !isNodeCulled(node.element))) return;

  if (!isNodeInCullBounds(node, bounds)) return;

  targetSet.add(index);
  setNodeCulled(node.element, false);
}

/**
 * Reveals visible nodes and hides nodes that left the cull bounds. During an active
 * gesture, only newly entered nodes are revealed and hiding is deferred.
 */
export function applyCulling(
  state: CanvasCullingState,
  worldPlane: HTMLElement,
  force = false,
): void {
  const { spatialIndex, nodes } = state;
  if (!spatialIndex || nodes.length === 0) return;

  const isInteracting = worldPlane.dataset["sheetInteracting"] === "true";
  const bounds = computeCullBounds(state.latestViewport, state.containerWidth, state.containerHeight);

  if (!force && !hasCullWindowMoved(state, bounds)) return;

  state.lastCullLeft = bounds.left;
  state.lastCullTop = bounds.top;
  state.lastCullRight = bounds.right;
  state.lastCullBottom = bounds.bottom;

  // While actively panning/pinching, only reveal newly-entered nodes and defer
  // hiding off-screen nodes until interaction finishes to avoid mid-gesture churn.
  if (isInteracting && !force) {
    const revealEntering = (index: number) => {
      revealNode(state, index, bounds, state.visibleNodes, true);
    };

    spatialIndex.forEachCandidate(
      bounds.left,
      bounds.top,
      bounds.right,
      bounds.bottom,
      revealEntering,
    );

    for (let index = 0; index < state.activeNodeIndices.length; index++) {
      const nodeIndex = state.activeNodeIndices[index];
      if (nodeIndex !== undefined) revealEntering(nodeIndex);
    }

    return;
  }

  state.nextVisibleNodes.clear();

  const revealIfVisible = (index: number) => {
    revealNode(state, index, bounds, state.nextVisibleNodes, false);
  };

  spatialIndex.forEachCandidate(
    bounds.left,
    bounds.top,
    bounds.right,
    bounds.bottom,
    revealIfVisible,
  );

  for (let index = 0; index < state.activeNodeIndices.length; index++) {
    const nodeIndex = state.activeNodeIndices[index];
    if (nodeIndex !== undefined) revealIfVisible(nodeIndex);
  }

  for (const index of state.visibleNodes) {
    if (state.nextVisibleNodes.has(index)) continue;

    const node = state.nodes[index];
    if (node && !node.active) {
      setNodeCulled(node.element, true);
    }
  }

  const previousVisibleNodes = state.visibleNodes;
  state.visibleNodes = state.nextVisibleNodes;
  state.nextVisibleNodes = previousVisibleNodes;
}

/** Reveals every node crossed by the sampled camera path of a compositor animation. */
export function revealAnimationRange(
  state: CanvasCullingState,
  range: CanvasAnimationRange,
): void {
  const { spatialIndex, nodes } = state;
  if (!spatialIndex || nodes.length === 0) return;

  const { start, end, steps } = range;

  for (let step = 0; step <= steps; step++) {
    const progress = step / steps;

    const bounds = computeCullBounds(
      {
        x: start.x + (end.x - start.x) * progress,
        y: start.y + (end.y - start.y) * progress,
        zoom: start.zoom + (end.zoom - start.zoom) * progress,
      },
      state.containerWidth,
      state.containerHeight,
    );

    spatialIndex.forEachCandidate(bounds.left, bounds.top, bounds.right, bounds.bottom, (index) => {
      revealNode(state, index, bounds, state.visibleNodes, false);
    });
  }

  for (let index = 0; index < state.activeNodeIndices.length; index++) {
    const nodeIndex = state.activeNodeIndices[index];

    if (nodeIndex === undefined) continue;

    const node = state.nodes[nodeIndex];

    if (node) {
      state.visibleNodes.add(nodeIndex);
      setNodeCulled(node.element, false);
    }
  }
}
