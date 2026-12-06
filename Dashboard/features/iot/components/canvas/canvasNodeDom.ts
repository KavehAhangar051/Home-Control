import type { CSSProperties } from "react";
import type { CanvasNodeRect } from "./canvasTypes";

export type CanvasNodeDomStyle = CSSProperties & {
  "--canvas-node-x": string;
  "--canvas-node-y": string;
  "--canvas-node-width": string;
  "--canvas-node-height": string;
};

/**
 * Keep React's committed geometry while pointer frames update only CSS variables.
 */
export function getCanvasNodeDomStyle(rect: CanvasNodeRect): CanvasNodeDomStyle {
  return {
    transform: "translate3d(var(--canvas-node-x), var(--canvas-node-y), 0)",
    width: "var(--canvas-node-width)",
    height: "var(--canvas-node-height)",
    "--canvas-node-x": `${rect.x}px`,
    "--canvas-node-y": `${rect.y}px`,
    "--canvas-node-width": `${rect.width}px`,
    "--canvas-node-height": `${rect.height}px`,
  };
}

/** Resolve a node once at gesture start; selectors stay out of the frame loop. */
export function findCanvasNodeElement(nodeId: string): HTMLElement | null {
  if (typeof document === "undefined") return null;

  const escapeSelector = globalThis.CSS?.escape;

  if (escapeSelector) {
    return document.querySelector<HTMLElement>(
      `[data-canvas-node-id="${escapeSelector(nodeId)}"]`,
    );
  }

  const nodes = document.querySelectorAll<HTMLElement>("[data-canvas-node='true']");

  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].dataset.canvasNodeId === nodeId) return nodes[i];
  }

  return null;
}

function writePixelValue(element: HTMLElement, property: string, value: number): void {
  const nextValue = `${value}px`;

  if (element.style.getPropertyValue(property) !== nextValue) {
    element.style.setProperty(property, nextValue);
  }
}

/** Update only the compositor-facing position variables for an active drag. */
export function applyCanvasNodePositionToDom(
  element: HTMLElement | null,
  x: number,
  y: number,
): void {
  if (!element?.isConnected) return;

  writePixelValue(element, "--canvas-node-x", x);
  writePixelValue(element, "--canvas-node-y", y);
}

/** Update the complete committed geometry during a resize gesture. */
export function applyCanvasNodeRectToDom(
  element: HTMLElement | null,
  rect: CanvasNodeRect,
): void {
  if (!element?.isConnected) return;

  writePixelValue(element, "--canvas-node-x", rect.x);
  writePixelValue(element, "--canvas-node-y", rect.y);
  writePixelValue(element, "--canvas-node-width", rect.width);
  writePixelValue(element, "--canvas-node-height", rect.height);
}
