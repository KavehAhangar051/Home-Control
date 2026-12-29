"use client";

import React from "react";
import { snapCanvasCoordinate } from "@/features/iot/components/canvas/canvasGeometry";
import {
  applyCanvasNodePositionToDom,
  applyCanvasNodeRectToDom,
  findCanvasNodeElement,
} from "@/features/iot/components/canvas/canvasNodeDom";
import {
  clearNodeDragTiltCssVar,
  computeDragTiltDeg,
  createMagneticInputPortFinder,
  findNodeTiltElement,
  setNodeDragTiltCssVar,
} from "@/features/iot/components/canvas/nodeMotion";
import { dashboardFrames } from "@/lib/dashboardFrames";
import {
  canConnectWorkflowPorts,
  clampWorkflowNodeSize,
  createWorkflowConnectionValidator,
  createWorkflowId,
} from "./workflowEngine";
import { expandGroupBoundsToFitChild, findContainingGroupNode } from "./workflowSubflowHelpers";
import type {
  ConnectingWireDraft,
  WorkflowTransientGeometryStore,
  WorkflowTransientPosition,
  WorkflowTransientRect,
} from "./workflowTransientGeometry";
import type { WorkflowDefinition, WorkflowEdge, WorkflowNode } from "./workflowTypes";

export type { ConnectingWireDraft };

const PASSIVE_LISTENER: AddEventListenerOptions = { passive: true };
const CAPTURE_PASSIVE_LISTENER: AddEventListenerOptions = { capture: true, passive: true };
const PORT_DRAG_THRESHOLD_SQ = 36;

export interface UseWorkflowInteractionsOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  activeWorkflow: WorkflowDefinition | null;
  activeWorkflowRef: React.RefObject<WorkflowDefinition | null>;
  isLocked: boolean;
  snapToGrid: boolean;
  updateActiveWorkflow: (
    updater: (wf: WorkflowDefinition) => WorkflowDefinition,
    options?: { transient?: boolean },
  ) => void;
  transientGeometry: WorkflowTransientGeometryStore;
  onRecordUndoSnapshot?: () => void;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedEdgeId: React.Dispatch<React.SetStateAction<string | null>>;
  showToast?: (msg: string, type: "success" | "error") => void;
}

/**
 * Deep workflow node & port interaction controller.
 * Encapsulates z-order promotion, rAF-coalesced node drag with CSS-variable tilt,
 * synchronized sub-flow container dragging, drop-into-group auto-nesting,
 * concentric node resize, and rAF-coalesced magnetic port wiring.
 */
