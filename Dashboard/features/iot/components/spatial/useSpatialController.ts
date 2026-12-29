"use client";

/**
 * @file features/iot/components/spatial/useSpatialController.ts
 * @description State and interaction controller for the 3D Spatial View.
 * Coordinates independent versioned persistence, one-time deterministic migration from
 * 2D Free Canvas positions (read-only), parallax-free tabletop floor dragging (`Z = 0`),
 * full 3-axis resizing (width X, length Y on top plane, and 3D height/elevation +Z on a
 * camera-facing vertical plane), camera preset flights, and keyboard shortcuts.
 */

import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readStoredCanvasNodes } from "@/features/iot/components/canvas/canvasStorage";
import type { Segment } from "@/features/iot/hooks/store/types";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import { dashboardFrames } from "@/lib/dashboardFrames";
import {
  buildDefaultSpatialNodes,
  clampSpatialDimensions,
  computeSpatialFitCamera,
  migrateCanvasNodesToSpatial,
  resolveSpatialFloorCollisions,
  resolveSpatialNodeKind,
  snapSpatialCoordinate,
  spatialGroupNodeId,
  spatialSegmentNodeId,
} from "./spatialGeometry";
import type { SpatialSceneEngine } from "./spatialSceneEngine";
import {
  clearStoredSpatialMode,
  readStoredSpatialCamera,
  readStoredSpatialLayout,
  readStoredSpatialSettings,
  reconcileSpatialNodes,
  writeStoredSpatialCamera,
  writeStoredSpatialLayout,
  writeStoredSpatialSettings,
} from "./spatialStorage";
import type {
  SpatialCameraState,
  SpatialNodeTransform,
  SpatialResizeDirection,
  SpatialSettings,
  SpatialSubMode,
} from "./spatialTypes";

interface UseSpatialControllerParams {
  groupsOrder: string[];
  segments: Segment[];
  selectedGroupFilter: string | null;
  engineRef: React.RefObject<SpatialSceneEngine | null>;
}

const MAX_FLOOR_EXTENT = 58;
const EMPTY_GROUP_SEGMENTS: Segment[] = [];
const PASSIVE_LISTENER_OPTIONS: AddEventListenerOptions = { passive: true };

