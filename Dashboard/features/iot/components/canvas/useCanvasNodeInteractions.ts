"use client";

import React from "react";
import type { Segment } from "@/features/iot/hooks/store/types";
import {
  canvasSegmentNodeId,
  clampCanvasNodeSize,
  getPresetDimensions,
  snapCanvasCoordinate,
} from "./canvasGeometry";
import { replaceStoredCanvasNodes } from "./canvasStorage";
import {
  applyCanvasNodePositionToDom,
  applyCanvasNodeRectToDom,
  findCanvasNodeElement,
} from "./canvasNodeDom";
import {
  commitCanvasNodePositionDraft,
  createCanvasNodePositionDraft,
  updateCanvasNodePositionDraft,
} from "./canvasNodePositionDraft";
import { createLatestFrameQueue } from "./canvasPointerFrame";
import type { CanvasTransientNodeGeometryStore } from "./canvasTransientNodeGeometry";
import type {
  CanvasNodeRect,
  CanvasResizeDirection,
  CanvasSizePreset,
  CanvasSubMode,
  CanvasViewport,
} from "./canvasTypes";
import {
  clearNodeDragTiltCssVar,
  computeDragTiltDeg,
  setNodeDragTiltCssVar,
} from "./nodeMotion";

const GROUP_NODE_PREFIX = "group:";

interface CascadeChildRect {
  id: string;
  rect: CanvasNodeRect;
}

function collectCascadeGroupChildren(
  nodeId: string,
  activeSubMode: CanvasSubMode,
  cascadeGroupDrag: boolean,
  segmentsByGroup: ReadonlyMap<string, readonly Segment[]>,
  nodesMap: Record<string, CanvasNodeRect>,
): CascadeChildRect[] {
  if (activeSubMode !== "graph" || !cascadeGroupDrag || !nodeId.startsWith(GROUP_NODE_PREFIX)) {
    return [];
  }

  const groupName = nodeId.slice(GROUP_NODE_PREFIX.length);
  const groupSegments = segmentsByGroup.get(groupName);

  if (!groupSegments) return [];

  const children: CascadeChildRect[] = [];

  for (let i = 0; i < groupSegments.length; i++) {
    const segment = groupSegments[i];
    const childId = canvasSegmentNodeId(segment.id);
    const rect = nodesMap[childId];

    if (rect) {
      children.push({ id: childId, rect });
    }
  }

  return children;
}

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
  let rawX = startRect.x;
  let rawY = startRect.y;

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

export interface UseCanvasNodeInteractionsOptions {
  activeSubMode: CanvasSubMode;
  isLocked: boolean;
  snapToGrid: boolean;
  cascadeGroupDrag: boolean;
  segmentsByGroup: ReadonlyMap<string, readonly Segment[]>;
  nodesRef: React.RefObject<Record<string, CanvasNodeRect>>;
  viewportRef: React.RefObject<CanvasViewport>;
  topZIndexRef: React.RefObject<number>;
  setNodes: React.Dispatch<React.SetStateAction<Record<string, CanvasNodeRect>>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  transientNodeGeometry: CanvasTransientNodeGeometryStore;
}

