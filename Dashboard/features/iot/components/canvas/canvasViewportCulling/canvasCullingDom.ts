/**
 * @file features/iot/components/canvas/canvasViewportCulling/canvasCullingDom.ts
 * @description DOM bounds, visibility style and hit-test helpers for canvas viewport culling.
 */

import { hasInstanceOf } from "@/lib/capabilityProbe";
import type { CanvasViewport } from "../canvasTypes";

export interface CanvasNodeBounds {
  element: HTMLElement;
  x: number;
  y: number;
  width: number;
  height: number;
  active: boolean;
}

export interface CullBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const CANVAS_NODE_SELECTOR = "[data-canvas-node='true']";
const CANVAS_CULL_OVERSCAN = 0.65;

// Safe during SSR: the server reports false; the browser bundle probes its own environment.
export const SUPPORTS_CONTENT_VISIBILITY =
  typeof window !== "undefined" &&
  "CSS" in window &&
  "supports" in window.CSS &&
  window.CSS.supports("content-visibility", "auto") &&
  window.CSS.supports("content-visibility", "hidden");

export function computeCullBounds(
  viewport: CanvasViewport,
  containerWidth: number,
  containerHeight: number,
): CullBounds {
  const zoom = Math.max(0.001, viewport.zoom);
  const width = containerWidth / zoom;
  const height = containerHeight / zoom;
  const overscanX = Math.max(180, width * CANVAS_CULL_OVERSCAN);
  const overscanY = Math.max(180, height * CANVAS_CULL_OVERSCAN);

  return {
    left: -viewport.x / zoom - overscanX,
    top: -viewport.y / zoom - overscanY,
    right: (containerWidth - viewport.x) / zoom + overscanX,
    bottom: (containerHeight - viewport.y) / zoom + overscanY,
  };
}

export function isNodeInCullBounds(node: CanvasNodeBounds, bounds: CullBounds): boolean {
  if (node.active) return true;

  return !(
    node.x + node.width < bounds.left ||
    node.x > bounds.right ||
    node.y + node.height < bounds.top ||
    node.y > bounds.bottom
  );
}

export function isNodeCulled(element: HTMLElement): boolean {
  return element.dataset["canvasCulled"] === "true";
}

export function syncNodeIntrinsicSize(node: CanvasNodeBounds): void {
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
export function setNodeCulled(element: HTMLElement, culled: boolean): void {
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

export function clearNodeCullingStyles(element: HTMLElement): void {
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

export function readNodeBounds(element: HTMLElement): CanvasNodeBounds {
  return {
    element,
    x: Number(element.dataset["canvasNodeX"]) || 0,
    y: Number(element.dataset["canvasNodeY"]) || 0,
    width: Number(element.dataset["canvasNodeWidth"]) || 0,
    height: Number(element.dataset["canvasNodeHeight"]) || 0,
    active: element.dataset["canvasNodeActive"] === "true",
  };
}

export function containsCanvasNode(node: Node): boolean {
  const element = hasInstanceOf(node, Element) ? node : null;

  if (element === null) return false;

  return (
    element.matches(CANVAS_NODE_SELECTOR) || element.querySelector(CANVAS_NODE_SELECTOR) !== null
  );
}
