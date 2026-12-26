"use client";

import React from "react";
import { clampCanvasNodeSize, snapCanvasCoordinate } from "./canvasGeometry";
import { replaceStoredCanvasNodes } from "./canvasStorage";
import { applyCanvasNodeRectToDom, findCanvasNodeElement } from "./canvasNodeDom";
import { createLatestFrameQueue } from "./canvasPointerFrame";
import { projectDeltaToLocalFrame } from "./canvasSegmentShape";
import type { CanvasTransientNodeGeometryStore } from "./canvasTransientNodeGeometry";
import type {
  CanvasNodeRect,
  CanvasResizeDirection,
  CanvasSubMode,
  CanvasViewport,
} from "./canvasTypes";

interface ComputeResizedNodeRectOptions {
  startRect: CanvasNodeRect;
  snappedRightEdge: number;
  snappedBottomEdge: number;
  kind: "group" | "segment";
  activeSubMode: CanvasSubMode;
  direction: CanvasResizeDirection;
  dx: number;
  dy: number;
  snapToGrid: boolean;
}

function updateResizedNodeRect(
  targetRect: CanvasNodeRect,
  {
    startRect,
    snappedRightEdge,
    snappedBottomEdge,
    kind,
    activeSubMode,
    direction,
    dx,
    dy,
    snapToGrid,
  }: ComputeResizedNodeRectOptions,
): boolean {
  let rawWidth = startRect.width;
  let rawHeight = startRect.height;
  const rawX = startRect.x;
  const rawY = startRect.y;

  if (direction.includes("e")) rawWidth = startRect.width + dx;

  if (direction.includes("w")) rawWidth = startRect.width - dx;

  if (direction.includes("s")) rawHeight = startRect.height + dy;

  if (direction.includes("n")) rawHeight = startRect.height - dy;

  const clamped = clampCanvasNodeSize(kind, activeSubMode, rawWidth, rawHeight, snapToGrid);

  const nextX = snapCanvasCoordinate(
    direction.includes("w") ? snappedRightEdge - clamped.width : rawX,
    snapToGrid,
  );

  const nextY = snapCanvasCoordinate(
    direction.includes("n") ? snappedBottomEdge - clamped.height : rawY,
    snapToGrid,
  );

  if (
    targetRect.x === nextX &&
    targetRect.y === nextY &&
    targetRect.width === clamped.width &&
    targetRect.height === clamped.height
  ) {
    return false;
  }

  targetRect.x = nextX;
  targetRect.y = nextY;
  targetRect.width = clamped.width;
  targetRect.height = clamped.height;

  return true;
}

function resolveResizePresentationSignature(
  kind: "group" | "segment",
  rect: CanvasNodeRect,
): number {
  if (kind === "group") return rect.width < 320 ? 1 : 0;

  const isUltraCompact = rect.width < 185 || rect.height < 118;
  const isCompact = rect.width < 235 || rect.height < 142;

  return (isUltraCompact ? 1 : 0) | (isCompact ? 2 : 0);
}

export interface UseCanvasNodeResizeInteractionsOptions {
  activeSubMode: CanvasSubMode;
  isLocked: boolean;
  snapToGrid: boolean;
  nodesRef: React.RefObject<Record<string, CanvasNodeRect>>;
  viewportRef: React.RefObject<CanvasViewport>;
  setNodes: React.Dispatch<React.SetStateAction<Record<string, CanvasNodeRect>>>;
  setDraggingNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  bringNodeToFront: (nodeId: string, options?: { skipPersist?: boolean }) => void;
  transientNodeGeometry: CanvasTransientNodeGeometryStore;
  getNodeRotationDeg?: (nodeId: string) => number;
}