export function useSpatialController({
  groupsOrder,
  segments,
  selectedGroupFilter,
  engineRef,
}: UseSpatialControllerParams) {
  const [settings, setSettings] = useState<SpatialSettings>(() => readStoredSpatialSettings());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [resizingNodeId, setResizingNodeId] = useState<string | null>(null);
  const topOrderRef = useRef(10);

  const segmentsByGroup = useMemo(() => {
    const map = new Map<string, Segment[]>();

    for (const segment of segments) {
      const groupName = resolveSegmentGroup(segment.group);
      const groupSegments = map.get(groupName);

      if (groupSegments) {
        groupSegments.push(segment);
      } else {
        map.set(groupName, [segment]);
      }
    }

    return map;
  }, [segments]);

  const visibleGroups = useMemo(() => {
    const knownGroups = new Set<string>(groupsOrder);

    for (const groupName of segmentsByGroup.keys()) {
      knownGroups.add(groupName);
    }

    const ordered = Array.from(knownGroups);

    return selectedGroupFilter
      ? ordered.filter((groupName) => groupName === selectedGroupFilter)
      : ordered;
  }, [groupsOrder, segmentsByGroup, selectedGroupFilter]);

  const visibleSegments = useMemo(
    () =>
      selectedGroupFilter
        ? (segmentsByGroup.get(selectedGroupFilter) ?? EMPTY_GROUP_SEGMENTS)
        : segments,
    [segments, segmentsByGroup, selectedGroupFilter],
  );

  const visibleNodeIds = useMemo(() => {
    if (settings.subMode === "groups") {
      return visibleGroups.map((groupName) => spatialGroupNodeId(groupName));
    }

    return visibleSegments.map((seg) => spatialSegmentNodeId(seg.id));
  }, [settings.subMode, visibleGroups, visibleSegments]);

  const visibleNodeIdsRef = useRef(visibleNodeIds);
  visibleNodeIdsRef.current = visibleNodeIds;

  const buildReconciledMap = useCallback(
    (
      subMode: SpatialSubMode,
      prevNodes: Record<string, SpatialNodeTransform>,
      snapToGrid: boolean,
    ) => {
      const defaults = buildDefaultSpatialNodes(subMode, groupsOrder, segments);
      const stored = readStoredSpatialLayout(subMode);
      let migrated: Record<string, SpatialNodeTransform> = {};

      // Deterministic, read-only first-entry migration from 2D Free Canvas
      if (stored === null) {
        const canvasNodes = readStoredCanvasNodes(subMode);

        if (canvasNodes) {
          migrated = migrateCanvasNodesToSpatial(canvasNodes, subMode);
        }
      }

      const result = reconcileSpatialNodes({
        defaults,
        storedNodes: stored ?? {},
        migratedNodes: migrated,
        prevNodes,
        snapToGrid,
        baseTopOrder: topOrderRef.current,
        hasEntities: Object.keys(defaults).length > 0,
      });

      topOrderRef.current = result.nextTopOrder;

      const resolved = resolveSpatialFloorCollisions({
        nodes: result.nodes,
        visibleIds: Object.keys(result.nodes),
        anchorNodeId: null,
        maxFloorExtent: MAX_FLOOR_EXTENT,
      });

      const finalNodes = resolved.nodes;

      if (
        (result.shouldPersist || resolved.changedIds.length > 0) &&
        Object.keys(finalNodes).length > 0
      ) {
        writeStoredSpatialLayout(subMode, finalNodes);
      }

      return finalNodes;
    },
    [groupsOrder, segments],
  );

  const [nodes, setNodes] = useState<Record<string, SpatialNodeTransform>>(() =>
    buildReconciledMap(settings.subMode, {}, settings.snapToGrid),
  );

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  const prevSubModeRef = useRef<SpatialSubMode>(settings.subMode);

  // Reconcile node layout when segments, groups, or sub-mode change
  useEffect(() => {
    const subModeChanged = prevSubModeRef.current !== settings.subMode;
    prevSubModeRef.current = settings.subMode;

    setNodes((prev) => {
      const next = buildReconciledMap(
        settings.subMode,
        subModeChanged ? {} : prev,
        settings.snapToGrid,
      );

      nodesRef.current = next;

      return next;
    });
  }, [settings.subMode, settings.snapToGrid, buildReconciledMap]);

  const resolveInitialCamera = useCallback(
    (subMode: SpatialSubMode, aspect = 1.5): SpatialCameraState => {
      const storedCam = readStoredSpatialCamera(subMode);

      if (storedCam) return storedCam;

      return computeSpatialFitCamera(
        nodesRef.current,
        visibleNodeIdsRef.current,
        aspect,
        "oblique",
      );
    },
    [],
  );

  const updateSettings = useCallback((partial: Partial<SpatialSettings>) => {
    setSettings((prev) => {
      const next: SpatialSettings = { ...prev, ...partial };
      settingsRef.current = next;
      writeStoredSpatialSettings(next);

      return next;
    });
  }, []);

  const handleCameraCommit = useCallback((camera: SpatialCameraState) => {
    writeStoredSpatialCamera(settingsRef.current.subMode, camera);
  }, []);

  const handleSelectNode = useCallback((nodeId: string | null) => {
    setSelectedNodeId(nodeId);

    if (!nodeId) return;

    const existing = nodesRef.current[nodeId];

    if (!existing) return;

    const nextOrder = topOrderRef.current++;

    if (existing.order >= nextOrder - 1) return;

    const updated = {
      ...nodesRef.current,
      [nodeId]: { ...existing, order: nextOrder },
    };

    nodesRef.current = updated;
    setNodes(updated);
    writeStoredSpatialLayout(settingsRef.current.subMode, updated);
  }, []);

  const handleFitView = useCallback(() => {
    const engine = engineRef.current;

    if (!engine) return;

    const targetCam = computeSpatialFitCamera(
      nodesRef.current,
      visibleNodeIdsRef.current,
      engine.getViewportAspect(),
      "oblique",
    );

    engine.flyToCamera(targetCam);
  }, [engineRef]);

  const handleTopView = useCallback(() => {
    const engine = engineRef.current;

    if (!engine) return;

    const targetCam = computeSpatialFitCamera(
      nodesRef.current,
      visibleNodeIdsRef.current,
      engine.getViewportAspect(),
      "top",
    );

    engine.flyToCamera(targetCam);
  }, [engineRef]);

  const handleResetCamera = useCallback(() => {
    const engine = engineRef.current;

    if (!engine) return;

    const targetCam = computeSpatialFitCamera(
      nodesRef.current,
      visibleNodeIdsRef.current,
      engine.getViewportAspect(),
      "oblique",
    );

    engine.flyToCamera(targetCam);
  }, [engineRef]);

  const handleZoomIn = useCallback(() => {
    engineRef.current?.zoomByFactor(0.8);
  }, [engineRef]);

  const handleZoomOut = useCallback(() => {
    engineRef.current?.zoomByFactor(1.25);
  }, [engineRef]);

  const handleChangeSubMode = useCallback(
    (nextSubMode: SpatialSubMode) => {
      if (nextSubMode === settingsRef.current.subMode) return;

      setSelectedNodeId(null);
      const nextNodes = buildReconciledMap(nextSubMode, {}, settingsRef.current.snapToGrid);
      nodesRef.current = nextNodes;
      setNodes(nextNodes);
      updateSettings({ subMode: nextSubMode });

      const nextVisibleIds =
        nextSubMode === "groups"
          ? visibleGroups.map((g) => spatialGroupNodeId(g))
          : visibleSegments.map((s) => spatialSegmentNodeId(s.id));

      const engine = engineRef.current;

      if (engine) {
        const storedCam = readStoredSpatialCamera(nextSubMode);

        const targetCam =
          storedCam ??
          computeSpatialFitCamera(nextNodes, nextVisibleIds, engine.getViewportAspect(), "oblique");

        engine.flyToCamera(targetCam);
      }
    },
    [buildReconciledMap, engineRef, updateSettings, visibleGroups, visibleSegments],
  );

  const handleResetLayout = useCallback(() => {
    const subMode = settingsRef.current.subMode;
    clearStoredSpatialMode(subMode);

    const defaults = buildDefaultSpatialNodes(subMode, groupsOrder, segments);
    nodesRef.current = defaults;
    setNodes(defaults);
    setSelectedNodeId(null);

    if (Object.keys(defaults).length > 0) {
      writeStoredSpatialLayout(subMode, defaults);
    }

    const engine = engineRef.current;

    if (engine) {
      const targetCam = computeSpatialFitCamera(
        defaults,
        visibleNodeIdsRef.current,
        engine.getViewportAspect(),
        "oblique",
      );

      engine.flyToCamera(targetCam);
    }
  }, [engineRef, groupsOrder, segments]);

  // Reframe camera gently when user picks a specific group filter
  const prevFilterRef = useRef<string | null>(selectedGroupFilter);
  useEffect(() => {
    if (prevFilterRef.current === selectedGroupFilter) return;
    prevFilterRef.current = selectedGroupFilter;

    const engine = engineRef.current;

    if (!engine || visibleNodeIds.length === 0) return;

    const targetCam = computeSpatialFitCamera(
      nodesRef.current,
      visibleNodeIds,
      engine.getViewportAspect(),
      "oblique",
    );

    engine.flyToCamera(targetCam);
  }, [engineRef, selectedGroupFilter, visibleNodeIds]);

  // Parallax-free 3D floor dragging at the node's top surface elevation (base locked at Z = 0)
  // with rigid-body floor collision pushing so segments move together and never overlap
  const startNodeDrag = useCallback(
    (nodeId: string, event: React.PointerEvent<HTMLElement>) => {
      if (settingsRef.current.isLocked || event.button !== 0) return;

      const engine = engineRef.current;
      const startSnapshot = nodesRef.current;
      const startNode = startSnapshot[nodeId];

      if (!engine || !startNode) return;

      const startHit = engine.raycastTopPlane(event.clientX, event.clientY, startNode.depth);

      if (!startHit) return;

      const grabOffsetX = startHit.x - startNode.x;
      const grabOffsetY = startHit.y - startNode.y;
      const activePointerId = event.pointerId;
      const nextOrder = topOrderRef.current++;

      engine.setControlsEnabled(false);
      setSelectedNodeId(nodeId);
      setDraggingNodeId(nodeId);

      let latestTransform: SpatialNodeTransform = {
        x: startNode.x,
        y: startNode.y,
        z: 0,
        width: startNode.width,
        height: startNode.height,
        depth: startNode.depth,
        order: nextOrder,
      };

      let liveNodesMap = Object.assign({}, startSnapshot, {
        [nodeId]: latestTransform,
      });

      const touchedIds = new Set<string>([nodeId]);
      const frameChangedIds = new Set<string>();
      let pendingClientX = event.clientX;
      let pendingClientY = event.clientY;
      let rafId = 0;

      const flushMove = () => {
        rafId = 0;
        const hit = engine.raycastTopPlane(pendingClientX, pendingClientY, startNode.depth);

        if (!hit) return;

        const snap = settingsRef.current.snapToGrid;
        const rawX = Math.max(-MAX_FLOOR_EXTENT, Math.min(MAX_FLOOR_EXTENT, hit.x - grabOffsetX));
        const rawY = Math.max(-MAX_FLOOR_EXTENT, Math.min(MAX_FLOOR_EXTENT, hit.y - grabOffsetY));
        const targetX = snapSpatialCoordinate(rawX, snap);
        const targetY = snapSpatialCoordinate(rawY, snap);

        const prevX = latestTransform.x;
        const prevY = latestTransform.y;
        const totalDx = targetX - prevX;
        const totalDy = targetY - prevY;

        if (totalDx === 0 && totalDy === 0) return;

        const distSq = totalDx * totalDx + totalDy * totalDy;
        const stepCount = distSq > 0.1225 ? Math.min(12, Math.ceil(Math.sqrt(distSq) / 0.35)) : 1;

        frameChangedIds.clear();
        frameChangedIds.add(nodeId);

        for (let step = 1; step <= stepCount; step++) {
          const t = step / stepCount;
          const stepX = step === stepCount ? targetX : prevX + totalDx * t;
          const stepY = step === stepCount ? targetY : prevY + totalDy * t;

          latestTransform.x = stepX;
          latestTransform.y = stepY;
          latestTransform.z = 0;

          liveNodesMap[nodeId] = latestTransform;

          const resolved = resolveSpatialFloorCollisions({
            nodes: liveNodesMap,
            visibleIds: visibleNodeIdsRef.current,
            anchorNodeId: nodeId,
            moveDirX: totalDx,
            moveDirY: totalDy,
            maxFloorExtent: MAX_FLOOR_EXTENT,
          });

          liveNodesMap = resolved.nodes;
          latestTransform = liveNodesMap[nodeId] ?? latestTransform;

          for (let i = 0; i < resolved.changedIds.length; i++) {
            const pushedId = resolved.changedIds[i];
            if (pushedId === undefined) continue;
            frameChangedIds.add(pushedId);
            touchedIds.add(pushedId);
          }
        }

        for (const changedId of frameChangedIds) {
          const transform = liveNodesMap[changedId];

          if (transform) {
            engine.updateNodeTransformLive(changedId, transform);
          }
        }
      };

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== activePointerId) return;
        pendingClientX = moveEvent.clientX;
        pendingClientY = moveEvent.clientY;

        if (!rafId) {
          rafId = dashboardFrames.request(flushMove);
        }
      };

      const handleSecondaryPointerDown = (downEvent: PointerEvent) => {
        if (downEvent.pointerId !== activePointerId) {
          cleanup(false);
        }
      };

      const cleanup = (commit: boolean) => {
        if (rafId) {
          dashboardFrames.cancel(rafId);
          rafId = 0;
        }

        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerEnd);
        window.removeEventListener("pointercancel", handlePointerCancel);
        window.removeEventListener("pointerdown", handleSecondaryPointerDown);
        window.removeEventListener("blur", handlePointerCancel);

        engine.setControlsEnabled(true);
        setDraggingNodeId(null);

        const nextNodes = commit ? liveNodesMap : startSnapshot;

        for (const touchedId of touchedIds) {
          const transform = nextNodes[touchedId];

          if (transform) {
            engine.updateNodeTransformLive(touchedId, transform);
          }
        }

        nodesRef.current = nextNodes;
        setNodes(nextNodes);

        if (commit) {
          writeStoredSpatialLayout(settingsRef.current.subMode, nextNodes);
        }
      };

      const handlePointerEnd = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== activePointerId) return;
        cleanup(true);
      };

      const handlePointerCancel = () => {
        cleanup(true);
      };

      window.addEventListener("pointermove", handlePointerMove, PASSIVE_LISTENER_OPTIONS);
      window.addEventListener("pointerup", handlePointerEnd, PASSIVE_LISTENER_OPTIONS);
      window.addEventListener("pointercancel", handlePointerCancel, PASSIVE_LISTENER_OPTIONS);
      window.addEventListener("pointerdown", handleSecondaryPointerDown, PASSIVE_LISTENER_OPTIONS);
      window.addEventListener("blur", handlePointerCancel);
    },
    [engineRef],
  );

  // Full 3-axis resizing: Width (X), Length (Y) on top deck, and Vertical 3D Elevation (+Z)
  const startNodeResize = useCallback(
    (nodeId: string, direction: SpatialResizeDirection, event: React.PointerEvent<HTMLElement>) => {
      if (settingsRef.current.isLocked || event.button !== 0) return;

      const engine = engineRef.current;
      const startSnapshot = nodesRef.current;
      const startNode = startSnapshot[nodeId];

      if (!engine || !startNode) return;

      const isVerticalResize = direction === "z";

      const startVerticalHit = isVerticalResize
        ? engine.raycastVerticalHeightPlane(event.clientX, event.clientY, startNode)
        : null;

      const startTopHit = isVerticalResize
        ? null
        : engine.raycastTopPlane(event.clientX, event.clientY, startNode.depth);

      if (isVerticalResize && !startVerticalHit) return;

      if (!isVerticalResize && !startTopHit) return;

      const activePointerId = event.pointerId;
      const kind = resolveSpatialNodeKind(nodeId);
      const startLeft = startNode.x - startNode.width / 2;
      const startRight = startNode.x + startNode.width / 2;
      const startTop = startNode.y - startNode.height / 2;
      const startBottom = startNode.y + startNode.height / 2;
      const nextOrder = topOrderRef.current++;

      engine.setControlsEnabled(false);
      setSelectedNodeId(nodeId);
      setDraggingNodeId(nodeId);
      setResizingNodeId(nodeId);

      let latestTransform: SpatialNodeTransform = {
        x: startNode.x,
        y: startNode.y,
        z: 0,
        width: startNode.width,
        height: startNode.height,
        depth: startNode.depth,
        order: nextOrder,
      };

      let liveNodesMap = Object.assign({}, startSnapshot, {
        [nodeId]: latestTransform,
      });

      let pendingClientX = event.clientX;
      let pendingClientY = event.clientY;
      let rafId = 0;

      const flushResize = () => {
        rafId = 0;
        const snap = settingsRef.current.snapToGrid;

        if (isVerticalResize && startVerticalHit) {
          const hit = engine.raycastVerticalHeightPlane(pendingClientX, pendingClientY, startNode);

          if (!hit) return;

          const deltaZ = hit.z - startVerticalHit.z;

          const clamped = clampSpatialDimensions(
            kind,
            startNode.width,
            startNode.height,
            startNode.depth + deltaZ,
            snap,
          );

          if (clamped.depth === latestTransform.depth) return;

          latestTransform = {
            ...latestTransform,
            depth: clamped.depth,
            z: 0,
          };

          liveNodesMap = Object.assign({}, liveNodesMap, {
            [nodeId]: latestTransform,
          });

          engine.updateNodeTransformLive(nodeId, latestTransform);
          nodesRef.current = liveNodesMap;
          setNodes(liveNodesMap);

          return;
        }

        const hit = engine.raycastTopPlane(pendingClientX, pendingClientY, startNode.depth);

        if (!hit) return;

        let targetW = startNode.width;
        let targetH = startNode.height;
        let targetX = startNode.x;
        let targetY = startNode.y;

        if (direction === "e" || direction === "ne" || direction === "se") {
          const clamped = clampSpatialDimensions(
            kind,
            hit.x - startLeft,
            targetH,
            startNode.depth,
            snap,
          );

          targetW = clamped.width;
          targetX = startLeft + targetW / 2;
        } else if (direction === "w" || direction === "nw" || direction === "sw") {
          const clamped = clampSpatialDimensions(
            kind,
            startRight - hit.x,
            targetH,
            startNode.depth,
            snap,
          );

          targetW = clamped.width;
          targetX = startRight - targetW / 2;
        }

        if (direction === "s" || direction === "se" || direction === "sw") {
          const clamped = clampSpatialDimensions(
            kind,
            targetW,
            hit.y - startTop,
            startNode.depth,
            snap,
          );

          targetH = clamped.height;
          targetY = startTop + targetH / 2;
        } else if (direction === "n" || direction === "ne" || direction === "nw") {
          const clamped = clampSpatialDimensions(
            kind,
            targetW,
            startBottom - hit.y,
            startNode.depth,
            snap,
          );

          targetH = clamped.height;
          targetY = startBottom - targetH / 2;
        }

        const nextX = Math.round(targetX * 1000) / 1000;
        const nextY = Math.round(targetY * 1000) / 1000;

        if (
          nextX === latestTransform.x &&
          nextY === latestTransform.y &&
          targetW === latestTransform.width &&
          targetH === latestTransform.height
        ) {
          return;
        }

        const moveDirX = nextX - latestTransform.x;
        const moveDirY = nextY - latestTransform.y;

        latestTransform = {
          ...latestTransform,
          x: nextX,
          y: nextY,
          z: 0,
          width: targetW,
          height: targetH,
        };

        const resolved = resolveSpatialFloorCollisions({
          nodes: Object.assign({}, liveNodesMap, {
            [nodeId]: latestTransform,
          }),
          visibleIds: visibleNodeIdsRef.current,
          anchorNodeId: nodeId,
          moveDirX,
          moveDirY,
          maxFloorExtent: MAX_FLOOR_EXTENT,
        });

        liveNodesMap = resolved.nodes;
        latestTransform = liveNodesMap[nodeId] ?? latestTransform;

        engine.updateNodeTransformLive(nodeId, latestTransform);

        for (let i = 0; i < resolved.changedIds.length; i++) {
          const pushedId = resolved.changedIds[i];
          if (pushedId === undefined) continue;
          const pushedTransform = liveNodesMap[pushedId];

          if (pushedTransform) {
            engine.updateNodeTransformLive(pushedId, pushedTransform);
          }
        }

        nodesRef.current = liveNodesMap;
        setNodes(liveNodesMap);
      };

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== activePointerId) return;
        pendingClientX = moveEvent.clientX;
        pendingClientY = moveEvent.clientY;

        if (!rafId) {
          rafId = dashboardFrames.request(flushResize);
        }
      };

      const cleanup = () => {
        if (rafId) {
          dashboardFrames.cancel(rafId);
          rafId = 0;
        }

        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerEnd);
        window.removeEventListener("pointercancel", handlePointerCancel);
        window.removeEventListener("blur", handlePointerCancel);

        engine.setControlsEnabled(true);
        setDraggingNodeId(null);
        setResizingNodeId(null);

        nodesRef.current = liveNodesMap;
        setNodes(liveNodesMap);
        writeStoredSpatialLayout(settingsRef.current.subMode, liveNodesMap);
      };

      const handlePointerEnd = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== activePointerId) return;
        cleanup();
      };

      const handlePointerCancel = () => {
        cleanup();
      };

      window.addEventListener("pointermove", handlePointerMove, PASSIVE_LISTENER_OPTIONS);
      window.addEventListener("pointerup", handlePointerEnd, PASSIVE_LISTENER_OPTIONS);
      window.addEventListener("pointercancel", handlePointerCancel, PASSIVE_LISTENER_OPTIONS);
      window.addEventListener("blur", handlePointerCancel);
    },
    [engineRef],
  );

  // Camera & selection keyboard shortcuts: T (Top), F (Fit), R (Reset), +/- (Zoom), Esc (Deselect)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target instanceof HTMLElement ? event.target : null;

      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "Escape") {
        setSelectedNodeId(null);

        return;
      }

      if (event.code === "KeyF") {
        event.preventDefault();
        handleFitView();

        return;
      }

      if (event.code === "KeyT") {
        event.preventDefault();
        handleTopView();

        return;
      }

      if (event.code === "KeyR") {
        event.preventDefault();
        handleResetCamera();

        return;
      }

      if (event.key === "+" || event.key === "=" || event.code === "NumpadAdd") {
        event.preventDefault();
        handleZoomIn();

        return;
      }

      if (event.key === "-" || event.code === "NumpadSubtract") {
        event.preventDefault();
        handleZoomOut();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleFitView, handleResetCamera, handleTopView, handleZoomIn, handleZoomOut]);

  return {
    settings,
    updateSettings,
    nodes,
    selectedNodeId,
    draggingNodeId,
    resizingNodeId,
    visibleGroups,
    visibleSegments,
    segmentsByGroup,
    visibleNodeIds,
    resolveInitialCamera,
    handleCameraCommit,
    handleSelectNode,
    startNodeDrag,
    startNodeResize,
    handleFitView,
    handleTopView,
    handleResetCamera,
    handleZoomIn,
    handleZoomOut,
    handleChangeSubMode,
    handleResetLayout,
  };
}
