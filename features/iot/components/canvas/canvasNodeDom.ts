import type { CSSProperties } from "react";
import type { CanvasNodeRect } from "./canvasTypes";

export type CanvasNodeDomStyle = CSSProperties & {
  "--canvas-node-x": string;
  "--canvas-node-y": string;
  "--canvas-node-width": string;
  "--canvas-node-height": string;
  "--canvas-node-rotate"?: string;
};

/**
 * Keep React's committed geometry while pointer frames update only CSS variables.
 */
export function getCanvasNodeDomStyle(rect: CanvasNodeRect, rotationDeg = 0): CanvasNodeDomStyle {
  const hasRotation = Number.isFinite(rotationDeg) && Math.abs(rotationDeg) >= 0.01;

  return {
    transform: hasRotation
      ? "translate(var(--canvas-node-x), var(--canvas-node-y)) rotate(var(--canvas-node-rotate))"
      : "translate(var(--canvas-node-x), var(--canvas-node-y))",
    transformOrigin: hasRotation ? "center center" : undefined,
    width: "var(--canvas-node-width)",
    height: "var(--canvas-node-height)",
    "--canvas-node-x": `${rect.x}px`,
    "--canvas-node-y": `${rect.y}px`,
    "--canvas-node-width": `${rect.width}px`,
    "--canvas-node-height": `${rect.height}px`,
    ...(hasRotation ? { "--canvas-node-rotate": `${rotationDeg}deg` } : {}),
  };
}

/** Resolve a node once at gesture start; selectors stay out of the frame loop. */
export function findCanvasNodeElement(nodeId: string): HTMLElement | null {
  if (typeof document === "undefined") return null;

  const escapeSelector = globalThis.CSS?.escape;

  if (escapeSelector) {
    return document.querySelector<HTMLElement>(`[data-canvas-node-id="${escapeSelector(nodeId)}"]`);
  }

  const nodes = document.querySelectorAll<HTMLElement>("[data-canvas-node='true']");

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node && node.dataset["canvasNodeId"] === nodeId) return node;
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
export function applyCanvasNodeRectToDom(element: HTMLElement | null, rect: CanvasNodeRect): void {
  if (!element?.isConnected) return;

  writePixelValue(element, "--canvas-node-x", rect.x);
  writePixelValue(element, "--canvas-node-y", rect.y);
  writePixelValue(element, "--canvas-node-width", rect.width);
  writePixelValue(element, "--canvas-node-height", rect.height);
}

/** Update node rotation angle imperatively during a rotation-handle drag. */
export function applyCanvasNodeRotationToDom(
  element: HTMLElement | null,
  rotationDeg: number,
): void {
  if (!element?.isConnected) return;

  const hasRotation = Number.isFinite(rotationDeg) && Math.abs(rotationDeg) >= 0.01;

  if (!hasRotation) {
    element.style.removeProperty("--canvas-node-rotate");
    element.style.transform = "translate(var(--canvas-node-x), var(--canvas-node-y))";
    element.style.removeProperty("transform-origin");

    return;
  }

  const nextValue = `${rotationDeg}deg`;

  if (element.style.getPropertyValue("--canvas-node-rotate") !== nextValue) {
    element.style.setProperty("--canvas-node-rotate", nextValue);
  }

  element.style.transform =
    "translate(var(--canvas-node-x), var(--canvas-node-y)) rotate(var(--canvas-node-rotate))";
  element.style.transformOrigin = "center center";
}
