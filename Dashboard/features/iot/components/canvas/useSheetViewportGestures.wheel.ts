import type * as React from "react";
import { dashboardFrames } from "@/lib/dashboardFrames";
import type { SheetViewportAnimator } from "./sheetViewportAnimator";
import type { ContainerRectSnapshot, SheetWheelZoomHandle } from "./useSheetViewportGestures.types";

export interface SheetWheelZoomParams {
  el: HTMLElement;
  containerRectRef: React.RefObject<ContainerRectSnapshot | null>;
  cachedReadoutsRef: React.RefObject<HTMLElement[] | null>;
  animatorRef: React.RefObject<SheetViewportAnimator | null>;
  primeReadoutCache: () => void;
}

/**
 * rAF-batched wheel-to-focal-zoom handler. Scrollable canvas children keep their
 * native scroll; plain wheel deltas zoom around the cursor position.
 */
export function installSheetWheelZoom(params: SheetWheelZoomParams): SheetWheelZoomHandle {
  const { el, containerRectRef, cachedReadoutsRef, animatorRef, primeReadoutCache } = params;

  let wheelRafId: number | null = null;
  let pendingWheelDelta = 0;
  let pendingWheelClientX = 0;
  let pendingWheelClientY = 0;
  let wheelRectCachedAt = 0;

  const cancelWheelFrame = () => {
    if (wheelRafId !== null) {
      dashboardFrames.cancel(wheelRafId);
      wheelRafId = null;
    }

    pendingWheelDelta = 0;
  };

  const invalidateWheelRectCache = () => {
    wheelRectCachedAt = 0;
  };

  const flushWheelZoom = () => {
    wheelRafId = null;

    if (pendingWheelDelta === 0) return;

    const delta = pendingWheelDelta;
    pendingWheelDelta = 0;

    const readouts = cachedReadoutsRef.current;

    if (!readouts || readouts.length === 0 || !readouts[0]?.isConnected) {
      primeReadoutCache();
    }

    const now = performance.now();
    let cachedRect = containerRectRef.current;

    if (!cachedRect || now - wheelRectCachedAt > 250) {
      const rect = el.getBoundingClientRect();
      cachedRect = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      containerRectRef.current = cachedRect;
      wheelRectCachedAt = now;
    }

    const anchorX = pendingWheelClientX - cachedRect.left;
    const anchorY = pendingWheelClientY - cachedRect.top;

    animatorRef.current?.queueSmoothFocalZoom(delta, anchorX, anchorY);
  };

  const onWheel = (e: WheelEvent) => {
    // SAFETY: WheelEvent target in DOM is an Element/HTMLElement
    const target = e.target as HTMLElement | null;
    const scrollArea = target?.closest<HTMLElement>("[data-canvas-scroll-area='true']");

    if (
      scrollArea &&
      scrollArea.scrollHeight > scrollArea.clientHeight + 2 &&
      !e.ctrlKey &&
      !e.metaKey
    ) {
      return;
    }

    e.preventDefault();
    pendingWheelDelta += e.deltaY < 0 ? 0.11 : -0.11;
    pendingWheelClientX = e.clientX;
    pendingWheelClientY = e.clientY;

    if (wheelRafId === null) {
      wheelRafId = dashboardFrames.request(flushWheelZoom);
    }
  };

  el.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("resize", invalidateWheelRectCache, { passive: true });

  return {
    cancelPending: cancelWheelFrame,
    detach: () => {
      cancelWheelFrame();
      el.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", invalidateWheelRectCache);
    },
  };
}
