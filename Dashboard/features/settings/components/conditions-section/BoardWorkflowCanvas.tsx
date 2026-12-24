"use client";

import { AnimatePresence, m } from "motion/react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CompositedBezierParticle } from "@/components/motion/composited-bezier-particle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { CanvasViewportControls } from "@/components/ui/canvas-viewport-controls";
import {
  Activity,
  BellDot,
  ClockIcon,
  Globe,
  Lock,
  Minus,
  MousePointerClick,
  Plus,
  Power,
  Redo2,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Unlock,
  X,
} from "@/components/ui/dashboard-direct-icons";
import { GraphCanvas, GraphCanvasGrid, GraphCanvasPlane } from "@/components/ui/graph-canvas";
import { GraphNodeDragHandle, GraphNodeHeader, GraphNodePort } from "@/components/ui/graph-node";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Segment } from "@/features/iot";
import {
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  DEFAULT_HOLD_REPEAT_INTERVAL_MS,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  getSegmentIcon,
  isAnalogInputSegment,
  isAnalogOutputSegment,
  isDigitalSensorInput,
  isReadOnlyInputSegment,
  NodePerimeterSpark,
  normalizeAnalogInputInterpretation,
  RULE_TRIGGER_DOUBLE_CLICK,
  useIoTStore,
  useSheetViewportGestures,
} from "@/features/iot";
import { SPRING_BOUNCE, TRANSITION_ENTER_QUICK, TRANSITION_EXIT_QUICK } from "@/lib/ease";
import { buildCanvasBezierPath } from "@/lib/graph-canvas-geometry";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import { usePortalTarget } from "@/lib/hooks/use-portal-target";
import type { CircuitSimulationInput } from "./conditionCircuitModel";
import {
  analyzeFlowGraph,
  CONDITION_PALETTE_MIME,
  type ConditionFlowGraph,
  type ConditionPaletteDragPayload,
  canConnectFlowPorts,
  describeFlowNodeCard,
  evaluateFlowGraphSimulation,
  type FlowAnalogRangeData,
  type FlowDigitalStateData,
  type FlowGuardData,
  type FlowNode,
  type FlowOutputData,
  type FlowSelection,
  type FlowTimerData,
  getFlowGraphBounds,
  getFlowNodePorts,
} from "./conditionFlowGraph";
import { computeRangeTrackGeometry } from "./rangeSliderMath";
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

