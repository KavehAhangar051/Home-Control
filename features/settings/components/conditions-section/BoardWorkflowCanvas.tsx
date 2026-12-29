"use client";

import { AnimatePresence, m } from "motion/react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { CanvasViewportControls } from "@/components/ui/canvas-viewport-controls";
import { Lock, Plus, Redo2, Undo2, Unlock } from "@/components/ui/dashboard-direct-icons";
import { GraphCanvas, GraphCanvasGrid, GraphCanvasPlane } from "@/components/ui/graph-canvas";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Segment } from "@/features/iot";
import {
  isAnalogInputSegment,
  isDigitalSensorInput,
  isReadOnlyInputSegment,
  useIoTStore,
  useSheetViewportGestures,
} from "@/features/iot";
import { TRANSITION_ENTER_QUICK, TRANSITION_EXIT_QUICK } from "@/lib/ease";
import { buildCanvasBezierPath } from "@/lib/graph-canvas-geometry";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import { usePortalTarget } from "@/lib/hooks/use-portal-target";
import { BoardWorkflowEdgesLayer } from "./BoardWorkflowEdgesLayer";
import { BoardWorkflowNodeCard } from "./BoardWorkflowNodeCard";
import { BoardWorkflowSimulationBar } from "./BoardWorkflowSimulationBar";
import {
  analyzeConditionFlowDiagnostics,
  buildBoardEdgeCurves,
  computeAnalogSegmentMeta,
} from "./boardCanvasHelpers";
import type { CircuitSimulationInput } from "./conditionCircuitModel";
import {
  CONDITION_PALETTE_MIME,
  type ConditionFlowGraph,
  type ConditionPaletteDragPayload,
  canConnectFlowPorts,
  evaluateFlowGraphSimulation,
  type FlowAnalogRangeData,
  type FlowNode,
  type FlowSelection,
  getFlowGraphBounds,
  getFlowNodePorts,
} from "./conditionFlowGraph";
import { useLivePinValues, useTrackedPins } from "./useLivePinValues";
import { useRafValue } from "./useRafValue";

interface BoardWorkflowCanvasProps {
  segment: Segment;
  flowGraph: ConditionFlowGraph;
  nodeSegments?: Readonly<Record<string, Segment>>;
  multiSegmentMode?: boolean;
  allSegments: readonly Segment[];
  selection: FlowSelection;
  onSelect: (next: FlowSelection, openInspector?: boolean) => void;
  onDropPaletteNode: (
    payload: ConditionPaletteDragPayload,
    worldX?: number,
    worldY?: number,
  ) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onUpdateNodeData: (nodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => void;
  onDeleteNode: (nodeId: string) => void;
  onConnectPorts: (
    sourceNodeId: string,
    sourcePortId: string,
    targetNodeId: string,
    targetPortId: string,
  ) => boolean;
  onDeleteEdge: (edgeId: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  simulation: CircuitSimulationInput;
  onSimulationChange: (patch: Partial<CircuitSimulationInput>) => void;
}

const STOP_POINTER_DOWN = (e: React.PointerEvent<HTMLElement>) => {
  e.stopPropagation();
};

export function BoardWorkflowCanvas({
  segment,
  flowGraph,
  nodeSegments,
  multiSegmentMode = false,
  allSegments,
  selection,
  onSelect,
  onDropPaletteNode,
  onMoveNode,
  onUpdateNodeData,
  onDeleteNode,
  onConnectPorts,
  onDeleteEdge,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  simulation,
  onSimulationChange,
}: BoardWorkflowCanvasProps) {
  const pinsPwmResolution = useIoTStore((s) => s.pinsPwmResolution);
  // Only the pins drawn by this canvas drive live readouts; unrelated telemetry frames
  // must not re-render the node graph.
  const trackedPins = useTrackedPins(
    useMemo(
      () => [
        segment.pin,
        ...Object.values(nodeSegments ?? {}).map((owner) => owner.pin),
        ...flowGraph.nodes.map((node) => {
          const pin = (node.data as { targetPin?: string }).targetPin;

          return typeof pin === "string" ? pin : undefined;
        }),
      ],
      [flowGraph.nodes, nodeSegments, segment.pin],
    ),
  );
  const { pinsState, pinsAnalogValue } = useLivePinValues(trackedPins);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const dashboardReduced = useDashboardReducedMotion();
  const isLiteTier = useIsLitePerformanceTier();
  const shouldAnimateMotion = animationsEnabled && !dashboardReduced;

  const viewportRef = useRef<HTMLElement | null>(null);
  const footerSlot = usePortalTarget("dashboard-footer-center");
  const lastFittedSegmentIdRef = useRef<string | null>(null);
  const prevNodeCountRef = useRef<number>(flowGraph.nodes.length);

  const [viewport, setViewport] = useState<{ x: number; y: number; zoom: number }>({
    x: 24,
    y: 28,
    zoom: 0.85,
  });
  const {
    value: transientNodePos,
    queue: queueTransientNodePos,
    flush: flushTransientNodePos,
  } = useRafValue<{
    nodeId: string;
    x: number;
    y: number;
  } | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [isCanvasDragOver, setIsCanvasDragOver] = useState(false);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  // Port-to-port click or drag connection state
  const [connectingSource, setConnectingSource] = useState<{
    nodeId: string;
    portId: string;
  } | null>(null);
  const wireCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => wireCleanupRef.current?.(), []);
  const {
    value: wireDraft,
    queue: queueWireDraft,
    flush: flushWireDraft,
  } = useRafValue<{
    sourceNodeId: string;
    sourcePortId: string;
    pointerWorldX: number;
    pointerWorldY: number;
    magneticTarget: { nodeId: string; portId: string } | null;
  } | null>(null);

  const dragRef = useRef<{
    pointerId: number;
    nodeId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    curX: number;
    curY: number;
    moved: boolean;
  } | null>(null);

  const viewportRefState = useRef(viewport);
  const {
    worldPlaneRef,
    gridLayerRef,
    initialGridStyle,
    isPanning,
    handleZoomBy,
    handleCanvasPointerDown,
    handleCanvasContextMenu,
    syncViewportToDom,
    animateToViewport,
  } = useSheetViewportGestures({
    containerRef: viewportRef,
    viewportRef: viewportRefState,
    setViewport,
    setViewportTransient: setViewport,
    isLocked,
    onBackgroundClick: () => setConnectingSource(null),
  });

  const isAnalog = isAnalogInputSegment(segment);
  const isSensor = !isAnalog && isDigitalSensorInput(segment.type, segment.digitalInputSource);
  const getNodeSegment = useCallback(
    (node: FlowNode) => (node.segmentId ? (nodeSegments?.[node.segmentId] ?? segment) : segment),
    [nodeSegments, segment],
  );

  const renderedNodes = useMemo(() => {
    if (!transientNodePos) return flowGraph.nodes;
    return flowGraph.nodes.map((node) =>
      node.id === transientNodePos.nodeId
        ? { ...node, x: transientNodePos.x, y: transientNodePos.y }
        : node,
    );
  }, [flowGraph.nodes, transientNodePos]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, FlowNode>();
    for (const n of renderedNodes) map.set(n.id, n);
    return map;
  }, [renderedNodes]);