export function useWorkflowInteractions({
  containerRef,
  activeWorkflow: _activeWorkflow,
  activeWorkflowRef,
  isLocked,
  snapToGrid,
  updateActiveWorkflow,
  transientGeometry,
  onRecordUndoSnapshot,
  setSelectedNodeId,
  setSelectedEdgeId,
  showToast,
}: UseWorkflowInteractionsOptions) {
  const [draggingNodeId, setDraggingNodeId] = React.useState<string | null>(null);
  const [connectingFromId, setConnectingFromId] = React.useState<string | null>(null);
  const [magneticTargetId, setMagneticTargetId] = React.useState<string | null>(null);
  const activeCleanupRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => () => activeCleanupRef.current?.(), []);

  const bringNodeToFront = React.useCallback(
    (nodeId: string, options?: { transient?: boolean }) => {
      setSelectedNodeId(nodeId);
      setSelectedEdgeId(null);
      updateActiveWorkflow(
        (wf) => {
          const clicked = wf.nodes.find((n) => n.id === nodeId);

          if (!clicked) return wf;

          let maxZ = 1;
          let countAtMaxZ = 0;

          for (const n of wf.nodes) {
            if (n.zIndex > maxZ) {
              maxZ = n.zIndex;
              countAtMaxZ = 1;
            } else if (n.zIndex === maxZ) {
              countAtMaxZ += 1;
            }
          }

          if (clicked.kind !== "group" && clicked.zIndex === maxZ && countAtMaxZ === 1) {
            return wf;
          }

          // If a sub-flow group container is selected, keep its child nodes above the container frame
          if (clicked.kind === "group") {
            const groupZ = maxZ + 1;

            return {
              ...wf,
              nodes: wf.nodes.map((n, idx) => {
                if (n.id === nodeId) return { ...n, zIndex: groupZ };

                if (n.parentGroupId === nodeId) return { ...n, zIndex: groupZ + 1 + idx };

                return n;
              }),
            };
          }

          return {
            ...wf,
            nodes: wf.nodes.map((n) => (n.id === nodeId ? { ...n, zIndex: maxZ + 1 } : n)),
          };
        },
        options?.transient ? { transient: true } : undefined,
      );
    },
    [setSelectedEdgeId, setSelectedNodeId, updateActiveWorkflow],
  );

  const startNodeDrag = React.useCallback(
    (nodeId: string, e: React.PointerEvent<HTMLElement>) => {
      const currentWorkflow = activeWorkflowRef.current;

      if (e.button !== 0 || isLocked || !currentWorkflow) return;

      e.stopPropagation();
      const startNode = currentWorkflow.nodes.find((n) => n.id === nodeId);

      if (!startNode) return;

      // Capture initial node rects + DOM elements once at gesture start for 0-rerender drag.
      const childStartEntries: Array<{ id: string; x: number; y: number }> = [];
      const nodesById = new Map<string, WorkflowTransientRect>();

      for (const n of currentWorkflow.nodes) {
        nodesById.set(n.id, { x: n.x, y: n.y, width: n.width, height: n.height });

        if (startNode.kind === "group" && n.parentGroupId === nodeId) {
          childStartEntries.push({ id: n.id, x: n.x, y: n.y });
        }
      }

      const activePointerId = e.pointerId;
      const isTouch = e.pointerType === "touch";
      const dragThreshold = isTouch ? 10 : 3;
      const dragThresholdSq = dragThreshold * dragThreshold;
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let lastClientX = e.clientX;
      let lastAppliedX = startNode.x;
      let lastAppliedY = startNode.y;
      let hasExceededThreshold = false;
      const zoom = currentWorkflow.viewport.zoom;
      const nodeElement = findCanvasNodeElement(nodeId);
      const childElements = childStartEntries.map((child) => findCanvasNodeElement(child.id));

      const transientEntries: WorkflowTransientPosition[] = [
        { id: nodeId, x: startNode.x, y: startNode.y },
        ...childStartEntries.map((child) => ({ id: child.id, x: child.x, y: child.y })),
      ];

      const tiltEl = findNodeTiltElement(nodeId);

      if (!isTouch) {
        bringNodeToFront(nodeId, { transient: true });
      }

      const applyPointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== activePointerId) return;

        const rawDx = moveEvent.clientX - startClientX;
        const rawDy = moveEvent.clientY - startClientY;

        if (!hasExceededThreshold) {
          if (rawDx * rawDx + rawDy * rawDy < dragThresholdSq) return;
          hasExceededThreshold = true;
          onRecordUndoSnapshot?.();
          bringNodeToFront(nodeId, { transient: true });
          setDraggingNodeId(nodeId);

          if (!isTouch) setNodeDragTiltCssVar(tiltEl, 0);
        }

        const dx = rawDx / zoom;
        const dy = rawDy / zoom;
        const nextX = snapCanvasCoordinate(startNode.x + dx, snapToGrid);
        const nextY = snapCanvasCoordinate(startNode.y + dy, snapToGrid);
        const snappedDx = nextX - startNode.x;
        const snappedDy = nextY - startNode.y;

        if (!isTouch) {
          setNodeDragTiltCssVar(tiltEl, computeDragTiltDeg(moveEvent.clientX - lastClientX));
        }

        lastClientX = moveEvent.clientX;

        if (nextX === lastAppliedX && nextY === lastAppliedY) {
          return;
        }

        lastAppliedX = nextX;
        lastAppliedY = nextY;

        const firstTransient = transientEntries[0];
        if (firstTransient) {
          firstTransient.x = nextX;
          firstTransient.y = nextY;
        }
        applyCanvasNodePositionToDom(nodeElement, nextX, nextY);

        for (let i = 0; i < childStartEntries.length; i++) {
          const childStart = childStartEntries[i];
          const childTransient = transientEntries[i + 1];
          if (!childStart || !childTransient) continue;
          const childX = snapCanvasCoordinate(childStart.x + snappedDx, snapToGrid);
          const childY = snapCanvasCoordinate(childStart.y + snappedDy, snapToGrid);
          childTransient.x = childX;
          childTransient.y = childY;
          applyCanvasNodePositionToDom(childElements[i] ?? null, childX, childY);
        }

        transientGeometry.publishPositions(transientEntries, nodesById);
      };

      let pendingMove: PointerEvent | null = null;
      let frameId: number | null = null;

      const flushPointerMove = () => {
        if (frameId !== null) dashboardFrames.cancel(frameId);
        frameId = null;

        const latestMove = pendingMove;
        pendingMove = null;

        if (latestMove) applyPointerMove(latestMove);
      };

      const onMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== activePointerId) return;
        pendingMove = moveEvent;

        if (frameId === null) {
          frameId = dashboardFrames.request(() => {
            frameId = null;
            const latestMove = pendingMove;
            pendingMove = null;

            if (latestMove) applyPointerMove(latestMove);
          });
        }
      };

      const cleanupListeners = () => {
        if (frameId !== null) dashboardFrames.cancel(frameId);
        frameId = null;
        pendingMove = null;
        clearNodeDragTiltCssVar(tiltEl);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("pointerdown", onMultiTouchAbort, true);
        window.removeEventListener("blur", onAbort);

        if (activeCleanupRef.current === cleanupListeners) {
          activeCleanupRef.current = null;
        }
      };

      const finishDrag = () => {
        cleanupListeners();
        setDraggingNodeId(null);

        if (!hasExceededThreshold) {
          transientGeometry.clearNodes();

          return;
        }

        if (lastAppliedX === startNode.x && lastAppliedY === startNode.y) {
          transientGeometry.clearNodes();

          if (startNode.kind === "group") return;
        }

        const singleNodeMove = transientEntries.length === 1;
        let positionById: Map<string, WorkflowTransientPosition> | null = null;

        if (!singleNodeMove) {
          positionById = new Map<string, WorkflowTransientPosition>();

          for (let i = 0; i < transientEntries.length; i += 1) {
            const entry = transientEntries[i];
            if (entry) positionById.set(entry.id, entry);
          }
        }

        updateActiveWorkflow((wf) => {
          const movedNodes = singleNodeMove
            ? wf.nodes.map((n) =>
                n.id === nodeId ? { ...n, x: lastAppliedX, y: lastAppliedY } : n,
              )
            : wf.nodes.map((n) => {
                const pos = positionById?.get(n.id);

                return pos ? { ...n, x: pos.x, y: pos.y } : n;
              });

          if (startNode.kind === "group") {
            return { ...wf, nodes: movedNodes };
          }

          const latestNode = movedNodes.find((n) => n.id === nodeId);

          if (!latestNode) {
            return { ...wf, nodes: movedNodes };
          }

          const containerGroup = findContainingGroupNode(latestNode, movedNodes);

          if (!containerGroup || latestNode.parentGroupId === containerGroup.id) {
            return { ...wf, nodes: movedNodes };
          }

          const expandedGroup = expandGroupBoundsToFitChild(containerGroup, latestNode, snapToGrid);

          return {
            ...wf,
            nodes: movedNodes.map((n) => {
              if (n.id === containerGroup.id) return expandedGroup;

              if (n.id === nodeId) {
                return {
                  ...n,
                  parentGroupId: containerGroup.id,
                  zIndex: Math.max(n.zIndex, expandedGroup.zIndex + 1),
                };
              }

              return n;
            }),
          };
        });
      };

      const onUp = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== activePointerId) return;
        pendingMove = endEvent;
        flushPointerMove();
        finishDrag();
      };

      const onCancel = (cancelEvent: PointerEvent) => {
        if (cancelEvent.pointerId !== activePointerId) return;

        if (frameId !== null) dashboardFrames.cancel(frameId);
        frameId = null;
        pendingMove = null;
        finishDrag();
      };

      const onAbort = () => {
        if (frameId !== null) dashboardFrames.cancel(frameId);
        frameId = null;
        pendingMove = null;
        finishDrag();
      };

      const onMultiTouchAbort = (downEvent: PointerEvent) => {
        if (downEvent.pointerType === "touch" && downEvent.pointerId !== activePointerId) {
          onAbort();
        }
      };

      activeCleanupRef.current?.();
      activeCleanupRef.current = cleanupListeners;
      window.addEventListener("pointermove", onMove, PASSIVE_LISTENER);
      window.addEventListener("pointerup", onUp, PASSIVE_LISTENER);
      window.addEventListener("pointercancel", onCancel, PASSIVE_LISTENER);
      window.addEventListener("pointerdown", onMultiTouchAbort, CAPTURE_PASSIVE_LISTENER);
      window.addEventListener("blur", onAbort);
    },
    [
      activeWorkflowRef,
      bringNodeToFront,
      isLocked,
      onRecordUndoSnapshot,
      snapToGrid,
      transientGeometry,
      updateActiveWorkflow,
    ],
  );

  const startNodeResize = React.useCallback(
    (nodeId: string, e: React.PointerEvent<HTMLElement>) => {
      const currentWorkflow = activeWorkflowRef.current;

      if (e.button !== 0 || isLocked || !currentWorkflow) return;

      e.stopPropagation();

      const startNode = currentWorkflow.nodes.find((n) => n.id === nodeId);

      if (!startNode) return;

      const activePointerId = e.pointerId;
      const isTouch = e.pointerType === "touch";
      const resizeThreshold = isTouch ? 10 : 0;
      const resizeThresholdSq = resizeThreshold * resizeThreshold;
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let lastAppliedX = startNode.x;
      let lastAppliedWidth = startNode.width;
      let lastAppliedHeight = startNode.height;
      let hasExceededThreshold = resizeThreshold === 0;
      const zoom = currentWorkflow.viewport.zoom;
      const snappedRightEdge = snapCanvasCoordinate(startNode.x + startNode.width, snapToGrid);
      const nodeElement = findCanvasNodeElement(nodeId);

      if (!isTouch) {
        e.preventDefault();
        onRecordUndoSnapshot?.();
        bringNodeToFront(nodeId, { transient: true });
        setDraggingNodeId(nodeId);
      }

      const applyPointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== activePointerId) return;

        const rawDx = moveEvent.clientX - startClientX;
        const rawDy = moveEvent.clientY - startClientY;

        if (!hasExceededThreshold) {
          if (rawDx * rawDx + rawDy * rawDy < resizeThresholdSq) return;
          hasExceededThreshold = true;
          onRecordUndoSnapshot?.();
          bringNodeToFront(nodeId, { transient: true });
          setDraggingNodeId(nodeId);
        }

        const dx = rawDx / zoom;
        const dy = rawDy / zoom;

        const clamped = clampWorkflowNodeSize(
          startNode.kind,
          startNode.width - dx,
          startNode.height + dy,
          snapToGrid,
        );

        const nextX = snapCanvasCoordinate(snappedRightEdge - clamped.width, snapToGrid);

        if (
          nextX === lastAppliedX &&
          clamped.width === lastAppliedWidth &&
          clamped.height === lastAppliedHeight
        ) {
          return;
        }

        lastAppliedX = nextX;
        lastAppliedWidth = clamped.width;
        lastAppliedHeight = clamped.height;

        const nextRect = {
          x: nextX,
          y: startNode.y,
          width: clamped.width,
          height: clamped.height,
          zIndex: startNode.zIndex,
        };

        applyCanvasNodeRectToDom(nodeElement, nextRect);
        transientGeometry.publishRect(nodeId, {
          x: nextX,
          y: startNode.y,
          width: clamped.width,
          height: clamped.height,
        });
      };

      let pendingMove: PointerEvent | null = null;
      let frameId: number | null = null;

      const flushPointerMove = () => {
        if (frameId !== null) dashboardFrames.cancel(frameId);
        frameId = null;

        const latestMove = pendingMove;
        pendingMove = null;

        if (latestMove) applyPointerMove(latestMove);
      };

      const onMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== activePointerId) return;
        pendingMove = moveEvent;

        if (frameId === null) {
          frameId = dashboardFrames.request(() => {
            frameId = null;
            const latestMove = pendingMove;
            pendingMove = null;

            if (latestMove) applyPointerMove(latestMove);
          });
        }
      };

      const cleanupListeners = () => {
        if (frameId !== null) dashboardFrames.cancel(frameId);
        frameId = null;
        pendingMove = null;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("pointerdown", onMultiTouchAbort, true);
        window.removeEventListener("blur", onAbort);

        if (activeCleanupRef.current === cleanupListeners) {
          activeCleanupRef.current = null;
        }
      };

      const finishResize = () => {
        cleanupListeners();
        setDraggingNodeId(null);

        if (
          !hasExceededThreshold ||
          (lastAppliedX === startNode.x &&
            lastAppliedWidth === startNode.width &&
            lastAppliedHeight === startNode.height)
        ) {
          transientGeometry.clearNodes();

          return;
        }

        updateActiveWorkflow((wf) => ({
          ...wf,
          nodes: wf.nodes.map((n) =>
            n.id === nodeId
              ? { ...n, x: lastAppliedX, width: lastAppliedWidth, height: lastAppliedHeight }
              : n,
          ),
        }));
      };

      const onUp = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== activePointerId) return;
        pendingMove = endEvent;
        flushPointerMove();
        finishResize();
      };

      const onCancel = (cancelEvent: PointerEvent) => {
        if (cancelEvent.pointerId !== activePointerId) return;

        if (frameId !== null) dashboardFrames.cancel(frameId);
        frameId = null;
        pendingMove = null;
        finishResize();
      };

      const onAbort = () => {
        if (frameId !== null) dashboardFrames.cancel(frameId);
        frameId = null;
        pendingMove = null;
        finishResize();
      };

      const onMultiTouchAbort = (downEvent: PointerEvent) => {
        if (downEvent.pointerType === "touch" && downEvent.pointerId !== activePointerId) {
          onAbort();
        }
      };

      activeCleanupRef.current?.();
      activeCleanupRef.current = cleanupListeners;
      window.addEventListener("pointermove", onMove, PASSIVE_LISTENER);
      window.addEventListener("pointerup", onUp, PASSIVE_LISTENER);
      window.addEventListener("pointercancel", onCancel, PASSIVE_LISTENER);
      window.addEventListener("pointerdown", onMultiTouchAbort, CAPTURE_PASSIVE_LISTENER);
      window.addEventListener("blur", onAbort);
    },
    [
      activeWorkflowRef,
      bringNodeToFront,
      isLocked,
      onRecordUndoSnapshot,
      snapToGrid,
      transientGeometry,
      updateActiveWorkflow,
    ],
  );

  const connectNodes = React.useCallback(
    (sourceId: string, targetId: string, targetPortIndex?: number) => {
      const currentWorkflow = activeWorkflowRef.current;

      if (!currentWorkflow) return;

      if (
        !canConnectWorkflowPorts(currentWorkflow.edges, currentWorkflow.nodes, sourceId, targetId)
      ) {
        showToast?.("این اتصال مجاز نیست (حلقه یا تکراری است).", "error");

        return;
      }

      onRecordUndoSnapshot?.();

      const newEdge: WorkflowEdge = {
        id: createWorkflowId("edge"),
        sourceId,
        targetId,
        ...(targetPortIndex !== undefined ? { targetPortIndex } : {}),
      };

      updateActiveWorkflow((wf) => ({
        ...wf,
        edges: [...wf.edges, newEdge],
      }));
    },
    [activeWorkflowRef, onRecordUndoSnapshot, showToast, updateActiveWorkflow],
  );

  const handleStartPortConnect = React.useCallback(
    (sourceNodeId: string, e: React.PointerEvent<HTMLButtonElement>) => {
      const currentWorkflow = activeWorkflowRef.current;

      if (e.button !== 0 || !currentWorkflow) return;

      e.stopPropagation();
      e.preventDefault();

      const el = containerRef.current;

      if (!el) return;

      const startX = e.clientX;
      const startY = e.clientY;
      let hasDragged = false;
      let lastMagneticTargetId: string | null = null;
      let validatorNodes: WorkflowNode[] | null = null;
      let validatorEdges: WorkflowEdge[] | null = null;
      let cachedConnectionValidator: ((targetId: string) => boolean) | null = null;
      let indexedNodes = currentWorkflow.nodes;
      let findMagneticMatch = createMagneticInputPortFinder(indexedNodes, sourceNodeId);

      const validateTarget = (targetId: string): boolean => {
        const latestWorkflow = activeWorkflowRef.current ?? currentWorkflow;

        if (validatorNodes !== latestWorkflow.nodes || validatorEdges !== latestWorkflow.edges) {
          validatorNodes = latestWorkflow.nodes;
          validatorEdges = latestWorkflow.edges;
          cachedConnectionValidator = createWorkflowConnectionValidator(
            latestWorkflow.edges,
            latestWorkflow.nodes,
            sourceNodeId,
          );
        }

        return cachedConnectionValidator?.(targetId) ?? false;
      };

      const vp = currentWorkflow.viewport;
      const rect = el.getBoundingClientRect();

      const applyPointerMove = (moveEvent: PointerEvent) => {
        const rawWorldX = (moveEvent.clientX - rect.left - vp.x) / vp.zoom;
        const rawWorldY = (moveEvent.clientY - rect.top - vp.y) / vp.zoom;
        const currentWf = activeWorkflowRef.current ?? currentWorkflow;

        if (currentWf.nodes !== indexedNodes) {
          indexedNodes = currentWf.nodes;
          findMagneticMatch = createMagneticInputPortFinder(indexedNodes, sourceNodeId);
        }

        const magneticMatch = findMagneticMatch(rawWorldX, rawWorldY, validateTarget);

        const nextMagneticId = magneticMatch?.targetId ?? null;

        if (nextMagneticId !== lastMagneticTargetId) {
          lastMagneticTargetId = nextMagneticId;
          setMagneticTargetId(nextMagneticId);
        }

        transientGeometry.publishDraft({
          sourceId: sourceNodeId,
          pointerWorldX: magneticMatch ? magneticMatch.anchorX : rawWorldX,
          pointerWorldY: magneticMatch ? magneticMatch.anchorY : rawWorldY,
          magneticTargetId: nextMagneticId,
        });
      };

      let pendingMove: PointerEvent | null = null;
      let frameId: number | null = null;

      const onMove = (moveEvent: PointerEvent) => {
        if (!hasDragged) {
          const dx = moveEvent.clientX - startX;
          const dy = moveEvent.clientY - startY;

          if (dx * dx + dy * dy > PORT_DRAG_THRESHOLD_SQ) {
            hasDragged = true;
          }
        }

        pendingMove = moveEvent;

        if (frameId === null) {
          frameId = dashboardFrames.request(() => {
            frameId = null;
            const latestMove = pendingMove;
            pendingMove = null;

            if (latestMove) applyPointerMove(latestMove);
          });
        }
      };

      const cleanupListeners = () => {
        if (frameId !== null) dashboardFrames.cancel(frameId);
        frameId = null;
        pendingMove = null;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onAbort);
        window.removeEventListener("blur", onAbort);
        transientGeometry.publishDraft(null);

        if (activeCleanupRef.current === cleanupListeners) {
          activeCleanupRef.current = null;
        }
      };

      const onAbort = () => {
        cleanupListeners();
        setMagneticTargetId(null);
      };

      const onUp = (upEvent: PointerEvent) => {
        cleanupListeners();
        setMagneticTargetId(null);

        if (!hasDragged) {
          const dx = upEvent.clientX - startX;
          const dy = upEvent.clientY - startY;

          if (dx * dx + dy * dy > PORT_DRAG_THRESHOLD_SQ) {
            hasDragged = true;
          }
        }

        if (!hasDragged) {
          setConnectingFromId((prev) => (prev === sourceNodeId ? null : sourceNodeId));

          return;
        }

        const under = document.elementFromPoint(upEvent.clientX, upEvent.clientY);
        const portEl = under?.closest("[data-workflow-port='in']");
        const targetId = portEl?.getAttribute("data-node-id") ?? lastMagneticTargetId;
        const portIdxRaw = portEl?.getAttribute("data-port-index");

        const parsedPortIdx =
          portIdxRaw !== null && portIdxRaw !== undefined ? Number(portIdxRaw) : undefined;

        if (targetId) {
          connectNodes(
            sourceNodeId,
            targetId,
            Number.isFinite(parsedPortIdx) ? parsedPortIdx : undefined,
          );
          setConnectingFromId(null);
        }
      };

      activeCleanupRef.current?.();
      activeCleanupRef.current = cleanupListeners;
      window.addEventListener("pointermove", onMove, PASSIVE_LISTENER);
      window.addEventListener("pointerup", onUp, PASSIVE_LISTENER);
      window.addEventListener("pointercancel", onAbort, PASSIVE_LISTENER);
      window.addEventListener("blur", onAbort);
    },
    [activeWorkflowRef, connectNodes, containerRef, transientGeometry],
  );

  const handleCompletePortConnect = React.useCallback(
    (targetNodeId: string, e: React.MouseEvent<HTMLButtonElement>, targetPortIndex?: number) => {
      e.stopPropagation();

      if (!connectingFromId) return;

      connectNodes(connectingFromId, targetNodeId, targetPortIndex);
      setConnectingFromId(null);
    },
    [connectingFromId, connectNodes],
  );

  return {
    draggingNodeId,
    connectingFromId,
    setConnectingFromId,
    magneticTargetId,
    bringNodeToFront,
    startNodeDrag,
    startNodeResize,
    handleStartPortConnect,
    handleCompletePortConnect,
  };
}