const DIGITAL_SIM_PATTERNS: ReadonlyArray<{ hold: number; label: string }> = [
  { hold: 0, label: "تک‌کلیک" },
  { hold: RULE_TRIGGER_DOUBLE_CLICK, label: "دابل‌کلیک" },
  { hold: 3, label: "۳ ثانیه" },
  { hold: 5, label: "۵ ثانیه" },
  { hold: 10, label: "۱۰ ثانیه" },
  { hold: -DEFAULT_HOLD_REPEAT_INTERVAL_MS, label: "تکرار" },
];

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

  const diagnostics = useMemo(() => {
    if (!multiSegmentMode || !nodeSegments) return analyzeFlowGraph(segment, flowGraph);

    const reachableFromInputIds = new Set<string>();
    const completeNodeIds = new Set<string>();
    const unwiredNodeIds = new Set<string>();
    const danglingNodeIds = new Set<string>();
    const edgeBranchById = new Map<
      string,
      {
        side?: "high" | "low";
        analogEdge?: "enter" | "exit" | "proportional";
        rangeNodeId?: string;
      }
    >();

    for (const owner of Object.values(nodeSegments)) {
      const prefix = `${owner.id}::`;
      const localNodes = flowGraph.nodes
        .filter((node) => node.segmentId === owner.id)
        .map((node) => ({ ...node, id: node.id.slice(prefix.length), segmentId: undefined }));
      const localEdges = flowGraph.edges
        .filter((edge) => edge.id.startsWith(prefix))
        .map((edge) => ({
          ...edge,
          id: edge.id.slice(prefix.length),
          sourceNodeId: edge.sourceNodeId.slice(prefix.length),
          targetNodeId: edge.targetNodeId.slice(prefix.length),
        }));
      const local = analyzeFlowGraph(owner, { nodes: localNodes, edges: localEdges });
      for (const id of local.reachableFromInputIds) reachableFromInputIds.add(`${prefix}${id}`);
      for (const id of local.completeNodeIds) completeNodeIds.add(`${prefix}${id}`);
      for (const id of local.unwiredNodeIds) unwiredNodeIds.add(`${prefix}${id}`);
      for (const id of local.danglingNodeIds) danglingNodeIds.add(`${prefix}${id}`);
      for (const [id, branch] of local.edgeBranchById) edgeBranchById.set(`${prefix}${id}`, branch);
    }

    return {
      reachableFromInputIds,
      completeNodeIds,
      unwiredNodeIds,
      danglingNodeIds,
      edgeBranchById,
    };
  }, [flowGraph, multiSegmentMode, nodeSegments, segment]);

  const simResult = useMemo(
    () =>
      evaluateFlowGraphSimulation(segment, flowGraph, simulation, allSegments, pinsPwmResolution),
    [allSegments, flowGraph, pinsPwmResolution, segment, simulation],
  );

  const bounds = useMemo(() => getFlowGraphBounds(flowGraph), [flowGraph]);

  const analogMeta = useMemo(() => {
    if (!isAnalog) return null;
    const resolution = clampAdcResolution(pinsPwmResolution[segment.pin] ?? segment.adcResolution);
    const liveRaw = clampAdcValue(
      pinsAnalogValue[segment.pin] ?? segment.analogValue ?? 0,
      resolution,
    );
    const interpretation = normalizeAnalogInputInterpretation(
      segment.analogInterpretation,
      segment.analogInputSource ?? "sensor",
      resolution,
    );
    const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
    const toDisp = (raw: number) => analogInputRawToDisplayValue(raw, interpretation, resolution);
    const liveDisp = toDisp(liveRaw);
    const span = Math.max(0.0001, displayRange.max - displayRange.min);
    const activeValue = simulation.enabled ? simulation.analogDisplayValue : liveDisp;
    const markerPct = Math.max(0, Math.min(100, ((activeValue - displayRange.min) / span) * 100));
    return { resolution, displayRange, toDisp, liveDisp, activeValue, markerPct };
  }, [
    isAnalog,
    pinsAnalogValue,
    pinsPwmResolution,
    segment.adcResolution,
    segment.analogInputSource,
    segment.analogInterpretation,
    segment.analogValue,
    segment.pin,
    simulation.analogDisplayValue,
    simulation.enabled,
  ]);

  const getAnalogMetaForSegment = useCallback(
    (owner: Segment) => {
      if (!isAnalogInputSegment(owner)) return null;
      const resolution = clampAdcResolution(pinsPwmResolution[owner.pin] ?? owner.adcResolution);
      const liveRaw = clampAdcValue(
        pinsAnalogValue[owner.pin] ?? owner.analogValue ?? 0,
        resolution,
      );
      const interpretation = normalizeAnalogInputInterpretation(
        owner.analogInterpretation,
        owner.analogInputSource ?? "sensor",
        resolution,
      );
      const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
      const toDisp = (raw: number) => analogInputRawToDisplayValue(raw, interpretation, resolution);
      const liveDisp = toDisp(liveRaw);
      const span = Math.max(0.0001, displayRange.max - displayRange.min);
      const activeValue = simulation.enabled ? simulation.analogDisplayValue : liveDisp;
      const markerPct = Math.max(0, Math.min(100, ((activeValue - displayRange.min) / span) * 100));
      return { resolution, displayRange, toDisp, liveDisp, activeValue, markerPct };
    },
    [pinsAnalogValue, pinsPwmResolution, simulation.analogDisplayValue, simulation.enabled],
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
      const minZoom = multiSegmentMode
        ? isNarrowCanvas
          ? 0.35
          : 0.16
        : isNarrowCanvas
          ? 0.75
          : 0.38;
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

  const edgeCurves = useMemo(() => {
    return flowGraph.edges
      .map((edge) => {
        const src = nodeMap.get(edge.sourceNodeId);
        const dst = nodeMap.get(edge.targetNodeId);
        if (!src || !dst) return null;

        const srcPorts = getFlowNodePorts(src, isAnalogInputSegment(getNodeSegment(src))).outPorts;
        const dstPorts = getFlowNodePorts(dst, isAnalogInputSegment(getNodeSegment(dst))).inPorts;
        const srcPort = srcPorts.find((p) => p.id === edge.sourcePortId) ?? srcPorts[0];
        const dstPort = dstPorts.find((p) => p.id === edge.targetPortId) ?? dstPorts[0];

        const startX = src.x + src.width;
        const startY = src.y + (srcPort?.offsetY ?? src.height / 2);
        const endX = dst.x;
        const endY = dst.y + (dstPort?.offsetY ?? dst.height / 2);
        const dx = Math.max(46, Math.abs(endX - startX) * 0.48);
        const branchInfo = diagnostics.edgeBranchById.get(edge.id);
        const branchLabel =
          edge.sourcePortId === "out-high"
            ? "HIGH"
            : edge.sourcePortId === "out-low"
              ? "LOW"
              : edge.sourcePortId === "out-enter"
                ? "ورود"
                : edge.sourcePortId === "out-exit"
                  ? "خروج"
                  : edge.sourcePortId === "out-prop"
                    ? "تناسب"
                    : "";

        return {
          edge,
          branchLabel,
          isWarningTone:
            edge.sourcePortId === "out-low" ||
            edge.sourcePortId === "out-exit" ||
            branchInfo?.side === "low",
          isAccentTone:
            edge.sourcePortId === "out-prop" || branchInfo?.analogEdge === "proportional",
          geometry: buildCanvasBezierPath(startX, startY, endX, endY, dx),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [diagnostics.edgeBranchById, flowGraph.edges, getNodeSegment, nodeMap]);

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
            className={`inline-flex h-8 md:h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs md:text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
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
              className="shrink-0 rounded-md border border-border-color bg-bg-main px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-accent3"
            >
              {isAnalog ? "AI" : "DI"} · GPIO {segment.pin}
            </span>
            <span className="min-w-0 truncate text-xs font-bold text-text-primary">
              <bdi>{segment.title}</bdi>
            </span>
            {!isAnalog && (
              <span
                className={`shrink-0 text-[11px] font-semibold ${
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
              className="inline-flex shrink-0 items-center rounded-md border border-border-color bg-bg-main px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-accent3 @min-[420px]/canvas:hidden"
            >
              {isAnalog ? "AI" : "DI"} · GPIO {segment.pin}
            </span>
            {isAnalog ? (
              <button
                type="button"
                onClick={() => onDropPaletteNode({ kind: "analog_range" })}
                className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-success/45 bg-success/10 px-2.5 text-xs font-bold text-success transition-colors hover:bg-success hover:text-white @min-[680px]/canvas:h-7 @min-[680px]/canvas:px-2 @min-[680px]/canvas:text-[11px]"
              >
                <Plus className="size-3.5 shrink-0 @min-[680px]/canvas:size-3" aria-hidden="true" />
                <span>بازه آستانه</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onDropPaletteNode({ kind: "digital_state", reqHold: 0 })}
                className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-success/45 bg-success/10 px-2.5 text-xs font-bold text-success transition-colors hover:bg-success hover:text-white @min-[680px]/canvas:h-7 @min-[680px]/canvas:px-2 @min-[680px]/canvas:text-[11px]"
              >
                <Plus className="size-3.5 shrink-0 @min-[680px]/canvas:size-3" aria-hidden="true" />
                <span>حالت محرک</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onDropPaletteNode({ kind: "timer", actionType: 1, delay: 3 })}
              className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-warning/45 bg-warning/10 px-2.5 text-xs font-bold text-warning transition-colors hover:bg-warning hover:text-black @min-[680px]/canvas:h-7 @min-[680px]/canvas:px-2 @min-[680px]/canvas:text-[11px]"
            >
              <Plus className="size-3.5 shrink-0 @min-[680px]/canvas:size-3" aria-hidden="true" />
              <span>تایمر</span>
            </button>

            <button
              type="button"
              onClick={() => onDropPaletteNode({ kind: "guard", conditionLogic: "and" })}
              className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-border-color bg-bg-main px-2.5 text-xs font-semibold text-text-primary transition-colors hover:border-accent3 hover:text-accent3 @min-[680px]/canvas:h-7 @min-[680px]/canvas:px-2 @min-[680px]/canvas:text-[11px]"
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
              className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-accent3/50 bg-accent3/10 px-2.5 text-xs font-bold text-accent3 transition-colors hover:bg-accent3 hover:text-accent3-foreground @min-[680px]/canvas:h-7 @min-[680px]/canvas:px-2 @min-[680px]/canvas:text-[11px]"
            >
              <Plus className="size-3.5 shrink-0 @min-[680px]/canvas:size-3" aria-hidden="true" />
              <span>سگمنت خروجی</span>
            </button>
          </div>
        </div>
      </div>

      {/* Analog Spectrum Bar */}
      {isAnalog && analogMeta && (
        <div className="shrink-0 border-b border-border-color/70 bg-card-bg/60 px-2 py-1.5 @min-[460px]/canvas:px-3">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] leading-5">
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
              const d1 = analogInputRawToDisplayValue(
                ar.minValue,
                normalizeAnalogInputInterpretation(
                  segment.analogInterpretation,
                  segment.analogInputSource ?? "sensor",
                  analogMeta.resolution,
                ),
                analogMeta.resolution,
              );
              const d2 = analogInputRawToDisplayValue(
                ar.maxValue,
                normalizeAnalogInputInterpretation(
                  segment.analogInterpretation,
                  segment.analogInputSource ?? "sensor",
                  analogMeta.resolution,
                ),
                analogMeta.resolution,
              );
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

              return (
                <button
                  key={rangeNode.id}
                  type="button"
                  onClick={() => onSelect({ kind: "node", nodeId: rangeNode.id }, true)}
                  style={{ left: `${minPct}%`, width: `${widthPct}%` }}
                  className={`absolute inset-y-0.5 flex cursor-pointer items-center justify-center overflow-hidden rounded text-[10px] font-bold transition-[background-color,color,opacity,box-shadow] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${
                    isSimHit
                      ? "bg-success/85 text-white ring-1 ring-success"
                      : isSelected
                        ? "bg-accent3/35 text-accent3 ring-1 ring-accent3"
                        : "bg-accent3/15 text-text-primary hover:bg-accent3/25"
                  } ${!ar.enabled ? "opacity-40" : ""}`}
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
        <section
          aria-label="کنترل شبیه‌ساز آفلاین مدار"
          className="shrink-0 space-y-1.5 border-b border-success/35 bg-success/5 px-2 py-2 @min-[460px]/canvas:px-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-success">
              <Activity className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="text-pretty">شبیه‌ساز آفلاین · بدون فرمان به سخت‌افزار</span>
            </div>

            <button
              type="button"
              onClick={() => onSimulationChange({ guardsPass: !simulation.guardsPass })}
              className={`min-h-9 shrink-0 cursor-pointer rounded-md border px-2 text-[11px] font-semibold @min-[680px]/canvas:min-h-0 @min-[680px]/canvas:py-0.5 ${
                simulation.guardsPass
                  ? "border-success/50 bg-success/15 text-success"
                  : "border-destructive/50 bg-destructive/10 text-destructive"
              }`}
            >
              پیش‌شرط‌ها: {simulation.guardsPass ? "برقرار" : "مسدود"}
            </button>
          </div>

          {isAnalog && analogMeta ? (
            <div className="flex items-center gap-3">
              <span className="shrink-0 text-[11px] font-semibold text-text-secondary">
                مقدار فرضی:
              </span>
              <input
                type="range"
                aria-label="مقدار فرضی سنسور آنالوگ برای شبیه‌سازی"
                dir="ltr"
                min={analogMeta.displayRange.min}
                max={analogMeta.displayRange.max}
                step={analogMeta.displayRange.precision > 0 ? 0.1 : 1}
                value={simulation.analogDisplayValue}
                onChange={(e) =>
                  onSimulationChange({ analogDisplayValue: Number.parseFloat(e.target.value) })
                }
                className="h-11 min-w-0 flex-1 cursor-pointer accent-success @min-[680px]/canvas:h-6"
              />
              <span dir="ltr" className="min-w-16 font-mono text-xs font-bold tabular-nums">
                {analogMeta.displayRange.precision > 0
                  ? simulation.analogDisplayValue.toFixed(analogMeta.displayRange.precision)
                  : Math.round(simulation.analogDisplayValue)}{" "}
                {analogMeta.displayRange.unit}
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-border-color bg-card-bg-solid p-0.5">
                <button
                  type="button"
                  onClick={() => onSimulationChange({ digitalEdge: "high" })}
                  className={`min-h-9 cursor-pointer rounded-md px-2.5 text-[11px] font-bold @min-[680px]/canvas:min-h-0 @min-[680px]/canvas:py-0.5 ${
                    simulation.digitalEdge === "high"
                      ? "bg-success text-white"
                      : "text-text-secondary"
                  }`}
                >
                  فعال شدن (HIGH)
                </button>
                <button
                  type="button"
                  onClick={() => onSimulationChange({ digitalEdge: "low" })}
                  className={`min-h-9 cursor-pointer rounded-md px-2.5 text-[11px] font-bold @min-[680px]/canvas:min-h-0 @min-[680px]/canvas:py-0.5 ${
                    simulation.digitalEdge === "low"
                      ? "bg-warning text-black"
                      : "text-text-secondary"
                  }`}
                >
                  غیرفعال شدن (LOW)
                </button>
              </div>

              {!isSensor && (
                <div className="flex flex-wrap items-center gap-1">
                  {DIGITAL_SIM_PATTERNS.map((pat) => (
                    <button
                      key={pat.hold}
                      type="button"
                      onClick={() => onSimulationChange({ holdPattern: pat.hold })}
                      className={`min-h-9 cursor-pointer rounded-md border px-2 text-[11px] font-semibold @min-[680px]/canvas:min-h-0 @min-[680px]/canvas:py-0.5 ${
                        simulation.holdPattern === pat.hold
                          ? "border-accent3 bg-accent3 text-accent3-foreground"
                          : "border-border-color bg-card-bg-solid text-text-secondary"
                      }`}
                    >
                      {pat.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {simResult.outputs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-semibold text-text-secondary">خروجی‌های فعال‌شده:</span>
              {simResult.outputs.map((out) => (
                <span
                  key={out.key}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${
                    out.active
                      ? "border-success/50 bg-success/15 text-success"
                      : "border-border-color bg-card-bg-solid text-text-muted"
                  }`}
                >
                  <span>{out.title}:</span>
                  <strong>{out.active ? out.proportionalText || out.summary : "غیرفعال"}</strong>
                </span>
              ))}
            </div>
          )}
        </section>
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
              className="absolute top-3 left-1/2 z-30 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-2 rounded-xl border border-accent3/45 bg-card-bg-solid px-3 py-1.5 text-[11px] font-bold text-accent3 shadow-lg"
            >
              <span className="min-w-0 break-words">
                پورت ورودی گره مقصد را انتخاب کن (یا Esc برای لغو)
              </span>
              <button
                type="button"
                onClick={() => setConnectingSource(null)}
                className="cursor-pointer rounded-md bg-accent3 px-2 py-0.5 text-[10px] text-accent3-foreground"
              >
                لغو
              </button>
            </m.div>
          )}
        </AnimatePresence>

        {/* Transformed Infinite Plane */}
        <GraphCanvasPlane ref={worldPlaneRef} viewport={viewport}>
          {/* Workflows-Style Cubic Bezier Wires + Live Draft Wire */}
          <svg
            aria-label="سیم‌کشی بین گره‌های مدار شرط"
            className="pointer-events-none absolute top-0 left-0 overflow-visible"
            style={{ width: 1, height: 1 }}
          >
            <title>سیم‌کشی بین گره‌های مدار شرط</title>

            {edgeCurves.map(({ edge, branchLabel, isWarningTone, isAccentTone, geometry }) => {
              const { path, midX, midY, startX, startY, endX, endY } = geometry;
              const isSelected = selection.kind === "edge" && selection.edgeId === edge.id;
              const isSimActive = simulation.enabled && simResult.activeEdgeIds.has(edge.id);
              const strokeColor = isSelected
                ? "var(--accent3)"
                : isSimActive
                  ? "var(--success)"
                  : isWarningTone
                    ? "var(--warning)"
                    : isAccentTone
                      ? "var(--accent3)"
                      : "var(--border-color)";
              const highlighted = isSimActive || isSelected;
              const endpointFill = isSimActive ? "var(--success)" : "var(--card-bg-solid)";

              return (
                <g
                  key={edge.id}
                  className="group/edge pointer-events-auto"
                  onPointerEnter={() => setHoveredEdgeId(edge.id)}
                  onPointerLeave={() => setHoveredEdgeId(null)}
                >
                  <path
                    d={path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={22}
                    className="cursor-pointer"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelect({ kind: "edge", edgeId: edge.id }, true);
                    }}
                  />

                  <path
                    d={path}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={6}
                    strokeLinecap="round"
                    className={`pointer-events-none transition-opacity duration-150 ${
                      highlighted
                        ? "opacity-20 group-hover/edge:stroke-destructive group-hover/edge:opacity-25"
                        : "opacity-0 group-hover/edge:stroke-destructive group-hover/edge:opacity-25"
                    }`}
                  />

                  <path
                    d={path}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={highlighted ? 2.75 : 2.1}
                    strokeOpacity={highlighted ? 0.96 : 0.8}
                    strokeDasharray={isAccentTone ? "5 4" : undefined}
                    strokeLinecap="round"
                    className={`pointer-events-none transition-opacity duration-150 ${
                      !isSelected ? "group-hover/edge:opacity-0" : ""
                    }`}
                  />

                  {!isSelected && (
                    <path
                      d={path}
                      fill="none"
                      stroke="var(--destructive)"
                      strokeWidth={2.5}
                      strokeOpacity={0.95}
                      strokeDasharray="6 4"
                      strokeLinecap="round"
                      className="pointer-events-none opacity-0 transition-opacity duration-150 group-hover/edge:opacity-100"
                    />
                  )}

                  {isSimActive && (
                    <path
                      d={path}
                      fill="none"
                      stroke="color-mix(in oklab, var(--success) 82%, white)"
                      strokeWidth={2.25}
                      strokeOpacity={0.55}
                      strokeDasharray="6 10"
                      strokeLinecap="round"
                      className="pointer-events-none group-hover/edge:opacity-0"
                    />
                  )}

                  <circle
                    cx={startX}
                    cy={startY}
                    r={3.8}
                    fill={endpointFill}
                    stroke={strokeColor}
                    strokeWidth={2}
                    className="pointer-events-none"
                  />
                  <circle
                    cx={endX}
                    cy={endY}
                    r={3.8}
                    fill={endpointFill}
                    stroke={strokeColor}
                    strokeWidth={2}
                    className="pointer-events-none"
                  />

                  <foreignObject
                    x={midX - 52}
                    y={midY - 16}
                    width={104}
                    height={32}
                    className="overflow-visible"
                  >
                    <div
                      dir="rtl"
                      data-block-interactive="true"
                      className="flex size-full items-center justify-center gap-1"
                    >
                      {branchLabel && (
                        <button
                          type="button"
                          onPointerDown={STOP_POINTER_DOWN}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelect({ kind: "edge", edgeId: edge.id }, true);
                          }}
                          className={`cursor-pointer rounded-md border px-1.5 py-0.5 text-[10px] font-bold shadow-xs transition-colors ${
                            isSelected
                              ? "border-accent3 bg-accent3 text-accent3-foreground"
                              : "border-border-color bg-card-bg-solid text-text-secondary hover:border-accent3 hover:text-text-primary"
                          }`}
                        >
                          {branchLabel}
                        </button>
                      )}

                      <m.div
                        initial={false}
                        animate={shouldAnimateMotion && isSelected ? { scale: 1.06 } : { scale: 1 }}
                        transition={SPRING_BOUNCE}
                        className={
                          isSelected
                            ? "pointer-events-auto scale-100 opacity-100"
                            : "pointer-events-none scale-90 opacity-0 transition-[transform,opacity] duration-150 can-hover:group-hover/edge:pointer-events-auto can-hover:group-hover/edge:scale-100 can-hover:group-hover/edge:opacity-100"
                        }
                      >
                        <button
                          type="button"
                          aria-label="قطع سیم"
                          onPointerDown={STOP_POINTER_DOWN}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteEdge(edge.id);
                          }}
                          className="flex size-6 cursor-pointer items-center justify-center rounded-md border border-destructive/60 bg-card-bg-solid text-destructive shadow-lg transition-colors hover:bg-destructive hover:text-destructive-foreground"
                        >
                          {isSelected ? (
                            <X className="size-3.5" aria-hidden="true" />
                          ) : (
                            <Scissors className="size-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </m.div>
                    </div>
                  </foreignObject>
                </g>
              );
            })}

            {/* Live Dashed Wire Preview While Dragging Output Port */}
            {draftWireCurve && (
              <g className="pointer-events-none">
                <path
                  d={draftWireCurve.path}
                  fill="none"
                  stroke={draftWireCurve.snapped ? "var(--success)" : "var(--accent3)"}
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  strokeLinecap="round"
                />
                <circle
                  cx={draftWireCurve.endX}
                  cy={draftWireCurve.endY}
                  r={draftWireCurve.snapped ? 6 : 4}
                  fill={draftWireCurve.snapped ? "var(--success)" : "var(--accent3)"}
                />
              </g>
            )}
          </svg>

          {/* Signal Flow Particles During Offline Test */}
          {shouldAnimateMotion && !isLiteTier && simulation.enabled && (
            <div
              aria-hidden="true"
              style={{ contain: "layout style" }}
              className="pointer-events-none absolute top-0 left-0 size-0 overflow-visible"
            >
              {edgeCurves.map(({ edge, geometry }) => {
                if (!simResult.activeEdgeIds.has(edge.id) || hoveredEdgeId === edge.id) {
                  return null;
                }
                return (
                  <div key={`${edge.id}-particles`}>
                    <CompositedBezierParticle
                      curve={geometry}
                      durationMs={1250}
                      className="flex size-3.5 items-center justify-center rounded-full bg-success/30"
                    >
                      <span className="size-1.5 rounded-full bg-success" />
                    </CompositedBezierParticle>
                    <CompositedBezierParticle
                      curve={geometry}
                      durationMs={1250}
                      delayMs={-625}
                      className="flex size-3.5 items-center justify-center rounded-full bg-success/30"
                    >
                      <span className="size-1.5 rounded-full bg-success" />
                    </CompositedBezierParticle>
                  </div>
                );
              })}
            </div>
          )}

          {/* Interactive Flow Node Cards */}
          {renderedNodes.map((node) => {
            const isSelected = selection.kind === "node" && selection.nodeId === node.id;
            const isSimActive = simulation.enabled && simResult.activeNodeIds.has(node.id);
            const isUnwired = diagnostics.unwiredNodeIds.has(node.id);
            const isDangling = diagnostics.danglingNodeIds.has(node.id);
            const nodeSegment = getNodeSegment(node);
            const nodeIsAnalog = isAnalogInputSegment(nodeSegment);
            const nodeIsSensor =
              !nodeIsAnalog &&
              isDigitalSensorInput(nodeSegment.type, nodeSegment.digitalInputSource);
            const nodeAnalogMeta = nodeIsAnalog ? getAnalogMetaForSegment(nodeSegment) : null;
            const ports = getFlowNodePorts(node, nodeIsAnalog);
            const cardMeta = describeFlowNodeCard(
              node,
              nodeSegment,
              allSegments,
              pinsPwmResolution,
            );
            const isDisabledAnalogRange =
              node.kind === "analog_range" && !(node.data as FlowAnalogRangeData).enabled;
            const isMagneticTarget = wireDraft?.magneticTarget?.nodeId === node.id;

            const IconComp =
              node.kind === "input"
                ? getSegmentIcon(nodeSegment.icon)
                : node.kind === "digital_state"
                  ? MousePointerClick
                  : node.kind === "analog_range"
                    ? SlidersHorizontal
                    : node.kind === "timer"
                      ? ClockIcon
                      : node.kind === "guard"
                        ? ShieldCheck
                        : (node.data as FlowOutputData).actionKind === "notify"
                          ? BellDot
                          : (node.data as FlowOutputData).actionKind === "http"
                            ? Globe
                            : Power;

            const borderClass = isMagneticTarget
              ? "border-success ring-2 ring-success/50 shadow-xl"
              : isSimActive
                ? "border-success ring-2 ring-success/40 shadow-lg"
                : isSelected
                  ? "border-accent3 ring-2 ring-accent3/35 shadow-lg"
                  : isUnwired
                    ? "border-dashed border-border-color shadow-xs hover:border-accent3"
                    : "border-border-color shadow-xs hover:border-accent3/60";

            const activeWireSource = wireDraft
              ? { nodeId: wireDraft.sourceNodeId, portId: wireDraft.sourcePortId }
              : connectingSource;

            return (
              <div
                key={node.id}
                dir="rtl"
                data-canvas-drag-handle="true"
                data-flow-node-id={node.id}
                data-flow-node-kind={node.kind}
                data-block-interactive="true"
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  minHeight: node.height,
                }}
                className={`pointer-events-auto absolute flex flex-col justify-between rounded-2xl border bg-card-bg-solid text-start transition-colors select-none ${borderClass} ${
                  isDisabledAnalogRange ? "opacity-60" : ""
                }`}
              >
                <NodePerimeterSpark
                  active={isSimActive}
                  animationsEnabled={shouldAnimateMotion}
                  radius={16}
                  color="var(--success)"
                  speed="flow"
                />

                {/* Input Ports (Left edge) */}
                {ports.inPorts.map((inPort) => {
                  const isCompatibleTarget =
                    Boolean(activeWireSource) &&
                    activeWireSource?.nodeId !== node.id &&
                    canConnectFlowPorts(
                      flowGraph,
                      getNodeSegment(nodeMap.get(activeWireSource!.nodeId) ?? node),
                      activeWireSource!.nodeId,
                      activeWireSource!.portId,
                      node.id,
                      inPort.id,
                      allSegments,
                    ).ok;

                  const isMagneticPort =
                    wireDraft?.magneticTarget?.nodeId === node.id &&
                    wireDraft.magneticTarget.portId === inPort.id;

                  return (
                    <GraphNodePort
                      key={inPort.id}
                      side="in"
                      data-cond-port="in"
                      data-node-id={node.id}
                      data-port-id={inPort.id}
                      aria-label={`پورت ورودی ${cardMeta.title}`}
                      onPointerDown={(e) => {
                        if (connectingSource) e.stopPropagation();
                      }}
                      onClick={(e) => handleCompleteInputPort(node, inPort.id, e)}
                      style={{ top: inPort.offsetY }}
                      className={`size-5 bg-card-bg-solid ${
                        isMagneticPort
                          ? "scale-125 border-success bg-success text-white ring-2 ring-success/40"
                          : isCompatibleTarget
                            ? "scale-110 border-accent3 text-accent3 ring-2 ring-accent3/35"
                            : isSimActive
                              ? "border-success text-success"
                              : isSelected
                                ? "border-accent3 text-accent3"
                                : "border-border-color text-text-muted hover:border-accent3"
                      }`}
                    />
                  );
                })}

                {/* Output Ports (Right edge) */}
                {ports.outPorts.map((outPort) => {
                  const isSourceActive =
                    (connectingSource?.nodeId === node.id &&
                      connectingSource.portId === outPort.id) ||
                    (wireDraft?.sourceNodeId === node.id && wireDraft.sourcePortId === outPort.id);

                  const portToneClass = isSourceActive
                    ? "scale-125 border-accent3 bg-accent3 text-accent3-foreground ring-2 ring-accent3/40"
                    : isSimActive
                      ? "border-success bg-success text-success-foreground shadow-[0_0_8px_var(--success)]"
                      : outPort.tone === "success"
                        ? "border-success/75 bg-card-bg-solid text-success hover:border-success"
                        : outPort.tone === "warning"
                          ? "border-warning/80 bg-card-bg-solid text-warning hover:border-warning"
                          : "border-border-color bg-card-bg-solid text-accent3 hover:border-accent3";

                  return (
                    <Tooltip key={outPort.id}>
                      <TooltipTrigger
                        render={
                          <GraphNodePort
                            side="out"
                            data-cond-port="out"
                            data-node-id={node.id}
                            data-port-id={outPort.id}
                            aria-label={`خروجی ${outPort.label} ${cardMeta.title}`}
                            onPointerDown={(e) => handleStartOutputPort(node, outPort.id, e)}
                            onClick={(event) => {
                              if (event.detail !== 0 || isLocked) return;
                              setConnectingSource((current) =>
                                current?.nodeId === node.id && current.portId === outPort.id
                                  ? null
                                  : { nodeId: node.id, portId: outPort.id },
                              );
                            }}
                            style={{ top: outPort.offsetY }}
                            className={`size-5 ${portToneClass}`}
                          />
                        }
                      />
                      <TooltipContent>بکشید یا کلیک کنید: {outPort.label}</TooltipContent>
                    </Tooltip>
                  );
                })}

                {/* Background Click Target */}
                <button
                  type="button"
                  aria-label={`انتخاب گره ${cardMeta.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect({ kind: "node", nodeId: node.id }, true);
                  }}
                  className="absolute inset-0 z-0 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
                />

                {/* Workflows-Style Draggable Node Header */}
                <GraphNodeHeader
                  locked={isLocked}
                  active={isSimActive}
                  className="pointer-events-none relative z-10"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <GraphNodeDragHandle
                      locked={isLocked}
                      className={isLocked ? undefined : "pointer-events-auto"}
                      onPointerDown={(e) => handleNodePointerDown(node, e)}
                    />
                    <IconComp
                      className={`size-3.5 shrink-0 ${
                        isSimActive ? "text-success" : "text-accent3"
                      }`}
                      aria-hidden="true"
                    />
                    <span
                      dir="ltr"
                      className="truncate font-mono text-[10px] font-bold text-text-secondary"
                    >
                      {cardMeta.code}
                    </span>
                  </span>

                  <span className="flex shrink-0 items-center gap-1">
                    {node.kind !== "input" && isUnwired && (
                      <span className="rounded bg-bg-main px-1 py-0.5 text-[9px] font-bold text-text-muted">
                        بی‌اتصال
                      </span>
                    )}
                    {node.kind !== "input" && !isUnwired && isDangling && (
                      <span className="rounded bg-warning/15 px-1 py-0.5 text-[9px] font-bold text-warning">
                        بی‌خروجی
                      </span>
                    )}
                    {node.kind !== "input" && (
                      <button
                        type="button"
                        aria-label={`حذف ${cardMeta.title}`}
                        onPointerDown={STOP_POINTER_DOWN}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteNode(node.id);
                        }}
                        className="pointer-events-auto inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-destructive-soft hover:text-destructive"
                      >
                        <Trash2 className="size-3" aria-hidden="true" />
                      </button>
                    )}
                  </span>
                </GraphNodeHeader>

                {/* Node Body & Interactive Terminal Labels / Inline Quick Controls */}
                <div className="pointer-events-none relative z-10 flex flex-1 flex-col justify-between gap-1.5 p-2.5 text-start">
                  <div>
                    <div className="truncate text-xs font-bold text-text-primary">
                      {cardMeta.title}
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-text-secondary">
                      {cardMeta.subtitle}
                    </div>
                  </div>

                  {/* Multi-output Port Terminal Labels directly aligned inside card */}
                  {node.kind === "input" && !nodeIsAnalog && (
                    <div className="space-y-1.5 pt-1 text-[10px] font-bold">
                      <div className="flex items-center justify-end gap-1.5 text-success">
                        <span>فعال (HIGH)</span>
                        <span className="size-1.5 rounded-full bg-success" />
                      </div>
                      <div className="flex items-center justify-end gap-1.5 text-warning">
                        <span>غیرفعال (LOW)</span>
                        <span className="size-1.5 rounded-full bg-warning" />
                      </div>
                    </div>
                  )}

                  {node.kind === "input" && nodeIsAnalog && (
                    <div className="flex items-center justify-end gap-1.5 pt-1 text-[10px] font-bold text-accent3">
                      <span>سیگنال آنالوگ (AI)</span>
                      <span className="size-1.5 rounded-full bg-accent3" />
                    </div>
                  )}

                  {node.kind === "analog_range" &&
                    (() => {
                      const ar = node.data as FlowAnalogRangeData;
                      const maxAdc = getAdcMaxValue(nodeAnalogMeta?.resolution ?? 12);
                      const dispD1 = nodeAnalogMeta
                        ? nodeAnalogMeta.toDisp(ar.minValue)
                        : ar.minValue;
                      const dispD2 = nodeAnalogMeta
                        ? nodeAnalogMeta.toDisp(ar.maxValue)
                        : ar.maxValue;
                      const miniGeom = computeRangeTrackGeometry({
                        domainMin: nodeAnalogMeta?.displayRange.min ?? 0,
                        domainMax: nodeAnalogMeta?.displayRange.max ?? maxAdc,
                        minValue: Math.min(dispD1, dispD2),
                        maxValue: Math.max(dispD1, dispD2),
                        hysteresis: ar.hysteresis,
                      });

                      return (
                        <div className="space-y-1.5 pt-0.5">
                          <div className="space-y-1 text-[10px] font-bold">
                            <div className="flex items-center justify-end gap-1 text-success">
                              <span>{ar.triggerOnBoot ? "ورود / درون بازه" : "ورود"}</span>
                              <span className="size-1.5 rounded-full bg-success" />
                            </div>
                            <div className="flex items-center justify-end gap-1 text-warning">
                              <span>خروج</span>
                              <span className="size-1.5 rounded-full bg-warning" />
                            </div>
                            <div className="flex items-center justify-end gap-1 text-accent3">
                              <span>تناسب</span>
                              <span className="size-1.5 rounded-full bg-accent3" />
                            </div>
                          </div>

                          <div
                            dir="ltr"
                            aria-hidden="true"
                            className="relative h-2 w-full overflow-hidden rounded-full border border-border-color bg-bg-main"
                          >
                            <div
                              className={`absolute inset-y-0 rounded-full ${
                                isSimActive ? "bg-success/85" : "bg-accent3/65"
                              }`}
                              style={{
                                left: `${miniGeom.minPct}%`,
                                width: `${Math.max(3, miniGeom.bandWidthPct)}%`,
                              }}
                            />
                            {nodeAnalogMeta && (
                              <span
                                className="absolute inset-y-[-1px] w-0.5 bg-text-primary"
                                style={{ left: `${nodeAnalogMeta.markerPct}%` }}
                              />
                            )}
                          </div>

                          <button
                            type="button"
                            onPointerDown={STOP_POINTER_DOWN}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateNodeData(node.id, () => ({
                                ...ar,
                                triggerOnBoot: !ar.triggerOnBoot,
                              }));
                            }}
                            className={`pointer-events-auto flex h-5 w-full cursor-pointer items-center justify-center rounded-md border text-[9px] font-bold transition-colors ${
                              ar.triggerOnBoot
                                ? "border-success/55 bg-success/15 text-success"
                                : "border-border-color bg-bg-main text-text-muted hover:border-accent3 hover:text-text-primary"
                            }`}
                          >
                            {ar.triggerOnBoot ? "شروع درون بازه: فعال" : "شروع درون بازه: خاموش"}
                          </button>
                        </div>
                      );
                    })()}

                  {/* Inline Quick Controls for Digital State */}
                  {node.kind === "digital_state" && !nodeIsSensor && (
                    <div className="pointer-events-auto" onPointerDown={STOP_POINTER_DOWN}>
                      <select
                        aria-label="الگوی محرک دیجیتال"
                        value={(node.data as FlowDigitalStateData).reqHold}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const reqHold = Number.parseInt(e.target.value, 10);
                          onUpdateNodeData(node.id, () => ({
                            reqHold: Number.isFinite(reqHold) ? reqHold : 0,
                          }));
                        }}
                        className="h-7 w-full cursor-pointer rounded-lg border border-border-color bg-bg-main px-2 text-[11px] font-semibold text-text-primary outline-none focus:border-accent3"
                      >
                        <option value={0}>تک‌کلیک لحظه‌ای</option>
                        <option value={RULE_TRIGGER_DOUBLE_CLICK}>دابل‌کلیک سریع</option>
                        <option value={3}>نگه‌داشتن ۳ ثانیه</option>
                        <option value={5}>نگه‌داشتن ۵ ثانیه</option>
                        <option value={10}>نگه‌داشتن ۱۰ ثانیه</option>
                        <option value={-DEFAULT_HOLD_REPEAT_INTERVAL_MS}>تکرار دوره‌ای</option>
                      </select>
                    </div>
                  )}

                  {/* Inline Quick Controls for Timer */}
                  {node.kind === "timer" && (
                    <div
                      className="pointer-events-auto flex items-center justify-between gap-1.5"
                      onPointerDown={STOP_POINTER_DOWN}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const prev = node.data as FlowTimerData;
                          onUpdateNodeData(node.id, () => ({
                            actionType: prev.actionType === 1 ? 2 : 1,
                            delay: prev.delay,
                          }));
                        }}
                        className="h-6 cursor-pointer rounded-md border border-warning/45 bg-warning/10 px-2 text-[10px] font-bold text-warning hover:bg-warning hover:text-black"
                      >
                        {(node.data as FlowTimerData).actionType === 1 ? "تأخیر" : "مدت‌دار"}
                      </button>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          aria-label="کاهش ثانیه"
                          onClick={(e) => {
                            e.stopPropagation();
                            const prev = node.data as FlowTimerData;
                            onUpdateNodeData(node.id, () => ({
                              ...prev,
                              delay: Math.max(1, prev.delay - 1),
                            }));
                          }}
                          className="grid size-6 cursor-pointer place-items-center rounded border border-border-color bg-bg-main text-text-secondary hover:border-accent3"
                        >
                          <Minus className="size-3" aria-hidden="true" />
                        </button>
                        <span
                          dir="ltr"
                          className="min-w-8 text-center font-mono text-[11px] font-bold tabular-nums text-text-primary"
                        >
                          {(node.data as FlowTimerData).delay}s
                        </span>
                        <button
                          type="button"
                          aria-label="افزایش ثانیه"
                          onClick={(e) => {
                            e.stopPropagation();
                            const prev = node.data as FlowTimerData;
                            onUpdateNodeData(node.id, () => ({
                              ...prev,
                              delay: Math.min(60, prev.delay + 1),
                            }));
                          }}
                          className="grid size-6 cursor-pointer place-items-center rounded border border-border-color bg-bg-main text-text-secondary hover:border-accent3"
                        >
                          <Plus className="size-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Quick Controls for Guard */}
                  {node.kind === "guard" && (
                    <div
                      className="pointer-events-auto flex items-center justify-between gap-1.5"
                      onPointerDown={STOP_POINTER_DOWN}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const prev = node.data as FlowGuardData;
                          onUpdateNodeData(node.id, () => ({
                            ...prev,
                            conditionLogic: prev.conditionLogic === "and" ? "or" : "and",
                          }));
                        }}
                        className="h-6 cursor-pointer rounded-md border border-accent3/45 bg-accent3/10 px-2 font-mono text-[10px] font-bold text-accent3 hover:bg-accent3 hover:text-accent3-foreground"
                      >
                        {(node.data as FlowGuardData).conditionLogic.toUpperCase()}
                      </button>
                      <span className="text-[10px] text-text-muted">
                        {(node.data as FlowGuardData).conditions.length === 0
                          ? "تنظیم در بازرس"
                          : `${(node.data as FlowGuardData).conditions.filter((c) => c.enabled !== false).length} پیش‌شرط`}
                      </span>
                    </div>
                  )}

                  {/* Inline Quick Controls for Digital Output Toggle */}
                  {node.kind === "output" && (
                    <div
                      className="pointer-events-auto flex items-center justify-between gap-1.5"
                      onPointerDown={STOP_POINTER_DOWN}
                    >
                      {(node.data as FlowOutputData).actionKind === "segment" &&
                      !(node.data as FlowOutputData).isProportional &&
                      !isAnalogOutputSegment(
                        allSegments.find(
                          (s) => s.pin.trim() === (node.data as FlowOutputData).targetPin.trim(),
                        ),
                      ) ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const prev = node.data as FlowOutputData;
                            onUpdateNodeData(node.id, () => ({
                              ...prev,
                              actionOn: !prev.actionOn,
                            }));
                          }}
                          className={`h-6 cursor-pointer rounded-md border px-2 text-[10px] font-bold ${
                            (node.data as FlowOutputData).actionOn
                              ? "border-success/50 bg-success/15 text-success"
                              : "border-warning/50 bg-warning/15 text-warning"
                          }`}
                        >
                          {(node.data as FlowOutputData).actionOn ? "روشن (ON)" : "خاموش (OFF)"}
                        </button>
                      ) : (
                        <span className="text-[10px] text-text-muted">تنظیم در بازرس</span>
                      )}
                      <span className="text-[10px] font-semibold text-accent3">ویرایش ◂</span>
                    </div>
                  )}
                </div>
              </div>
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
              <p className="mt-1 text-[11px] leading-5 text-text-muted">
                {isAnalog
                  ? "از نوار بالا گره «بازه آستانه» را اضافه کنید، بعد تایمر و سگمنت خروجی را به آن وصل کنید."
                  : "از نوار بالا «حالت محرک» یا «تایمر» را اضافه کنید و خروجی گره ورودی را به آن وصل کنید."}
              </p>
            </div>
          </div>
        )}

        {footerSlot ? createPortal(footerControls, footerSlot) : footerControls}
      </GraphCanvas>
    </div>
  );
}