  const diagnostics = useMemo(
    () => analyzeConditionFlowDiagnostics(segment, flowGraph, multiSegmentMode, nodeSegments),
    [flowGraph, multiSegmentMode, nodeSegments, segment],
  );

  const simResult = useMemo(
    () =>
      evaluateFlowGraphSimulation(segment, flowGraph, simulation, allSegments, pinsPwmResolution),
    [allSegments, flowGraph, pinsPwmResolution, segment, simulation],
  );

  const bounds = useMemo(() => getFlowGraphBounds(flowGraph), [flowGraph]);

  const getAnalogMetaForSegment = useCallback(
    (owner: Segment) =>
      computeAnalogSegmentMeta(
        owner,
        pinsAnalogValue,
        pinsPwmResolution,
        simulation.enabled,
        simulation.analogDisplayValue,
      ),
    [pinsAnalogValue, pinsPwmResolution, simulation.analogDisplayValue, simulation.enabled],
  );

  const analogMeta = useMemo(
    () => (isAnalog ? getAnalogMetaForSegment(segment) : null),
    [getAnalogMetaForSegment, isAnalog, segment],
  );

  const computeFittedViewport = useCallback(
    (rect: { width: number; height: number }) => {
      if (flowGraph.nodes.length <= 1) {
        return { x: 24, y: 32, zoom: 0.88 };
      }

      const availW = Math.max(260, rect.width - 28);
      const availH = Math.max(240, rect.height - 28);
      // Phones keep a readable node size and rely on panning instead of shrinking text away.
      const isNarrowCanvas = rect.width < 480;
      let minZoom = isNarrowCanvas ? 0.75 : 0.38;

      if (multiSegmentMode) {
        minZoom = isNarrowCanvas ? 0.35 : 0.16;
      }

      const fitZoom = Math.max(
        minZoom,
        Math.min(
          1,
          Math.min(availW / Math.max(1, bounds.width), availH / Math.max(1, bounds.height)),
        ),
      );
      const zoom = Number(fitZoom.toFixed(2));
      const inset = rect.width < 480 ? 10 : 16;
      const x = Math.max(inset, Math.round((rect.width - bounds.width * zoom) / 2));
      const y = Math.max(inset, Math.round((rect.height - bounds.height * zoom) / 2));

      return { x, y, zoom };
    },
    [bounds.height, bounds.width, flowGraph.nodes.length, multiSegmentMode],
  );

