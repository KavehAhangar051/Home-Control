import { hasInstanceOf, scheduleIdleWork } from "@/lib/capabilityProbe";
import { type CanvasSpatialIndex, createCanvasSpatialIndex } from "./canvasSpatialIndex";
import type { CanvasViewport } from "./canvasTypes";

interface CanvasNodeBounds {
  element: HTMLElement;
  x: number;
  y: number;
  width: number;
  height: number;
  active: boolean;
}

interface CanvasViewportCuller {
  update: (viewport: CanvasViewport) => void;
  prepareAnimation: (start: CanvasViewport, end: CanvasViewport) => boolean;
  finishAnimation: (viewport: CanvasViewport) => void;
  dispose: () => void;
}

const cullers = new WeakMap<HTMLElement, CanvasViewportCuller>();
const CANVAS_NODE_SELECTOR = "[data-canvas-node='true']";
const CANVAS_CULL_OVERSCAN = 0.65;
const CANVAS_CULL_UPDATE_SCREEN_THRESHOLD_PX = 64;
const CANVAS_CULL_IDLE_TIMEOUT_MS = 24;

/** Whether the DOM on this platform can report mutations at all. */
function supportsMutationObserver(): boolean {
  return typeof MutationObserver !== "undefined";
}

/** Whether this browser can skip layout/paint for off-screen canvas nodes. */
function supportsContentVisibility(): boolean {
  if (typeof window === "undefined" || !("CSS" in window) || !("supports" in window.CSS)) {
    return false;
  }

  return (
    window.CSS.supports("content-visibility", "auto") &&
    window.CSS.supports("content-visibility", "hidden")
  );
}

// Safe during SSR: the server reports false; the browser bundle probes its own environment.
const SUPPORTS_CONTENT_VISIBILITY = supportsContentVisibility();

function isNodeCulled(element: HTMLElement): boolean {
  return element.dataset["canvasCulled"] === "true";
}

function syncNodeIntrinsicSize(node: CanvasNodeBounds): void {
  if (!SUPPORTS_CONTENT_VISIBILITY || node.width <= 0 || node.height <= 0) return;

  const intrinsic = `${node.width}px ${node.height}px`;

  if (node.element.style.containIntrinsicSize !== intrinsic) {
    node.element.style.containIntrinsicSize = intrinsic;
  }
}

/**
 * Hides off-screen canvas nodes without toggling `display: none`, avoiding layout
 * tree destruction and mid-gesture reflow spikes during touch pan & pinch.
 * Active nodes keep `content-visibility: auto` paired with `contain-intrinsic-size`
 * so browsers skip painting off-viewport overscan nodes automatically.
 */
function setNodeCulled(element: HTMLElement, culled: boolean): void {
  if (culled) {
    if (element.dataset["canvasCulled"] === "true") return;
    element.dataset["canvasCulled"] = "true";
    element.style.visibility = "hidden";
    element.style.pointerEvents = "none";

    if (SUPPORTS_CONTENT_VISIBILITY) {
      element.style.contentVisibility = "hidden";
    }
  } else {
    if (element.dataset["canvasCulled"] === "true") {
      delete element.dataset["canvasCulled"];
      element.style.visibility = "";
      element.style.pointerEvents = "";
    }

    if (SUPPORTS_CONTENT_VISIBILITY && element.style.contentVisibility !== "auto") {
      element.style.contentVisibility = "auto";
    }
  }
}

function clearNodeCullingStyles(element: HTMLElement): void {
  if (element.dataset["canvasCulled"] !== undefined) {
    delete element.dataset["canvasCulled"];
  }

  element.style.visibility = "";
  element.style.pointerEvents = "";

  if (SUPPORTS_CONTENT_VISIBILITY) {
    element.style.contentVisibility = "";
    element.style.containIntrinsicSize = "";
  }
}