export function useCanvasNodeResizeInteractions({
  activeSubMode,
  isLocked,
  snapToGrid,
  nodesRef,
  viewportRef,
  setNodes,
  setDraggingNodeId,
  bringNodeToFront,
  transientNodeGeometry,
  getNodeRotationDeg,
}: UseCanvasNodeResizeInteractionsOptions) {
  const activeCleanupRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => () => activeCleanupRef.current?.(), []);

  const startNodeResize = React.useCallback(
    (
      nodeId: string,
      kind: "group" | "segment",
      direction: CanvasResizeDirection,
      e: React.PointerEvent<HTMLElement>,
    ) => {
      if (e.button !== 0 || isLocked) return;

      activeCleanupRef.current?.();
      e.stopPropagation();

      const startRect = nodesRef.current[nodeId];

      if (!startRect) return;

      const activePointerId = e.pointerId;
      const isTouch = e.pointerType === "touch";
      const resizeThreshold = isTouch ? 10 : 0;
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let hasExceededThreshold = resizeThreshold === 0;
      let didChangeRect = false;
      let presentationSignature = resolveResizePresentationSignature(kind, startRect);
      const zoom = viewportRef.current.zoom;
      const snappedRightEdge = snapCanvasCoordinate(startRect.x + startRect.width, snapToGrid);
      const snappedBottomEdge = snapCanvasCoordinate(startRect.y + startRect.height, snapToGrid);
      const rotationDeg = getNodeRotationDeg?.(nodeId) ?? 0;
      const pendingRect: CanvasNodeRect = { ...startRect };
      const nodeElement = findCanvasNodeElement(nodeId);

      if (!isTouch) {
        e.preventDefault();
        bringNodeToFront(nodeId, { skipPersist: true });
        setDraggingNodeId(nodeId);
      }

      const applyPointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== activePointerId) return;

        const rawDx = moveEvent.clientX - startClientX;
        const rawDy = moveEvent.clientY - startClientY;

        if (!hasExceededThreshold) {
          if (Math.hypot(rawDx, rawDy) < resizeThreshold) return;
          hasExceededThreshold = true;
          bringNodeToFront(nodeId, { skipPersist: true });
          setDraggingNodeId(nodeId);
        }

        const localDelta = projectDeltaToLocalFrame(rawDx / zoom, rawDy / zoom, rotationDeg);

        const changed = updateResizedNodeRect(pendingRect, {
          startRect,
          snappedRightEdge,
          snappedBottomEdge,
          kind,
          activeSubMode,
          direction,
          dx: localDelta.dx,
          dy: localDelta.dy,
          snapToGrid,
        });

        if (!changed) return;

        didChangeRect = true;
        applyCanvasNodeRectToDom(nodeElement, pendingRect);
        transientNodeGeometry.publishRect(nodeId, pendingRect, nodesRef.current);

        const nextPresentationSignature = resolveResizePresentationSignature(kind, pendingRect);

        if (nextPresentationSignature !== presentationSignature) {
          presentationSignature = nextPresentationSignature;
          const prev = nodesRef.current;
          const current = prev[nodeId];

          if (!current) return;

          const updated = {
            ...prev,
            [nodeId]: {
              ...current,
              x: pendingRect.x,
              y: pendingRect.y,
              width: pendingRect.width,
              height: pendingRect.height,
            },
          };

          nodesRef.current = updated;
          setNodes(updated);
        }
      };

      const moveQueue = createLatestFrameQueue(applyPointerMove);

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId === activePointerId) moveQueue.schedule(moveEvent);
      };

      const cleanupListeners = () => {
        moveQueue.cancel();
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
        window.removeEventListener("pointercancel", handlePointerCancel);
        window.removeEventListener("pointerdown", handleMultiTouchAbort, true);
        window.removeEventListener("blur", handleAbort);

        if (activeCleanupRef.current === cleanupListeners) {
          activeCleanupRef.current = null;
        }
      };

      const finishResize = () => {
        cleanupListeners();
        setDraggingNodeId(null);

        if (hasExceededThreshold) {
          if (didChangeRect) {
            const prev = nodesRef.current;
            const current = prev[nodeId];

            if (
              current &&
              (current.x !== pendingRect.x ||
                current.y !== pendingRect.y ||
                current.width !== pendingRect.width ||
                current.height !== pendingRect.height)
            ) {
              const updated = {
                ...prev,
                [nodeId]: {
                  ...current,
                  x: pendingRect.x,
                  y: pendingRect.y,
                  width: pendingRect.width,
                  height: pendingRect.height,
                },
              };

              nodesRef.current = updated;
              setNodes(updated);
            } else {
              transientNodeGeometry.clear();
            }
          } else {
            transientNodeGeometry.clear();
          }

          replaceStoredCanvasNodes(activeSubMode, nodesRef.current);
        }
      };

      const handlePointerUp = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== activePointerId) return;
        moveQueue.schedule(endEvent);
        moveQueue.flush();
        finishResize();
      };

      const handlePointerCancel = (cancelEvent: PointerEvent) => {
        if (cancelEvent.pointerId !== activePointerId) return;
        moveQueue.cancel();
        finishResize();
      };

      const handleAbort = () => {
        moveQueue.cancel();
        finishResize();
      };

      const handleMultiTouchAbort = (downEvent: PointerEvent) => {
        if (downEvent.pointerType === "touch" && downEvent.pointerId !== activePointerId) {
          handleAbort();
        }
      };

      activeCleanupRef.current = cleanupListeners;
      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerUp);
      window.addEventListener("pointercancel", handlePointerCancel);
      window.addEventListener("pointerdown", handleMultiTouchAbort, true);
      window.addEventListener("blur", handleAbort);
    },
    [
      activeSubMode,
      bringNodeToFront,
      getNodeRotationDeg,
      isLocked,
      nodesRef,
      setDraggingNodeId,
      setNodes,
      snapToGrid,
      transientNodeGeometry,
      viewportRef,
    ],
  );

  return startNodeResize;
}