  // Fit on initial mount / segment switch when user hasn't manually moved camera
  useEffect(() => {
    const fitIdentity = multiSegmentMode ? "shared-condition-canvas" : segment.id;
    if (lastFittedSegmentIdRef.current === fitIdentity) return;
    lastFittedSegmentIdRef.current = fitIdentity;
    prevNodeCountRef.current = flowGraph.nodes.length;
    setConnectingSource(null);
    flushWireDraft(null);
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 120 && rect.height > 120) {
      const fitted = computeFittedViewport(rect);
      syncViewportToDom(fitted);
      setViewport(fitted);
    }
  }, [
    computeFittedViewport,
    flowGraph.nodes.length,
    flushWireDraft,
    multiSegmentMode,
    segment.id,
    syncViewportToDom,
  ]);

  // Auto-fit when a newly added node extends outside the visible canvas bounds
  useEffect(() => {
    const prevCount = prevNodeCountRef.current;
    prevNodeCountRef.current = flowGraph.nodes.length;
    if (flowGraph.nodes.length <= prevCount) return;

    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 120 || rect.height <= 120) return;

    const vp = viewportRefState.current;
    const hasOutOfBoundsNode = flowGraph.nodes.some((n) => {
      const rightPx = vp.x + (n.x + n.width + 16) * vp.zoom;
      const bottomPx = vp.y + (n.y + n.height + 16) * vp.zoom;
      const leftPx = vp.x + (n.x - 16) * vp.zoom;
      return leftPx < 0 || rightPx > rect.width || bottomPx > rect.height;
    });

    if (!hasOutOfBoundsNode) return;

    const fitted = computeFittedViewport(rect);
    // The fit floor keeps node text readable on phones, so a wide graph cannot always
    // shrink to fit. In that case centre the node that was just added instead of
    // leaving it somewhere off-screen.
    const newestNode = flowGraph.nodes[flowGraph.nodes.length - 1];
    const newestVisible =
      newestNode &&
      fitted.x + newestNode.x * fitted.zoom >= 0 &&
      fitted.y + newestNode.y * fitted.zoom >= 0 &&
      fitted.x + (newestNode.x + newestNode.width) * fitted.zoom <= rect.width &&
      fitted.y + (newestNode.y + newestNode.height) * fitted.zoom <= rect.height;

    const next =
      newestNode && !newestVisible
        ? {
            x: Math.round(rect.width / 2 - (newestNode.x + newestNode.width / 2) * fitted.zoom),
            y: Math.round(rect.height / 2 - (newestNode.y + newestNode.height / 2) * fitted.zoom),
            zoom: fitted.zoom,
          }
        : fitted;

    syncViewportToDom(next);
    setViewport(next);
  }, [computeFittedViewport, flowGraph.nodes, syncViewportToDom]);

  const isWiring = Boolean(wireDraft);

  // Keep Escape cancelling click-to-connect mode cleanly
  useEffect(() => {
    if (!connectingSource && !isWiring) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        wireCleanupRef.current?.();
        setConnectingSource(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [connectingSource, isWiring]);

  const handleFitView = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    animateToViewport(
      computeFittedViewport(el.getBoundingClientRect()),
      shouldAnimateMotion ? 260 : 0,
    );
  }, [animateToViewport, computeFittedViewport, shouldAnimateMotion]);

  const handleNodePointerDown = (node: FlowNode, e: React.PointerEvent<HTMLElement>) => {
    if (isLocked || e.button !== 0 || dragRef.current) return;
    if (
      (e.target as HTMLElement).closest("button, input, select, textarea, label, [data-cond-port]")
    ) {
      return;
    }
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    dragRef.current = {
      pointerId: e.pointerId,
      nodeId: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: node.x,
      origY: node.y,
      curX: node.x,
      curY: node.y,
      moved: false,
    };
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) <= 4) return;
    drag.moved = true;
    const zoom = Math.max(0.25, viewportRefState.current.zoom);
    drag.curX = Math.round(drag.origX + dx / zoom);
    drag.curY = Math.round(drag.origY + dy / zoom);
    queueTransientNodePos({ nodeId: drag.nodeId, x: drag.curX, y: drag.curY });
  };

  const finishNodeDrag = (e: React.PointerEvent<HTMLElement>, commit: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    flushTransientNodePos(null);
    if (commit && drag.moved && (drag.curX !== drag.origX || drag.curY !== drag.origY)) {
      onMoveNode(drag.nodeId, drag.curX, drag.curY);
    }
  };

  const handleCanvasDragOver = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!isCanvasDragOver) setIsCanvasDragOver(true);
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLElement>) => {
    setIsCanvasDragOver(false);
    const raw =
      e.dataTransfer.getData(CONDITION_PALETTE_MIME) || e.dataTransfer.getData("text/plain");
    if (!raw || !viewportRef.current) return;
    try {
      const payload = JSON.parse(raw) as ConditionPaletteDragPayload;
      if (!payload || typeof payload.kind !== "string") return;
      e.preventDefault();
      const rect = viewportRef.current.getBoundingClientRect();
      const vp = viewportRefState.current;
      const worldX = Math.round((e.clientX - rect.left - vp.x) / vp.zoom - 110);
      const worldY = Math.round((e.clientY - rect.top - vp.y) / vp.zoom - 52);
      onDropPaletteNode(payload, worldX, worldY);
    } catch {
      // Ignore malformed external drops
    }
  };

  // Workflows-style Drag-to-Wire + Magnetic Snap + Click-to-Connect on Output Ports
  const handleStartOutputPort = (
    sourceNode: FlowNode,
    sourcePortId: string,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (e.button !== 0 || isLocked) return;
    e.stopPropagation();
    e.preventDefault();

    const container = viewportRef.current;
    if (!container) return;

    wireCleanupRef.current?.();
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    let hasDragged = false;
    let latestMagnetic: { nodeId: string; portId: string } | null = null;

    const findNearestCompatibleInput = (
      worldX: number,
      worldY: number,
    ): { nodeId: string; portId: string; anchorX: number; anchorY: number } | null => {
      let best: { nodeId: string; portId: string; anchorX: number; anchorY: number } | null = null;
      let bestDistSq = 46 * 46;

      for (const candidate of renderedNodes) {
        if (candidate.id === sourceNode.id) continue;
        const candidateSegment = getNodeSegment(candidate);
        const ports = getFlowNodePorts(candidate, isAnalogInputSegment(candidateSegment));
        for (const inPort of ports.inPorts) {
          const check = canConnectFlowPorts(
            flowGraph,
            getNodeSegment(sourceNode),
            sourceNode.id,
            sourcePortId,
            candidate.id,
            inPort.id,
            allSegments,
          );
          if (!check.ok) continue;

          const anchorX = candidate.x;
          const anchorY = candidate.y + inPort.offsetY;
          const dSq = (worldX - anchorX) ** 2 + (worldY - anchorY) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = { nodeId: candidate.id, portId: inPort.id, anchorX, anchorY };
          }
        }
      }
      return best;
    };

    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      if (!hasDragged && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > 6) {
        hasDragged = true;
      }
      if (!hasDragged) return;

      const rect = container.getBoundingClientRect();
      const vp = viewportRefState.current;
      const worldX = (moveEvent.clientX - rect.left - vp.x) / vp.zoom;
      const worldY = (moveEvent.clientY - rect.top - vp.y) / vp.zoom;
      const snap = findNearestCompatibleInput(worldX, worldY);
      latestMagnetic = snap ? { nodeId: snap.nodeId, portId: snap.portId } : null;

      queueWireDraft({
        sourceNodeId: sourceNode.id,
        sourcePortId,
        pointerWorldX: snap ? snap.anchorX : worldX,
        pointerWorldY: snap ? snap.anchorY : worldY,
        magneticTarget: latestMagnetic,
      });
    };

    const cleanup = () => {
      wireCleanupRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      flushWireDraft(null);
    };

    const onCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId === pointerId) cleanup();
    };

    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      cleanup();

      if (!hasDragged) {
        setConnectingSource((prev) =>
          prev?.nodeId === sourceNode.id && prev.portId === sourcePortId
            ? null
            : { nodeId: sourceNode.id, portId: sourcePortId },
        );
        return;
      }

      const under = document.elementFromPoint(upEvent.clientX, upEvent.clientY);
      const inPortEl = under?.closest("[data-cond-port='in']");
      const targetNodeId = inPortEl?.getAttribute("data-node-id") ?? latestMagnetic?.nodeId;
      const targetPortId = inPortEl?.getAttribute("data-port-id") ?? latestMagnetic?.portId ?? "in";

      if (targetNodeId) {
        onConnectPorts(sourceNode.id, sourcePortId, targetNodeId, targetPortId);
        setConnectingSource(null);
      }
    };

    wireCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onCancel, { passive: true });
  };

  const handleCompleteInputPort = (
    targetNode: FlowNode,
    targetPortId: string,
    e: React.MouseEvent<HTMLButtonElement>,
  ) => {
    e.stopPropagation();
    if (!connectingSource) {
      onSelect({ kind: "node", nodeId: targetNode.id }, true);
      return;
    }
    const ok = onConnectPorts(
      connectingSource.nodeId,
      connectingSource.portId,
      targetNode.id,
      targetPortId,
    );
    if (ok) {
      setConnectingSource(null);
    }
  };

  const edgeCurves = useMemo(
    () => buildBoardEdgeCurves(flowGraph, nodeMap, diagnostics, getNodeSegment),
    [diagnostics, flowGraph, getNodeSegment, nodeMap],
  );

  const draftWireCurve = useMemo(() => {
    if (!wireDraft) return null;
    const src = nodeMap.get(wireDraft.sourceNodeId);
    if (!src) return null;
    const outPorts = getFlowNodePorts(src, isAnalogInputSegment(getNodeSegment(src))).outPorts;
    const port = outPorts.find((p) => p.id === wireDraft.sourcePortId) ?? outPorts[0];
    const startX = src.x + src.width;
    const startY = src.y + (port?.offsetY ?? src.height / 2);
    const endX = wireDraft.pointerWorldX;
    const endY = wireDraft.pointerWorldY;
    const dx = Math.max(46, Math.abs(endX - startX) * 0.48);
    return {
      ...buildCanvasBezierPath(startX, startY, endX, endY, dx),
      snapped: Boolean(wireDraft.magneticTarget),
    };
  }, [getNodeSegment, nodeMap, wireDraft]);

  const analogRangeNodes = useMemo(
    () =>
      flowGraph.nodes.filter(
        (n): n is FlowNode & { data: FlowAnalogRangeData } =>
          n.kind === "analog_range" && (!multiSegmentMode || n.segmentId === segment.id),
      ),
    [flowGraph.nodes, multiSegmentMode, segment.id],
  );

  const liveDigitalState = Boolean(pinsState[segment.pin] ?? segment.state);
  const allOutputSegments = useMemo(
    () =>
      allSegments.filter(
        (s) =>
          s.type !== "placeholder" &&
          !isReadOnlyInputSegment(s) &&
          s.pin.trim().length > 0 &&
          s.pin.trim() !== segment.pin.trim(),
      ),
    [allSegments, segment.pin],
  );

  const footerControls = (
    <div
      dir="rtl"
      data-canvas-chrome="true"
      onPointerDown={STOP_POINTER_DOWN}
      className={
        footerSlot
          ? "pointer-events-auto flex max-w-full items-center justify-center"
          : "pointer-events-none absolute inset-x-0 bottom-[var(--workspace-dock-clearance)] z-30 flex items-center justify-center px-2 md:bottom-2.5"
      }
    >
      <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl border border-border-color bg-card-bg-solid/95 px-2 py-1 text-xs shadow-lg">
        {/* Undo / Redo matching WorkflowsFooterControls */}
        <div className="flex items-center gap-0.5 border-e border-border-color pe-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={onUndo}
                  aria-label="برگشت به مرحله قبل (Ctrl+Z)"
                  className="inline-flex size-8 md:size-7 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-secondary hover:text-text-primary disabled:opacity-35"
                >
                  <Undo2 className="size-3.5" aria-hidden="true" />
                </button>
              }
            />
            <TooltipContent>برگشت به عقب (Ctrl+Z)</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={onRedo}
                  aria-label="انجام مجدد تغییر (Ctrl+Y)"
                  className="inline-flex size-8 md:size-7 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-secondary hover:text-text-primary disabled:opacity-35"
                >
                  <Redo2 className="size-3.5" aria-hidden="true" />
                </button>
              }
            />
            <TooltipContent>رفتن به جلو (Ctrl+Y)</TooltipContent>
          </Tooltip>
        </div>

        <CanvasViewportControls
          zoom={viewport.zoom}
          onZoomBy={handleZoomBy}
          onFitView={handleFitView}
          trackZoom
        />

        <div className="flex items-center border-s border-border-color ps-1">
          <button
            type="button"
            aria-pressed={isLocked}
            onClick={() => setIsLocked((prev) => !prev)}
            aria-label={isLocked ? "باز کردن قفل بوم" : "قفل کردن بوم"}
            className={`inline-flex h-8 md:h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs md:text-micro font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
              isLocked
                ? "bg-warning-soft text-warning"
                : "text-text-muted hover:bg-secondary hover:text-text-primary"
            }`}
          >
            {isLocked ? (
              <Lock className="size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Unlock className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">{isLocked ? "قفل" : "آزاد"}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      dir="rtl"
      className="@container/canvas relative flex size-full min-h-0 flex-1 flex-col overflow-clip bg-bg-main"
    >
      {/* Quick-add strip: one row on wide panels, horizontally scrollable on phones */}
      <div className="shrink-0 border-b border-border-color bg-card-bg/85 px-2 py-1.5 @min-[460px]/canvas:px-3">
        <div className="flex flex-col gap-1.5 @min-[680px]/canvas:flex-row @min-[680px]/canvas:items-center @min-[680px]/canvas:justify-between @min-[680px]/canvas:gap-2">
          <div className="hidden min-w-0 items-center gap-1.5 @min-[420px]/canvas:flex @min-[460px]/canvas:gap-2">
            <span
              dir="ltr"
              className="shrink-0 rounded-md border border-border-color bg-bg-main px-1.5 py-0.5 font-mono text-nano font-bold tabular-nums text-accent3"
            >
              {isAnalog ? "AI" : "DI"} · GPIO {segment.pin}
            </span>
            <span className="min-w-0 truncate text-xs font-bold text-text-primary">
              <bdi>{segment.title}</bdi>
            </span>
            {!isAnalog && (
              <span
                className={`shrink-0 text-micro font-semibold ${
                  liveDigitalState ? "text-success" : "text-text-muted"
                }`}
              >
                · {liveDigitalState ? "فعال" : "عادی"}
              </span>
            )}
          </div>

          <div
            data-canvas-chrome="true"
            onPointerDown={STOP_POINTER_DOWN}
            className="custom-scrollbar -mx-1 flex min-w-0 items-center gap-1 overflow-x-auto px-1 pb-0.5 @min-[680px]/canvas:mx-0 @min-[680px]/canvas:overflow-visible @min-[680px]/canvas:px-0 @min-[680px]/canvas:pb-0"
          >
            {/* On the narrowest panels the input identity folds into this scroll row. */}
            <span
              dir="ltr"
              className="inline-flex shrink-0 items-center rounded-md border border-border-color bg-bg-main px-1.5 py-0.5 font-mono text-nano font-bold tabular-nums text-accent3 @min-[420px]/canvas:hidden"
            >
              {isAnalog ? "AI" : "DI"} · GPIO {segment.pin}
            </span>
            {isAnalog ? (
              <button
                type="button"
                onClick={() => onDropPaletteNode({ kind: "analog_range" })}
                className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-success/45 bg-success/10 px-2.5 text-xs font-bold text-success transition-colors hover:bg-success hover:text-white @min-[680px]/canvas:h-7 @min-[680px]/canvas:px-2 @min-[680px]/canvas:text-micro"
              >
                <Plus className="size-3.5 shrink-0 @min-[680px]/canvas:size-3" aria-hidden="true" />
                <span>بازه آستانه</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onDropPaletteNode({ kind: "digital_state", reqHold: 0 })}
                className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-success/45 bg-success/10 px-2.5 text-xs font-bold text-success transition-colors hover:bg-success hover:text-white @min-[680px]/canvas:h-7 @min-[680px]/canvas:px-2 @min-[680px]/canvas:text-micro"
              >
                <Plus className="size-3.5 shrink-0 @min-[680px]/canvas:size-3" aria-hidden="true" />
                <span>حالت محرک</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onDropPaletteNode({ kind: "timer", actionType: 1, delay: 3 })}
              className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-warning/45 bg-warning/10 px-2.5 text-xs font-bold text-warning transition-colors hover:bg-warning hover:text-black @min-[680px]/canvas:h-7 @min-[680px]/canvas:px-2 @min-[680px]/canvas:text-micro"
            >
              <Plus className="size-3.5 shrink-0 @min-[680px]/canvas:size-3" aria-hidden="true" />
              <span>تایمر</span>
            </button>

            <button
              type="button"
              onClick={() => onDropPaletteNode({ kind: "guard", conditionLogic: "and" })}
              className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-border-color bg-bg-main px-2.5 text-xs font-semibold text-text-primary transition-colors hover:border-accent3 hover:text-accent3 @min-[680px]/canvas:h-7 @min-[680px]/canvas:px-2 @min-[680px]/canvas:text-micro"
            >
              <Plus className="size-3.5 shrink-0 @min-[680px]/canvas:size-3" aria-hidden="true" />
              <span>شرط کمکی</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onDropPaletteNode({
                  kind: "output",
                  actionKind: allOutputSegments.length > 0 ? "segment" : "http",
                  targetPin: allOutputSegments[0]?.pin ?? "",
                })
              }
              className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-accent3/50 bg-accent3/10 px-2.5 text-xs font-bold text-accent3 transition-colors hover:bg-accent3 hover:text-accent3-foreground @min-[680px]/canvas:h-7 @min-[680px]/canvas:px-2 @min-[680px]/canvas:text-micro"
            >
              <Plus className="size-3.5 shrink-0 @min-[680px]/canvas:size-3" aria-hidden="true" />
              <span>قطعه خروجی</span>
            </button>
          </div>
        </div>
      </div>

      {/* Analog Spectrum Bar */}
      {isAnalog && analogMeta && (
        <div className="shrink-0 border-b border-border-color/70 bg-card-bg/60 px-2 py-1.5 @min-[460px]/canvas:px-3">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-micro leading-5">
            <span className="text-pretty font-semibold text-text-secondary">
              بازهٔ مقایسه: {analogMeta.displayRange.min} تا {analogMeta.displayRange.max}{" "}
              {analogMeta.displayRange.unit}
            </span>
            <span dir="ltr" className="font-mono font-bold tabular-nums text-text-primary">
              {simulation.enabled ? "شبیه‌سازی: " : "زنده: "}
              {analogMeta.displayRange.precision > 0
                ? analogMeta.activeValue.toFixed(analogMeta.displayRange.precision)
                : Math.round(analogMeta.activeValue)}{" "}
              {analogMeta.displayRange.unit}
            </span>
          </div>

          <div className="relative h-5 w-full overflow-hidden rounded-lg border border-border-color bg-card-bg-solid">
            {analogRangeNodes.map((rangeNode, rIdx) => {
              const ar = rangeNode.data;
              const d1 = analogMeta.toDisp(ar.minValue);
              const d2 = analogMeta.toDisp(ar.maxValue);
              const minD = Math.min(d1, d2);
              const maxD = Math.max(d1, d2);
              const span = Math.max(
                0.0001,
                analogMeta.displayRange.max - analogMeta.displayRange.min,
              );
              const minPct = Math.max(
                0,
                Math.min(100, ((minD - analogMeta.displayRange.min) / span) * 100),
              );
              const maxPct = Math.max(
                0,
                Math.min(100, ((maxD - analogMeta.displayRange.min) / span) * 100),
              );
              const widthPct = Math.max(2, maxPct - minPct);
              const isSelected = selection.kind === "node" && selection.nodeId === rangeNode.id;
              const isSimHit = simulation.enabled && simResult.activeNodeIds.has(rangeNode.id);

              let bandToneClass = "bg-accent3/15 text-text-primary hover:bg-accent3/25";

              if (isSimHit) {
                bandToneClass = "bg-success/85 text-white ring-1 ring-success";
              } else if (isSelected) {
                bandToneClass = "bg-accent3/35 text-accent3 ring-1 ring-accent3";
              }

              return (
                <button
                  key={rangeNode.id}
                  type="button"
                  onClick={() => onSelect({ kind: "node", nodeId: rangeNode.id }, true)}
                  style={{ left: `${minPct}%`, width: `${widthPct}%` }}
                  className={`absolute inset-y-0.5 flex cursor-pointer items-center justify-center overflow-hidden rounded text-nano font-bold transition-[background-color,color,opacity] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${bandToneClass} ${!ar.enabled ? "opacity-40" : ""}`}
                >
                  B{rIdx + 1}
                </button>
              );
            })}

            <div
              style={{ left: `${analogMeta.markerPct}%` }}
              className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-destructive"
            />
          </div>
        </div>
      )}

      {/* Dry-Run Offline Simulation Bar (Strictly Local — Zero Hardware Commands) */}
      {simulation.enabled && (
        <BoardWorkflowSimulationBar
          isAnalog={isAnalog}
          isSensor={isSensor}
          analogMeta={analogMeta}
          simulation={simulation}
          simResult={simResult}
          onSimulationChange={onSimulationChange}
        />
      )}

      {/* Infinite Workflows-Style Node Canvas with Drag-and-Drop & Port-to-Port Wiring */}
      <GraphCanvas
        ref={viewportRef}
        aria-label="بوم گره‌محور طراحی شرط‌های ورودی"
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={(e) => finishNodeDrag(e, true)}
        onPointerCancel={(e) => finishNodeDrag(e, false)}
        onLostPointerCapture={(e) => finishNodeDrag(e, false)}
        onContextMenu={handleCanvasContextMenu}
        onDragOver={handleCanvasDragOver}
        onDragLeave={() => setIsCanvasDragOver(false)}
        onDrop={handleCanvasDrop}
        className={`min-h-0 select-none transition-colors ${
          isPanning ? "cursor-grabbing" : "cursor-default"
        } ${isCanvasDragOver ? "ring-2 ring-inset ring-accent3/50" : ""}`}
      >
        {/* GPU Dot-Grid Layer */}
        <GraphCanvasGrid ref={gridLayerRef} style={initialGridStyle} />

        {/* Click-to-Connect Instruction Banner */}
        <AnimatePresence>
          {connectingSource && (
            <m.div
              key="connecting-banner"
              dir="rtl"
              data-canvas-chrome="true"
              initial={shouldAnimateMotion ? { opacity: 0, scale: 0.95, y: -6 } : false}
              animate={{
                opacity: 1,
                scale: 1,
                y: 0,
                transition: shouldAnimateMotion ? TRANSITION_ENTER_QUICK : { duration: 0 },
              }}
              exit={
                shouldAnimateMotion
                  ? { opacity: 0, scale: 0.96, y: -4, transition: TRANSITION_EXIT_QUICK }
                  : { opacity: 0, transition: { duration: 0 } }
              }
              onPointerDown={STOP_POINTER_DOWN}
              className="absolute top-3 left-1/2 z-30 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-2 rounded-xl border border-accent3/45 bg-card-bg-solid px-3 py-1.5 text-micro font-bold text-accent3 shadow-lg"
            >
              <span className="min-w-0 break-words">
                پورت ورودی گره مقصد را انتخاب کن (یا Esc برای لغو)
              </span>
              <button
                type="button"
                onClick={() => setConnectingSource(null)}
                className="cursor-pointer rounded-md bg-accent3 px-2 py-0.5 text-nano text-accent3-foreground"
              >
                لغو
              </button>
            </m.div>
          )}
        </AnimatePresence>

        {/* Transformed Infinite Plane */}
        <GraphCanvasPlane ref={worldPlaneRef} viewport={viewport}>
          <BoardWorkflowEdgesLayer
            edgeCurves={edgeCurves}
            draftWireCurve={draftWireCurve}
            selection={selection}
            simulationEnabled={simulation.enabled}
            activeEdgeIds={simResult.activeEdgeIds}
            hoveredEdgeId={hoveredEdgeId}
            shouldAnimateMotion={shouldAnimateMotion}
            isLiteTier={isLiteTier}
            onSelect={onSelect}
            onDeleteEdge={onDeleteEdge}
            onHoverEdge={setHoveredEdgeId}
            stopPointerDown={STOP_POINTER_DOWN}
          />

          {/* Interactive Flow Node Cards */}
          {renderedNodes.map((node) => {
            const nodeSegment = getNodeSegment(node);
            const nodeAnalogMeta = isAnalogInputSegment(nodeSegment)
              ? getAnalogMetaForSegment(nodeSegment)
              : null;

            const wireSource = wireDraft
              ? { nodeId: wireDraft.sourceNodeId, portId: wireDraft.sourcePortId }
              : connectingSource;

            const magneticPortId =
              wireDraft?.magneticTarget?.nodeId === node.id ? wireDraft.magneticTarget.portId : null;

            return (
              <BoardWorkflowNodeCard
                key={node.id}
                node={node}
                nodeSegment={nodeSegment}
                flowGraph={flowGraph}
                nodeMap={nodeMap}
                allSegments={allSegments}
                pinsPwmResolution={pinsPwmResolution}
                nodeAnalogMeta={nodeAnalogMeta}
                isSelected={selection.kind === "node" && selection.nodeId === node.id}
                isSimActive={simulation.enabled && simResult.activeNodeIds.has(node.id)}
                isUnwired={diagnostics.unwiredNodeIds.has(node.id)}
                isDangling={diagnostics.danglingNodeIds.has(node.id)}
                isLocked={isLocked}
                shouldAnimateMotion={shouldAnimateMotion}
                connectingSource={connectingSource}
                wireSource={wireSource}
                magneticPortId={magneticPortId}
                isMagneticTarget={wireDraft?.magneticTarget?.nodeId === node.id}
                getNodeSegment={getNodeSegment}
                onSelect={onSelect}
                onNodePointerDown={handleNodePointerDown}
                onStartOutputPort={handleStartOutputPort}
                onToggleConnectSource={(source) =>
                  setConnectingSource((current) =>
                    current?.nodeId === source.nodeId && current.portId === source.portId
                      ? null
                      : source,
                  )
                }
                onCompleteInputPort={handleCompleteInputPort}
                onUpdateNodeData={onUpdateNodeData}
                onDeleteNode={onDeleteNode}
                stopPointerDown={STOP_POINTER_DOWN}
              />
            );
          })}
        </GraphCanvasPlane>

        {/* Unobtrusive Empty Starter Hint when no wires exist yet */}
        {flowGraph.edges.length === 0 && flowGraph.nodes.length <= 1 && (
          <div
            dir="rtl"
            data-block-interactive="true"
            className="pointer-events-none absolute inset-x-4 bottom-[calc(var(--workspace-dock-clearance)+3.5rem)] z-20 flex justify-center md:bottom-12"
          >
            <div className="pointer-events-auto max-w-md rounded-2xl border border-dashed border-border-color bg-card-bg-solid/95 px-5 py-3.5 text-center shadow-sm">
              <p className="text-xs font-bold text-text-primary">این ورودی هنوز شرطی ندارد</p>
              <p className="mt-1 text-xs leading-5 text-text-muted">
                {isAnalog
                  ? "از نوار بالا گره «بازه آستانه» را اضافه کن، بعد تایمر و قطعه خروجی را به آن وصل کن."
                  : "از نوار بالا «حالت محرک» یا «تایمر» را اضافه کن و خروجی گره ورودی را به آن وصل کن."}
              </p>
            </div>
          </div>
        )}

        {footerSlot ? createPortal(footerControls, footerSlot) : footerControls}
      </GraphCanvas>
    </div>
  );
}
