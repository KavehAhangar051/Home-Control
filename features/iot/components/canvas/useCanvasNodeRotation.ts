"use client";

import React from "react";
import { applyCanvasNodeRotationToDom, findCanvasNodeElement } from "./canvasNodeDom";
import { createLatestFrameQueue } from "./canvasPointerFrame";
import { computePointerAngleDeg, snapAngleDeg } from "./canvasSegmentShape";
import type { CanvasNodeRect, CanvasViewport } from "./canvasTypes";

export interface UseCanvasNodeRotationOptions {
  isLocked: boolean;
  nodesRef: React.RefObject<Record<string, CanvasNodeRect>>;
  viewportRef: React.RefObject<CanvasViewport>;
  bringNodeToFront: (nodeId: string, options?: { skipPersist?: boolean }) => void;
  onCommitRotation: (nodeId: string, rotationDeg: number) => void;
}

/**
 * Provides smooth pointer-driven node rotation around the node's center in world coordinates.
 * Updates `--canvas-node-rotate` imperatively per frame and commits the final angle on pointerup.
 * Hold Shift while dragging to snap in 15° increments.
 */
export function useCanvasNodeRotation({
  isLocked,
  nodesRef,
  viewportRef,
  bringNodeToFront,
  onCommitRotation,
}: UseCanvasNodeRotationOptions) {
  const [rotatingNodeId, setRotatingNodeId] = React.useState<string | null>(null);
  const activeCleanupRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => () => activeCleanupRef.current?.(), []);

  const startNodeRotate = React.useCallback(
    (nodeId: string, e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || isLocked) return;

      activeCleanupRef.current?.();
      e.stopPropagation();
      e.preventDefault();

      const rect = nodesRef.current[nodeId];

      if (!rect) return;

      const nodeElement = findCanvasNodeElement(nodeId);

      if (!nodeElement) return;

      const domRect = nodeElement.getBoundingClientRect();
      const centerX = domRect.left + domRect.width * 0.5;
      const centerY = domRect.top + domRect.height * 0.5;
      const activePointerId = e.pointerId;
      const baseAngleAtStart = computePointerAngleDeg(centerX, centerY, e.clientX, e.clientY);
      const existingRotateRaw = nodeElement.style.getPropertyValue("--canvas-node-rotate");
      const existingAngle = Number.parseFloat(existingRotateRaw) || 0;
      const skewXMatch = nodeElement.style.transform.match(/skewX\(([-0-9.]+)deg\)/);
      const skewYMatch = nodeElement.style.transform.match(/skewY\(([-0-9.]+)deg\)/);
      const skewSuffix = [
        skewXMatch ? `skewX(${skewXMatch[1]}deg)` : "",
        skewYMatch ? `skewY(${skewYMatch[1]}deg)` : "",
      ]
        .filter(Boolean)
        .join(" ");

      let latestAngle = existingAngle;
      let didRotate = false;

      // Ensure viewport zoom is read fresh so center math stays valid even after zoom
      void viewportRef.current.zoom;
      bringNodeToFront(nodeId, { skipPersist: true });
      setRotatingNodeId(nodeId);

      const badgeEl = nodeElement.querySelector<HTMLElement>("[data-canvas-rotate-badge='true']");

      const updateBadge = (deg: number) => {
        if (badgeEl) {
          badgeEl.textContent = `${Math.round(deg)}°`;
        }
      };

      const applyAngle = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== activePointerId) return;

        const pointerDeg = computePointerAngleDeg(
          centerX,
          centerY,
          moveEvent.clientX,
          moveEvent.clientY,
        );
        const rawNext = existingAngle + (pointerDeg - baseAngleAtStart);
        const nextAngle = moveEvent.shiftKey ? snapAngleDeg(rawNext, 15) : snapAngleDeg(rawNext, 1);

        if (nextAngle === latestAngle) return;

        latestAngle = nextAngle;
        didRotate = true;
        applyCanvasNodeRotationToDom(nodeElement, nextAngle);

        if (skewSuffix) {
          const rotatePart = Math.abs(nextAngle) >= 0.01 ? " rotate(var(--canvas-node-rotate))" : "";
          nodeElement.style.transform =
            `translate(var(--canvas-node-x), var(--canvas-node-y))${rotatePart} ${skewSuffix}`;
          nodeElement.style.transformOrigin = "center center";
        }

        updateBadge(nextAngle);
      };

      const moveQueue = createLatestFrameQueue(applyAngle);

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId === activePointerId) moveQueue.schedule(moveEvent);
      };

      const cleanupListeners = () => {
        moveQueue.cancel();
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
        window.removeEventListener("pointercancel", handlePointerCancel);
        window.removeEventListener("blur", handleAbort);

        if (activeCleanupRef.current === cleanupListeners) {
          activeCleanupRef.current = null;
        }
      };

      const finishRotate = () => {
        cleanupListeners();
        setRotatingNodeId(null);

        if (didRotate) {
          onCommitRotation(nodeId, latestAngle);
        }
      };

      const handlePointerUp = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== activePointerId) return;
        moveQueue.schedule(endEvent);
        moveQueue.flush();
        finishRotate();
      };

      const handlePointerCancel = (cancelEvent: PointerEvent) => {
        if (cancelEvent.pointerId !== activePointerId) return;
        moveQueue.cancel();
        finishRotate();
      };

      const handleAbort = () => {
        moveQueue.cancel();
        finishRotate();
      };

      activeCleanupRef.current = cleanupListeners;
      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerUp);
      window.addEventListener("pointercancel", handlePointerCancel);
      window.addEventListener("blur", handleAbort);
    },
    [bringNodeToFront, isLocked, nodesRef, onCommitRotation, viewportRef],
  );

  return { rotatingNodeId, startNodeRotate };
}
