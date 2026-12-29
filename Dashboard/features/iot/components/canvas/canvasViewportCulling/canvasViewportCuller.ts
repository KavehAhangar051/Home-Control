/**
 * @file features/iot/components/canvas/canvasViewportCulling/canvasViewportCuller.ts
 * @description Creates and manages the DOM observers, refresh cycle and animation path culling for one world plane.
 */

import { hasInstanceOf, scheduleIdleWork } from "@/lib/capabilityProbe";
import { createCanvasSpatialIndex } from "../canvasSpatialIndex";
import type { CanvasViewport } from "../canvasTypes";
import {
  CANVAS_NODE_SELECTOR,
  type CanvasNodeBounds,
  clearNodeCullingStyles,
  computeCullBounds,
  containsCanvasNode,
  isNodeCulled,
  readNodeBounds,
  setNodeCulled,
  syncNodeIntrinsicSize,
} from "./canvasCullingDom";
import {
  applyCulling,
  type CanvasAnimationRange,
  type CanvasCullingState,
  hasCullWindowMoved,
  revealAnimationRange,
} from "./canvasCullingRenderer";

export interface CanvasViewportCuller {
  update: (viewport: CanvasViewport) => void;
  prepareAnimation: (start: CanvasViewport, end: CanvasViewport) => boolean;
  finishAnimation: (viewport: CanvasViewport) => void;
  dispose: () => void;
}

const CANVAS_CULL_IDLE_TIMEOUT_MS = 24;

