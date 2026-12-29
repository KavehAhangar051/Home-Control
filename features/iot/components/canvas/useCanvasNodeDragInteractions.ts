"use client";

import React from "react";
import type { Segment } from "@/features/iot/hooks/store/types";
import { canvasSegmentNodeId } from "./canvasGeometry";
import { replaceStoredCanvasNodes } from "./canvasStorage";
import { applyCanvasNodePositionToDom, findCanvasNodeElement } from "./canvasNodeDom";
import {
  commitCanvasNodePositionDraft,
  createCanvasNodePositionDraft,
  updateCanvasNodePositionDraft,
} from "./canvasNodePositionDraft";
import { createLatestFrameQueue } from "./canvasPointerFrame";
import type { CanvasTransientNodeGeometryStore } from "./canvasTransientNodeGeometry";
import type { CanvasNodeRect, CanvasSubMode, CanvasViewport } from "./canvasTypes";
import { clearNodeDragTiltCssVar, computeDragTiltDeg, setNodeDragTiltCssVar } from "./nodeMotion";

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
    if (!segment) continue;
    const childId = canvasSegmentNodeId(segment.id);
    const rect = nodesMap[childId];

    if (rect) {
      children.push({ id: childId, rect });
    }
  }

  return children;
}

export interface UseCanvasNodeDragInteractionsOptions {
  activeSubMode: CanvasSubMode;
  isLocked: boolean;
  snapToGrid: boolean;
  cascadeGroupDrag: boolean;
  segmentsByGroup: ReadonlyMap<string, readonly Segment[]>;
  nodesRef: React.RefObject<Record<string, CanvasNodeRect>>;
  viewportRef: React.RefObject<CanvasViewport>;
  setNodes: React.Dispatch<React.SetStateAction<Record<string, CanvasNodeRect>>>;
  setDraggingNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  bringNodeToFront: (nodeId: string, options?: { skipPersist?: boolean }) => void;
  transientNodeGeometry: CanvasTransientNodeGeometryStore;
}

export function useCanvasNodeDragInteractions({
  activeSubMode,
  isLocked,
  snapToGrid,
  cascadeGroupDrag,
  segmentsByGroup,
  nodesRef,
  viewportRef,
  setNodes,
  setDraggingNodeId,
  bringNodeToFront,
  transientNodeGeometry,
}: UseCanvasNodeDragInteractionsOptions) {
  const activeCleanupRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => () => activeCleanupRef.current?.(), []);

  const startNodeDrag = React.useCallback(
    (nodeId: string, e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || isLocked) return;

      activeCleanupRef.current?.();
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
        nodeElement?.querySelector<HTMLElement>('[data-canvas-node-motion="true"]') ?? nodeElement;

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

      const positionDraft = createCanvasNodePositionDraft(nodeId, startRect, childInitialRects);

      const nodeElements: Array<HTMLElement | null> = [nodeElement];

      for (let i = 0; i < childInitialRects.length; i++) {
        const child = childInitialRects[i];
        if (child) nodeElements.push(findCanvasNodeElement(child.id));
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
          if (!entry) continue;
          applyCanvasNodePositionToDom(nodeElements[i] ?? null, entry.x, entry.y);
        }

        transientNodeGeometry.publishPositions(entries, nodesRef.current);
      };

      const moveQueue = createLatestFrameQueue(applyPointerMove);

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId === activePointerId) moveQueue.schedule(moveEvent);
      };

      const cleanupListeners = () => {
        moveQueue.cancel();
        clearNodeDragTiltCssVar(tiltEl);
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
        window.removeEventListener("pointercancel", handlePointerCancel);
        window.removeEventListener("pointerdown", handleMultiTouchAbort, true);
        window.removeEventListener("blur", handleAbort);

        if (activeCleanupRef.current === cleanupListeners) {
          activeCleanupRef.current = null;
        }
      };

      const finishDrag = () => {
        cleanupListeners();
        setDraggingNodeId(null);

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
      cascadeGroupDrag,
      isLocked,
      nodesRef,
      segmentsByGroup,
      setDraggingNodeId,
      setNodes,
      snapToGrid,
      transientNodeGeometry,
      viewportRef,
    ],
  );

  return startNodeDrag;
}