export function useCanvasNodeInteractions({
  activeSubMode,
  isLocked,
  snapToGrid,
  cascadeGroupDrag,
  segmentsByGroup,
  nodesRef,
  viewportRef,
  topZIndexRef,
  setNodes,
  setSelectedNodeId,
  transientNodeGeometry,
}: UseCanvasNodeInteractionsOptions) {
  const [draggingNodeId, setDraggingNodeId] = React.useState<string | null>(null);

  const bringNodeToFront = React.useCallback(
    (nodeId: string, options?: { skipPersist?: boolean }) => {
      setSelectedNodeId(nodeId);
      const prev = nodesRef.current;
      const current = prev[nodeId];

      if (!current) return;

      if (current.zIndex >= topZIndexRef.current) return;

      const nextZ = ++topZIndexRef.current;

      const updated = {
        ...prev,
        [nodeId]: { ...current, zIndex: nextZ },
      };

      nodesRef.current = updated;
      setNodes(updated);

      if (!options?.skipPersist) {
        replaceStoredCanvasNodes(activeSubMode, updated);
      }
    },
    [activeSubMode, nodesRef, setNodes, setSelectedNodeId, topZIndexRef],
  );

  const startNodeDrag = React.useCallback(
    (nodeId: string, e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || isLocked) return;

      e.stopPropagation();

      const startRect = nodesRef.current[nodeId];

      if (!startRect) return;

      const activePointerId = e.pointerId;
      const isTouch = e.pointerType === "touch";
      const dragThreshold = isTouch ? 10 : 3;
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let lastClientX = e.clientX;
      let hasExceededThreshold = false;
      const zoom = viewportRef.current.zoom;
      const nodeElement = findCanvasNodeElement(nodeId);

      const tiltEl =
        nodeElement?.querySelector<HTMLElement>('[data-canvas-node-motion="true"]') ??
        nodeElement;

      if (!isTouch) {
        bringNodeToFront(nodeId, { skipPersist: true });
      }

      const childInitialRects = collectCascadeGroupChildren(
        nodeId,
        activeSubMode,
        cascadeGroupDrag,
        segmentsByGroup,
        nodesRef.current,
      );

      const positionDraft = createCanvasNodePositionDraft(
        nodeId,
        startRect,
        childInitialRects,
      );

      const nodeElements: Array<HTMLElement | null> = [nodeElement];

      for (let i = 0; i < childInitialRects.length; i++) {
        nodeElements.push(findCanvasNodeElement(childInitialRects[i].id));
      }

      const applyPointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== activePointerId) return;

        const rawDx = moveEvent.clientX - startClientX;
        const rawDy = moveEvent.clientY - startClientY;

        if (!hasExceededThreshold) {
          if (Math.hypot(rawDx, rawDy) < dragThreshold) return;
          hasExceededThreshold = true;
          bringNodeToFront(nodeId, { skipPersist: true });
          setDraggingNodeId(nodeId);

          if (!isTouch) setNodeDragTiltCssVar(tiltEl, 0);
        }

        const dx = rawDx / zoom;
        const dy = rawDy / zoom;

        if (!isTouch) {
          setNodeDragTiltCssVar(tiltEl, computeDragTiltDeg(moveEvent.clientX - lastClientX));
        }

        lastClientX = moveEvent.clientX;

        if (!updateCanvasNodePositionDraft(positionDraft, dx, dy, snapToGrid)) return;

        const entries = positionDraft.entries;

        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          applyCanvasNodePositionToDom(nodeElements[i], entry.x, entry.y);
        }

        transientNodeGeometry.publishPositions(entries, nodesRef.current);
      };

      const moveQueue = createLatestFrameQueue(applyPointerMove);

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId === activePointerId) moveQueue.schedule(moveEvent);
      };

      const finishDrag = () => {
        moveQueue.cancel();
        setDraggingNodeId(null);
        clearNodeDragTiltCssVar(tiltEl);
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
        window.removeEventListener("pointercancel", handlePointerCancel);
        window.removeEventListener("pointerdown", handleMultiTouchAbort, true);
        window.removeEventListener("blur", handleAbort);

        if (hasExceededThreshold) {
          const updated = commitCanvasNodePositionDraft(nodesRef.current, positionDraft);

          if (updated !== nodesRef.current) {
            nodesRef.current = updated;
            setNodes(updated);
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
        finishDrag();
      };

      const handlePointerCancel = (cancelEvent: PointerEvent) => {
        if (cancelEvent.pointerId !== activePointerId) return;
        moveQueue.cancel();
        finishDrag();
      };

      const handleAbort = () => {
        moveQueue.cancel();
        finishDrag();
      };

      const handleMultiTouchAbort = (downEvent: PointerEvent) => {
        if (downEvent.pointerType === "touch" && downEvent.pointerId !== activePointerId) {
          handleAbort();
        }
      };

      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerUp);
      window.addEventListener("pointercancel", handlePointerCancel);
      window.addEventListener("pointerdown", handleMultiTouchAbort, true);
      window.addEventListener("blur", handleAbort);
    },
    [
      activeSubMode,
      bringNodeToFront,
      cascadeGroupDrag,
      isLocked,
      nodesRef,
      segmentsByGroup,
      setNodes,
      snapToGrid,
      transientNodeGeometry,
      viewportRef,
    ],
  );

  const startNodeResize = React.useCallback(
    (
      nodeId: string,
      kind: "group" | "segment",
      direction: CanvasResizeDirection,
      e: React.PointerEvent<HTMLElement>,
    ) => {
      if (e.button !== 0 || isLocked) return;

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

        const changed = updateResizedNodeRect(pendingRect, {
          startRect,
          snappedRightEdge,
          snappedBottomEdge,
          kind,
          activeSubMode,
          direction,
          dx: rawDx / zoom,
          dy: rawDy / zoom,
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
          const current = prev[nodeId] ?? startRect;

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

      const finishResize = () => {
        moveQueue.cancel();
        setDraggingNodeId(null);
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
        window.removeEventListener("pointercancel", handlePointerCancel);
        window.removeEventListener("pointerdown", handleMultiTouchAbort, true);
        window.removeEventListener("blur", handleAbort);

        if (hasExceededThreshold) {
          if (didChangeRect) {
            const prev = nodesRef.current;
            const current = prev[nodeId] ?? startRect;

            if (
              current.x !== pendingRect.x ||
              current.y !== pendingRect.y ||
              current.width !== pendingRect.width ||
              current.height !== pendingRect.height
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

      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerUp);
      window.addEventListener("pointercancel", handlePointerCancel);
      window.addEventListener("pointerdown", handleMultiTouchAbort, true);
      window.addEventListener("blur", handleAbort);
    },
    [
      activeSubMode,
      bringNodeToFront,
      isLocked,
      nodesRef,
      setNodes,
      snapToGrid,
      transientNodeGeometry,
      viewportRef,
    ],
  );

  const applyNodeSizePreset = React.useCallback(
    (nodeId: string, kind: "group" | "segment", preset: CanvasSizePreset, segCount = 2) => {
      const dims = getPresetDimensions(kind, activeSubMode, preset, segCount);
      const prev = nodesRef.current;
      const curr = prev[nodeId];

      if (!curr) return;

      const next = {
        ...prev,
        [nodeId]: {
          ...curr,
          width: dims.width,
          height: dims.height,
        },
      };

      nodesRef.current = next;
      setNodes(next);
      replaceStoredCanvasNodes(activeSubMode, next);
    },
    [activeSubMode, nodesRef, setNodes],
  );

  return {
    draggingNodeId,
    bringNodeToFront,
    startNodeDrag,
    startNodeResize,
    applyNodeSizePreset,
  };
}
