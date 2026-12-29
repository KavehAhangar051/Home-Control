/**
 * @file features/iot/components/canvas/canvasViewportCulling.ts
 * @description Public entry point for per-world-plane canvas viewport culling.
 */

import type { CanvasViewport } from "./canvasTypes";
import {
  type CanvasViewportCuller,
  createCanvasViewportCuller,
} from "./canvasViewportCulling/canvasViewportCuller";

const cullers = new WeakMap<HTMLElement, CanvasViewportCuller>();

function getOrCreateCuller(
  container: HTMLElement,
  worldPlane: HTMLElement,
): CanvasViewportCuller {
  let culler = cullers.get(worldPlane);

  if (!culler) {
    culler = createCanvasViewportCuller(container, worldPlane);
    cullers.set(worldPlane, culler);
  }

  return culler;
}

/** Update node visibility from the camera without triggering React renders. */
export function updateCanvasNodeCulling(
  container: HTMLElement | null,
  worldPlane: HTMLElement | null,
  viewport: CanvasViewport,
): void {
  if (!container || !worldPlane) return;

  getOrCreateCuller(container, worldPlane).update(viewport);
}

/** Reveal the overscanned node corridor before a compositor-owned camera flight. */
export function prepareCanvasNodeCullingForPath(
  container: HTMLElement | null,
  worldPlane: HTMLElement | null,
  start: CanvasViewport,
  end: CanvasViewport,
): boolean {
  if (!container || !worldPlane) return true;

  return getOrCreateCuller(container, worldPlane).prepareAnimation(start, end);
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
