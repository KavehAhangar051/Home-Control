"use client";

import React from "react";
import type { Segment } from "@/features/iot/hooks/store/types";
import { getPresetDimensions } from "./canvasGeometry";
import { replaceStoredCanvasNodes } from "./canvasStorage";
import type { CanvasTransientNodeGeometryStore } from "./canvasTransientNodeGeometry";
import type {
  CanvasNodeRect,
  CanvasSizePreset,
  CanvasSubMode,
  CanvasViewport,
} from "./canvasTypes";
import { useCanvasNodeDragInteractions } from "./useCanvasNodeDragInteractions";
import { useCanvasNodeResizeInteractions } from "./useCanvasNodeResizeInteractions";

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
  getNodeRotationDeg?: (nodeId: string) => number;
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
  getNodeRotationDeg,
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

  const startNodeDrag = useCanvasNodeDragInteractions({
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
  });

  const startNodeResize = useCanvasNodeResizeInteractions({
    activeSubMode,
    isLocked,
    snapToGrid,
    nodesRef,
    viewportRef,
    setNodes,
    setDraggingNodeId,
    bringNodeToFront,
    transientNodeGeometry,
    ...(getNodeRotationDeg !== undefined ? { getNodeRotationDeg } : {}),
  });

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