function readNodeBounds(element: HTMLElement): CanvasNodeBounds {
  return {
    element,
    x: Number(element.dataset["canvasNodeX"]) || 0,
    y: Number(element.dataset["canvasNodeY"]) || 0,
    width: Number(element.dataset["canvasNodeWidth"]) || 0,
    height: Number(element.dataset["canvasNodeHeight"]) || 0,
    active: element.dataset["canvasNodeActive"] === "true",
  };
}

/** The element a DOM node stands for, when the node is an element at all. */
function readElement(node: Node): Element | null {
  return hasInstanceOf(node, Element) ? node : null;
}

function containsCanvasNode(node: Node): boolean {
  const element = readElement(node);

  if (element === null) return false;

  return (
    element.matches(CANVAS_NODE_SELECTOR) || element.querySelector(CANVAS_NODE_SELECTOR) !== null
  );
}

function createCanvasViewportCuller(
  container: HTMLElement,
  worldPlane: HTMLElement,
): CanvasViewportCuller {
  let nodes: CanvasNodeBounds[] = [];
  let spatialIndex: CanvasSpatialIndex | null = null;
  let activeNodeIndices: number[] = [];
  let visibleNodes = new Set<number>();
  let nextVisibleNodes = new Set<number>();
  let latestViewport: CanvasViewport = { x: 0, y: 0, zoom: 1 };
  let containerWidth = container.clientWidth;
  let containerHeight = container.clientHeight;
  let lastCullLeft = Number.NaN;
  let lastCullTop = Number.NaN;
  let lastCullRight = Number.NaN;
  let lastCullBottom = Number.NaN;
  let cancelPendingCull = () => {};
  let animationRange: { start: CanvasViewport; end: CanvasViewport; steps: number } | null = null;

  const hasCullWindowMoved = () => {
    const zoom = Math.max(0.001, latestViewport.zoom);
    const width = containerWidth / zoom;
    const height = containerHeight / zoom;
    const overscanX = Math.max(180, width * CANVAS_CULL_OVERSCAN);
    const overscanY = Math.max(180, height * CANVAS_CULL_OVERSCAN);
    const left = -latestViewport.x / zoom - overscanX;
    const top = -latestViewport.y / zoom - overscanY;
    const right = (containerWidth - latestViewport.x) / zoom + overscanX;
    const bottom = (containerHeight - latestViewport.y) / zoom + overscanY;

    const thresholdScreen = Math.min(
      CANVAS_CULL_UPDATE_SCREEN_THRESHOLD_PX,
      Math.max(24, Math.min(containerWidth, containerHeight) * 0.2),
    );

    const thresholdWorld = thresholdScreen / zoom;

    return (
      !Number.isFinite(lastCullLeft) ||
      Math.abs(left - lastCullLeft) >= thresholdWorld ||
      Math.abs(top - lastCullTop) >= thresholdWorld ||
      Math.abs(right - lastCullRight) >= thresholdWorld ||
      Math.abs(bottom - lastCullBottom) >= thresholdWorld
    );
  };

  const apply = (force = false) => {
    if (!spatialIndex || nodes.length === 0) return;

    const isInteracting = worldPlane.dataset["sheetInteracting"] === "true";
    const zoom = Math.max(0.001, latestViewport.zoom);
    const width = containerWidth / zoom;
    const height = containerHeight / zoom;
    const overscanX = Math.max(180, width * CANVAS_CULL_OVERSCAN);
    const overscanY = Math.max(180, height * CANVAS_CULL_OVERSCAN);
    const left = -latestViewport.x / zoom - overscanX;
    const top = -latestViewport.y / zoom - overscanY;
    const right = (containerWidth - latestViewport.x) / zoom + overscanX;
    const bottom = (containerHeight - latestViewport.y) / zoom + overscanY;

    if (!force && !hasCullWindowMoved()) return;

    lastCullLeft = left;
    lastCullTop = top;
    lastCullRight = right;
    lastCullBottom = bottom;

    // While actively panning/pinching, only reveal newly-entered nodes and defer
    // hiding off-screen nodes until interaction finishes to avoid mid-gesture churn.
    if (isInteracting && !force) {
      const revealEntering = (index: number) => {
        const node = nodes[index];

        if (!node || !isNodeCulled(node.element)) return;

        const visible =
          node.active ||
          !(
            node.x + node.width < left ||
            node.x > right ||
            node.y + node.height < top ||
            node.y > bottom
          );

        if (!visible) return;

        visibleNodes.add(index);
        setNodeCulled(node.element, false);
      };

      spatialIndex.forEachCandidate(left, top, right, bottom, revealEntering);

      for (let index = 0; index < activeNodeIndices.length; index++) {
        const nodeIndex = activeNodeIndices[index];
        if (nodeIndex !== undefined) revealEntering(nodeIndex);
      }

      return;
    }

    nextVisibleNodes.clear();

    const revealIfVisible = (index: number) => {
      const node = nodes[index];

      if (!node) return;

      const visible =
        node.active ||
        !(
          node.x + node.width < left ||
          node.x > right ||
          node.y + node.height < top ||
          node.y > bottom
        );

      if (!visible) return;

      nextVisibleNodes.add(index);
      setNodeCulled(node.element, false);
    };

    spatialIndex.forEachCandidate(left, top, right, bottom, revealIfVisible);

    for (let index = 0; index < activeNodeIndices.length; index++) {
      const nodeIndex = activeNodeIndices[index];
      if (nodeIndex !== undefined) revealIfVisible(nodeIndex);
    }

    for (const index of visibleNodes) {
      if (nextVisibleNodes.has(index)) continue;

      const node = nodes[index];

      if (node && !node.active) {
        setNodeCulled(node.element, true);
      }
    }

    const previousVisibleNodes = visibleNodes;
    visibleNodes = nextVisibleNodes;
    nextVisibleNodes = previousVisibleNodes;
  };

  const revealAnimationRange = () => {
    if (!animationRange || !spatialIndex || nodes.length === 0) return;

    const { start, end, steps } = animationRange;

    const revealCandidate = (
      index: number,
      left: number,
      top: number,
      right: number,
      bottom: number,
    ) => {
      const node = nodes[index];

      if (!node) return;

      const visible =
        node.active ||
        !(
          node.x + node.width < left ||
          node.x > right ||
          node.y + node.height < top ||
          node.y > bottom
        );

      if (!visible) return;

      visibleNodes.add(index);
      setNodeCulled(node.element, false);
    };

    for (let step = 0; step <= steps; step++) {
      const progress = step / steps;
      const zoom = Math.max(0.001, start.zoom + (end.zoom - start.zoom) * progress);
      const x = start.x + (end.x - start.x) * progress;
      const y = start.y + (end.y - start.y) * progress;
      const width = containerWidth / zoom;
      const height = containerHeight / zoom;
      const overscanX = Math.max(180, width * CANVAS_CULL_OVERSCAN);
      const overscanY = Math.max(180, height * CANVAS_CULL_OVERSCAN);
      const left = -x / zoom - overscanX;
      const top = -y / zoom - overscanY;
      const right = (containerWidth - x) / zoom + overscanX;
      const bottom = (containerHeight - y) / zoom + overscanY;

      spatialIndex.forEachCandidate(left, top, right, bottom, (index) => {
        revealCandidate(index, left, top, right, bottom);
      });
    }

    for (let index = 0; index < activeNodeIndices.length; index++) {
      const nodeIndex = activeNodeIndices[index];
      const node = nodeIndex !== undefined ? nodes[nodeIndex] : undefined;

      if (node) {
        visibleNodes.add(nodeIndex!);
        setNodeCulled(node.element, false);
      }
    }
  };

  const refresh = () => {
    cancelPendingCull();
    const previousNodes = nodes;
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

    nodes = nextNodes;
    activeNodeIndices = nextActiveNodeIndices;
    spatialIndex = createCanvasSpatialIndex(nodes);
    visibleNodes.clear();
    nextVisibleNodes.clear();

    for (let index = 0; index < nodes.length; index++) {
      const node = nodes[index];
      if (node && !isNodeCulled(node.element)) {
        visibleNodes.add(index);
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

    if (animationRange) revealAnimationRange();
    else apply(true);
  };

  const syncContainerSize = (width: number, height: number) => {
    if (width === containerWidth && height === containerHeight) return;

    cancelPendingCull();
    containerWidth = width;
    containerHeight = height;

    if (animationRange) revealAnimationRange();
    else apply(true);
  };

  const observer = supportsMutationObserver()
    ? new MutationObserver((records) => {
        for (const record of records) {
          const target = readElement(record.target);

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
      else apply();
    };

    cancelScheduledCull = scheduleIdleWork(run, {
      idleTimeoutMs: CANVAS_CULL_IDLE_TIMEOUT_MS,
      fallbackDelayMs: 16,
    });
  };

  const prepareAnimation = (start: CanvasViewport, end: CanvasViewport): boolean => {
    if (!spatialIndex || nodes.length === 0) return true;

    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    const stepSize = Math.max(180, Math.min(containerWidth, containerHeight) * 0.5);
    const steps = Math.max(1, Math.ceil(distance / stepSize));

    if (steps > 32) return false;

    cancelPendingCull();
    animationRange = { start, end, steps };
    revealAnimationRange();

    return true;
  };

  const finishAnimation = (viewport: CanvasViewport) => {
    cancelPendingCull();
    animationRange = null;
    latestViewport = viewport;
    apply(true);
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
        latestViewport.x === viewport.x &&
        latestViewport.y === viewport.y &&
        latestViewport.zoom === viewport.zoom
      ) {
        return;
      }

      latestViewport = viewport;

      if (animationRange) return;

      if (hasCullWindowMoved()) scheduleCull(!observer);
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

      for (let index = 0; index < nodes.length; index++) {
        const node = nodes[index];
        if (node) clearNodeCullingStyles(node.element);
      }

      nodes = [];
      activeNodeIndices = [];
      spatialIndex = null;
      visibleNodes.clear();
      nextVisibleNodes.clear();
    },
  };
}

/** Update node visibility from the camera without triggering React renders. */
export function updateCanvasNodeCulling(
  container: HTMLElement | null,
  worldPlane: HTMLElement | null,
  viewport: CanvasViewport,
): void {
  if (!container || !worldPlane) return;

  let culler = cullers.get(worldPlane);

  if (!culler) {
    culler = createCanvasViewportCuller(container, worldPlane);
    cullers.set(worldPlane, culler);
  }

  culler.update(viewport);
}

/** Reveal the overscanned node corridor before a compositor-owned camera flight. */
export function prepareCanvasNodeCullingForPath(
  container: HTMLElement | null,
  worldPlane: HTMLElement | null,
  start: CanvasViewport,
  end: CanvasViewport,
): boolean {
  if (!container || !worldPlane) return true;

  let culler = cullers.get(worldPlane);

  if (!culler) {
    culler = createCanvasViewportCuller(container, worldPlane);
    cullers.set(worldPlane, culler);
  }

  return culler.prepareAnimation(start, end);
}

export function finishCanvasNodeCullingAnimation(
  worldPlane: HTMLElement | null,
  viewport: CanvasViewport,
): void {
  if (!worldPlane) return;
  cullers.get(worldPlane)?.finishAnimation(viewport);
}

export function disposeCanvasNodeCulling(worldPlane: HTMLElement | null): void {
  if (!worldPlane) return;

  const culler = cullers.get(worldPlane);

  if (!culler) return;

  culler.dispose();
  cullers.delete(worldPlane);
}