/** Creates the culler that keeps one canvas world plane in sync with its container and viewport. */
export function createCanvasViewportCuller(
  container: HTMLElement,
  worldPlane: HTMLElement,
): CanvasViewportCuller {
  const state: CanvasCullingState = {
    nodes: [],
    spatialIndex: null,
    activeNodeIndices: [],
    visibleNodes: new Set<number>(),
    nextVisibleNodes: new Set<number>(),
    latestViewport: { x: 0, y: 0, zoom: 1 },
    containerWidth: container.clientWidth,
    containerHeight: container.clientHeight,
    lastCullLeft: Number.NaN,
    lastCullTop: Number.NaN,
    lastCullRight: Number.NaN,
    lastCullBottom: Number.NaN,
  };
  let cancelPendingCull = () => {};
  let animationRange: CanvasAnimationRange | null = null;

  const refresh = () => {
    cancelPendingCull();
    const previousNodes = state.nodes;
    const elements = worldPlane.querySelectorAll<HTMLElement>(CANVAS_NODE_SELECTOR);
    const nextNodes: CanvasNodeBounds[] = [];
    const nextActiveNodeIndices: number[] = [];

    for (let index = 0; index < elements.length; index++) {
      const el = elements[index];

      if (!el) continue;

      const node = readNodeBounds(el);
      syncNodeIntrinsicSize(node);
      nextNodes.push(node);

      if (node.active) nextActiveNodeIndices.push(index);
    }

    state.nodes = nextNodes;
    state.activeNodeIndices = nextActiveNodeIndices;
    state.spatialIndex = createCanvasSpatialIndex(nextNodes);
    state.visibleNodes.clear();
    state.nextVisibleNodes.clear();

    for (let index = 0; index < state.nodes.length; index++) {
      const node = state.nodes[index];

      if (node && !isNodeCulled(node.element)) {
        state.visibleNodes.add(index);
        setNodeCulled(node.element, false);
      }
    }

    for (let index = 0; index < previousNodes.length; index++) {
      const prevNode = previousNodes[index];

      if (!prevNode) continue;

      const element = prevNode.element;

      if (!element.isConnected) {
        clearNodeCullingStyles(element);
      }
    }

    if (animationRange) revealAnimationRange(state, animationRange);
    else applyCulling(state, worldPlane, true);
  };

  const syncContainerSize = (width: number, height: number) => {
    if (width === state.containerWidth && height === state.containerHeight) return;

    cancelPendingCull();
    state.containerWidth = width;
    state.containerHeight = height;

    if (animationRange) revealAnimationRange(state, animationRange);
    else applyCulling(state, worldPlane, true);
  };

  const observer =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver((records) => {
          for (const record of records) {
            const target = hasInstanceOf(record.target, Element) ? record.target : null;

            if (record.type === "attributes") {
              if (target?.matches(CANVAS_NODE_SELECTOR) === true) {
                refresh();

                return;
              }

              continue;
            }

            for (const node of record.addedNodes) {
              if (containsCanvasNode(node)) {
                refresh();

                return;
              }
            }

            for (const node of record.removedNodes) {
              if (containsCanvasNode(node)) {
                refresh();

                return;
              }
            }
          }
        })
      : null;

  observer?.observe(worldPlane, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [
      "data-canvas-node-x",
      "data-canvas-node-y",
      "data-canvas-node-width",
      "data-canvas-node-height",
      "data-canvas-node-active",
    ],
  });

  let cancelScheduledCull: (() => void) | null = null;

  cancelPendingCull = () => {
    cancelScheduledCull?.();
    cancelScheduledCull = null;
  };

  const scheduleCull = (rebuildIndex: boolean) => {
    if (cancelScheduledCull !== null) return;

    const run = () => {
      cancelScheduledCull = null;

      if (rebuildIndex) refresh();
      else applyCulling(state, worldPlane);
    };

    cancelScheduledCull = scheduleIdleWork(run, {
      idleTimeoutMs: CANVAS_CULL_IDLE_TIMEOUT_MS,
      fallbackDelayMs: 16,
    });
  };

  const prepareAnimation = (start: CanvasViewport, end: CanvasViewport): boolean => {
    if (!state.spatialIndex || state.nodes.length === 0) return true;

    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    const stepSize = Math.max(180, Math.min(state.containerWidth, state.containerHeight) * 0.5);
    const steps = Math.max(1, Math.ceil(distance / stepSize));

    if (steps > 32) return false;

    cancelPendingCull();
    animationRange = { start, end, steps };
    revealAnimationRange(state, animationRange);

    return true;
  };

  const finishAnimation = (viewport: CanvasViewport) => {
    cancelPendingCull();
    animationRange = null;
    state.latestViewport = viewport;
    applyCulling(state, worldPlane, true);
  };

  const resizeObserver =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver((entries) => {
          const entry = entries[0];

          if (entry) {
            syncContainerSize(entry.contentRect.width, entry.contentRect.height);
          }
        });

  const handleWindowResize = () => {
    syncContainerSize(container.clientWidth, container.clientHeight);
  };

  resizeObserver?.observe(container);

  if (!resizeObserver && typeof window !== "undefined") {
    window.addEventListener("resize", handleWindowResize, { passive: true });
  }

  refresh();

  return {
    update(viewport) {
      if (
        state.latestViewport.x === viewport.x &&
        state.latestViewport.y === viewport.y &&
        state.latestViewport.zoom === viewport.zoom
      ) {
        return;
      }

      state.latestViewport = viewport;

      if (animationRange) return;

      const bounds = computeCullBounds(
        state.latestViewport,
        state.containerWidth,
        state.containerHeight,
      );
      if (hasCullWindowMoved(state, bounds)) scheduleCull(!observer);
    },
    prepareAnimation,
    finishAnimation,
    dispose() {
      cancelPendingCull();
      animationRange = null;
      observer?.disconnect();
      resizeObserver?.disconnect();

      if (!resizeObserver && typeof window !== "undefined") {
        window.removeEventListener("resize", handleWindowResize);
      }

      for (let index = 0; index < state.nodes.length; index++) {
        const node = state.nodes[index];

        if (node) clearNodeCullingStyles(node.element);
      }

      state.nodes = [];
      state.activeNodeIndices = [];
      state.spatialIndex = null;
      state.visibleNodes.clear();
      state.nextVisibleNodes.clear();
    },
  };
}
