"use client";

import { m } from "motion/react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CompositedBezierParticle } from "@/components/motion/composited-bezier-particle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { CanvasViewportControls } from "@/components/ui/canvas-viewport-controls";
import {
  Activity,
  Boxes,
  ClockIcon,
  Copy,
  Cpu,
  Frame,
  Globe,
  Hand,
  Lightbulb,
  Lock,
  MousePointerClick,
  Play,
  Power,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Unlock,
  X,
} from "@/components/ui/dashboard-direct-icons";
import { GraphCanvas, GraphCanvasGrid, GraphCanvasPlane } from "@/components/ui/graph-canvas";
import { GraphNodeDragHandle, GraphNodeHeader, GraphNodePort } from "@/components/ui/graph-node";
import { Settings2 } from "@/components/ui/hugeicons-groups/navigation";
import { Mic, Zap } from "@/components/ui/hugeicons-groups/shell";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MacroGlyph } from "@/features/dashboard";
import { NodePerimeterSpark, useIoTStore, useSheetViewportGestures } from "@/features/iot";
import { SPRING_BOUNCE } from "@/lib/ease";
import { buildCanvasBezierPath } from "@/lib/graph-canvas-geometry";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import type {
  EasySetupEdge,
  EasySetupFrame,
  EasySetupGraph,
  EasySetupNode,
  EasySetupNodePosition,
  EasySetupRect,
} from "../model/easySetupTypes";
import {
  getFrameColorMeta,
  getFrameLineStyleClass,
  getNodeIdsInsideFrame,
  getNodesInMarqueeRect,
  MIN_FRAME_HEIGHT,
  MIN_FRAME_WIDTH,
  normalizeRect,
} from "../model/easySetupWorkspaceMeta";
import { canConnectEasySetupPorts } from "../model/systemGraphBuilder";

export interface SystemGraphCanvasEmptyState {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface SystemGraphCanvasProps {
  graph: EasySetupGraph;
  frames: readonly EasySetupFrame[];
  selectedNodeIds: readonly string[];
  selectedFrameId: string | null;
  selectedEdgeId: string | null;
  onSelectNodes: (nodeIds: string[]) => void;
  onSelectFrame: (frameId: string | null) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onMoveNodesBatch: (updates: ReadonlyArray<{ id: string; x: number; y: number }>) => void;
  onMoveFrame: (
    frameId: string,
    x: number,
    y: number,
    nodeUpdates: ReadonlyArray<{ id: string; x: number; y: number }>,
  ) => void;
  onResizeFrame: (frameId: string, width: number, height: number) => void;
  onConnect: (source: EasySetupNode, target: EasySetupNode) => boolean;
  onDisconnectEdge: (edge: EasySetupEdge) => void;
  onTogglePin: (pin: string) => void;
  onSetCustomGroupAllState: (groupId: string, state: boolean) => void;
  onExecuteMacro: (macroId: string) => void;
  onToggleFlasher: () => void;
  onToggleAutomation: (automationId: string) => void;
  onOpenBoardRules: (segmentId: string) => void;
  onCreateFrameFromSelection: () => void;
  onCreateCustomGroupFromSelection: () => void;
  onDuplicateSelectedBlock: () => void;
  onDeleteSelectedBlock: () => void;
  emptyState?: SystemGraphCanvasEmptyState;
}

interface WireDraftState {
  sourceNodeId: string;
  worldX: number;
  worldY: number;
  snappedTargetId: string | null;
}

type InteractionMode = "select" | "pan";

const STOP_POINTER_DOWN = (e: React.PointerEvent) => e.stopPropagation();

function buildEdgeCurve(startX: number, startY: number, endX: number, endY: number) {
  const dx = Math.abs(endX - startX);
  const dir = endX >= startX ? 1 : -1;
  const offset = dir * Math.max(48, Math.round(dx * 0.45));

  return buildCanvasBezierPath(startX, startY, endX, endY, offset);
}

function resolveNodeIcon(node: EasySetupNode) {
  switch (node.kind) {
    case "macro":
      return Zap;
    case "voice":
      return Mic;
    case "lighting":
      return Sparkles;
    case "automation":
      return ClockIcon;
    case "segment_input":
      return node.isAnalog ? Activity : SlidersHorizontal;
    case "segment_output":
      return node.isLighting ? Lightbulb : Power;
    case "custom_group":
      return Boxes;
    case "aux_node":
    case "hw_module":
      return Cpu;
    case "composite_device":
      return Globe;
    case "system_settings":
      return Settings2;
  }
}

export function SystemGraphCanvas({
  graph,
  frames,
  selectedNodeIds,
  selectedFrameId,
  selectedEdgeId,
  onSelectNodes,
  onSelectFrame,
  onSelectEdge,
  onMoveNodesBatch,
  onMoveFrame,
  onResizeFrame,
  onConnect,
  onDisconnectEdge,
  onTogglePin,
  onSetCustomGroupAllState,
  onExecuteMacro,
  onToggleFlasher,
  onToggleAutomation,
  onOpenBoardRules,
  onCreateFrameFromSelection,
  onCreateCustomGroupFromSelection,
  onDuplicateSelectedBlock,
  onDeleteSelectedBlock,
  emptyState,
}: SystemGraphCanvasProps) {
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const reduceMotion = useDashboardReducedMotion();
  const isLiteTier = useIsLitePerformanceTier();
  const shouldAnimateMotion = animationsEnabled && !reduceMotion && !isLiteTier;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ x: 24, y: 24, zoom: 0.88 });
  const viewportRefState = useRef(viewport);
  const [isLocked, setIsLocked] = useState(false);
  const [interactionMode, setInteractionMode] = useState<InteractionMode>("select");

  const [transientNodePos, setTransientNodePos] = useState<Map<string, EasySetupNodePosition>>(
    () => new Map(),
  );
  const [transientFrameRect, setTransientFrameRect] = useState<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<EasySetupRect | null>(null);

  const [connectingSourceId, setConnectingSourceId] = useState<string | null>(null);
  const [wireDraft, setWireDraft] = useState<WireDraftState | null>(null);
  const didInitialFitRef = useRef(false);

  const dragNodesRef = useRef<{
    startClientX: number;
    startClientY: number;
    items: Array<{ id: string; initX: number; initY: number }>;
  } | null>(null);

  const dragFrameRef = useRef<{
    frameId: string;
    startClientX: number;
    startClientY: number;
    initX: number;
    initY: number;
    width: number;
    height: number;
    enclosed: Array<{ id: string; initX: number; initY: number }>;
  } | null>(null);

  const resizeFrameRef = useRef<{
    frameId: string;
    startClientX: number;
    startClientY: number;
    initX: number;
    initY: number;
    initWidth: number;
    initHeight: number;
  } | null>(null);

  const marqueeDragRef = useRef<{
    startWorldX: number;
    startWorldY: number;
    additive: boolean;
    baseSelectedIds: string[];
  } | null>(null);

  const latestNodePosRef = useRef<Map<string, EasySetupNodePosition>>(new Map());
  const latestFrameRectRef = useRef<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const latestMarqueeRef = useRef<EasySetupRect | null>(null);

  const selectedSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);

  const {
    worldPlaneRef,
    gridLayerRef,
    initialGridStyle,
    isPanning,
    handleZoomBy,
    handleCanvasPointerDown,
    handleCanvasContextMenu,
    animateToViewport,
  } = useSheetViewportGestures({
    containerRef: viewportRef,
    viewportRef: viewportRefState,
    setViewport,
    setViewportTransient: setViewport,
    isLocked,
    onBackgroundClick: () => {
      onSelectNodes([]);
      onSelectFrame(null);
      onSelectEdge(null);
      setConnectingSourceId(null);
    },
  });

  const nodes = useMemo(() => {
    if (transientNodePos.size === 0) return graph.nodes;
    return graph.nodes.map((node) => {
      const override = transientNodePos.get(node.id);
      return override ? { ...node, x: override.x, y: override.y } : node;
    });
  }, [graph.nodes, transientNodePos]);

  const renderedFrames = useMemo(() => {
    if (!transientFrameRect) return frames;
    return frames.map((frame) =>
      frame.id === transientFrameRect.id
        ? {
            ...frame,
            x: transientFrameRect.x,
            y: transientFrameRect.y,
            width: transientFrameRect.width,
            height: transientFrameRect.height,
          }
        : frame,
    );
  }, [frames, transientFrameRect]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, EasySetupNode>();
    for (const node of nodes) {
      map.set(node.id, node);
    }
    return map;
  }, [nodes]);

  const selectedNodesList = useMemo(
    () => nodes.filter((n) => selectedSet.has(n.id)),
    [nodes, selectedSet],
  );

  const selectedOutputCount = useMemo(
    () => selectedNodesList.filter((n) => n.kind === "segment_output").length,
    [selectedNodesList],
  );

  const selectedDuplicableCount = useMemo(
    () =>
      selectedNodesList.filter(
        (n) =>
          n.kind === "macro" ||
          n.kind === "voice" ||
          n.kind === "automation" ||
          n.kind === "custom_group",
      ).length,
    [selectedNodesList],
  );

  const fitCanvasView = useCallback(() => {
    const el = viewportRef.current;
    if (!el || (nodes.length === 0 && frames.length === 0)) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 80 || rect.height <= 80) return;

    let maxRight = 320;
    let maxBottom = 260;

    for (const n of nodes) {
      if (n.x + n.width + 48 > maxRight) maxRight = n.x + n.width + 48;
      if (n.y + n.height + 48 > maxBottom) maxBottom = n.y + n.height + 48;
    }
    for (const f of frames) {
      if (f.x + f.width + 48 > maxRight) maxRight = f.x + f.width + 48;
      if (f.y + f.height + 48 > maxBottom) maxBottom = f.y + f.height + 48;
    }

    const isNarrowCanvas = rect.width < 480;
    const fittedZoom = Math.min((rect.width - 32) / maxRight, (rect.height - 32) / maxBottom);
    const zoom = Number(Math.max(isNarrowCanvas ? 0.55 : 0.35, Math.min(1, fittedZoom)).toFixed(2));
    const x = isNarrowCanvas ? 12 : Math.max(16, Math.round((rect.width - maxRight * zoom) / 2));
    animateToViewport({ x, y: 20, zoom });
  }, [animateToViewport, frames, nodes]);

  useEffect(() => {
    if (didInitialFitRef.current || nodes.length === 0) return;
    didInitialFitRef.current = true;
    const frame = window.requestAnimationFrame(() => fitCanvasView());
    return () => window.cancelAnimationFrame(frame);
  }, [fitCanvasView, nodes.length]);

  const toWorldPoint = useCallback(
    (clientX: number, clientY: number) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - viewport.x) / viewport.zoom,
        y: (clientY - rect.top - viewport.y) / viewport.zoom,
      };
    },
    [viewport.x, viewport.y, viewport.zoom],
  );

  const handleRootPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      const isInteractive = Boolean(target?.closest("[data-block-interactive='true']"));
      const wantsMarquee =
        e.button === 0 &&
        !isInteractive &&
        ((interactionMode === "select" && !e.altKey) || e.shiftKey);

      if (wantsMarquee && !isLocked) {
        e.preventDefault();
        viewportRef.current?.focus();
        const pt = toWorldPoint(e.clientX, e.clientY);
        const additive = e.shiftKey || e.ctrlKey || e.metaKey;
        marqueeDragRef.current = {
          startWorldX: pt.x,
          startWorldY: pt.y,
          additive,
          baseSelectedIds: additive ? [...selectedNodeIds] : [],
        };
        const initialRect = { x: pt.x, y: pt.y, width: 0, height: 0 };
        latestMarqueeRef.current = initialRect;
        setMarqueeRect(initialRect);
        onSelectFrame(null);
        onSelectEdge(null);
        setConnectingSourceId(null);
        return;
      }

      handleCanvasPointerDown(e);
    },
    [
      handleCanvasPointerDown,
      interactionMode,
      isLocked,
      onSelectEdge,
      onSelectFrame,
      selectedNodeIds,
      toWorldPoint,
    ],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "Escape") {
        onSelectNodes([]);
        onSelectFrame(null);
        onSelectEdge(null);
        setConnectingSourceId(null);
        setWireDraft(null);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selectedDuplicableCount > 0) {
        e.preventDefault();
        onDuplicateSelectedBlock();
        return;
      }

      if ((e.key === "Delete" || e.key === "Backspace") && selectedDuplicableCount > 0) {
        e.preventDefault();
        onDeleteSelectedBlock();
      }
    },
    [
      onDeleteSelectedBlock,
      onDuplicateSelectedBlock,
      onSelectEdge,
      onSelectFrame,
      onSelectNodes,
      selectedDuplicableCount,
    ],
  );

  // Unified pointer move/up tracking for node batch drag, frame drag/resize, marquee select, and wire drag
  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      if (dragNodesRef.current) {
        const drag = dragNodesRef.current;
        const dx = (e.clientX - drag.startClientX) / viewport.zoom;
        const dy = (e.clientY - drag.startClientY) / viewport.zoom;
        const nextMap = new Map<string, EasySetupNodePosition>();
        for (const item of drag.items) {
          nextMap.set(item.id, {
            x: Math.round(item.initX + dx),
            y: Math.round(item.initY + dy),
          });
        }
        latestNodePosRef.current = nextMap;
        setTransientNodePos(nextMap);
      }

      if (dragFrameRef.current) {
        const drag = dragFrameRef.current;
        const dx = (e.clientX - drag.startClientX) / viewport.zoom;
        const dy = (e.clientY - drag.startClientY) / viewport.zoom;
        const nextFrameRect = {
          id: drag.frameId,
          x: Math.round(drag.initX + dx),
          y: Math.round(drag.initY + dy),
          width: drag.width,
          height: drag.height,
        };
        latestFrameRectRef.current = nextFrameRect;
        setTransientFrameRect(nextFrameRect);

        const nextNodes = new Map<string, EasySetupNodePosition>();
        for (const item of drag.enclosed) {
          nextNodes.set(item.id, {
            x: Math.round(item.initX + dx),
            y: Math.round(item.initY + dy),
          });
        }
        latestNodePosRef.current = nextNodes;
        setTransientNodePos(nextNodes);
      }

      if (resizeFrameRef.current) {
        const resize = resizeFrameRef.current;
        const dx = (e.clientX - resize.startClientX) / viewport.zoom;
        const dy = (e.clientY - resize.startClientY) / viewport.zoom;
        const nextFrameRect = {
          id: resize.frameId,
          x: resize.initX,
          y: resize.initY,
          width: Math.max(MIN_FRAME_WIDTH, Math.round(resize.initWidth + dx)),
          height: Math.max(MIN_FRAME_HEIGHT, Math.round(resize.initHeight + dy)),
        };
        latestFrameRectRef.current = nextFrameRect;
        setTransientFrameRect(nextFrameRect);
      }

      if (marqueeDragRef.current) {
        const mDrag = marqueeDragRef.current;
        const pt = toWorldPoint(e.clientX, e.clientY);
        const rect = normalizeRect(mDrag.startWorldX, mDrag.startWorldY, pt.x, pt.y);
        latestMarqueeRef.current = rect;
        setMarqueeRect(rect);
      }

      if (wireDraft) {
        const pt = toWorldPoint(e.clientX, e.clientY);
        const source = nodeMap.get(wireDraft.sourceNodeId);
        let snappedTargetId: string | null = null;
        let bestDist = 36;

        for (const candidate of nodes) {
          if (!canConnectEasySetupPorts(source, candidate).ok) continue;
          const portX = candidate.x;
          const portY = candidate.y + Math.round(candidate.height / 2);
          const dist = Math.hypot(pt.x - portX, pt.y - portY);
          if (dist < bestDist) {
            bestDist = dist;
            snappedTargetId = candidate.id;
          }
        }

        setWireDraft((prev) =>
          prev ? { ...prev, worldX: pt.x, worldY: pt.y, snappedTargetId } : null,
        );
      }
    };

    const handleUp = () => {
      if (dragNodesRef.current) {
        const updates: Array<{ id: string; x: number; y: number }> = [];
        for (const [id, pos] of latestNodePosRef.current.entries()) {
          updates.push({ id, x: pos.x, y: pos.y });
        }
        dragNodesRef.current = null;
        latestNodePosRef.current = new Map();
        setTransientNodePos(new Map());
        if (updates.length > 0) {
          onMoveNodesBatch(updates);
        }
      }

      if (dragFrameRef.current) {
        const rect = latestFrameRectRef.current;
        const frameId = dragFrameRef.current.frameId;
        const nodeUpdates: Array<{ id: string; x: number; y: number }> = [];
        for (const [id, pos] of latestNodePosRef.current.entries()) {
          nodeUpdates.push({ id, x: pos.x, y: pos.y });
        }
        dragFrameRef.current = null;
        latestFrameRectRef.current = null;
        latestNodePosRef.current = new Map();
        setTransientFrameRect(null);
        setTransientNodePos(new Map());
        if (rect && rect.id === frameId) {
          onMoveFrame(frameId, rect.x, rect.y, nodeUpdates);
        }
      }

      if (resizeFrameRef.current) {
        const rect = latestFrameRectRef.current;
        const frameId = resizeFrameRef.current.frameId;
        resizeFrameRef.current = null;
        latestFrameRectRef.current = null;
        setTransientFrameRect(null);
        if (rect && rect.id === frameId) {
          onResizeFrame(frameId, rect.width, rect.height);
        }
      }

      if (marqueeDragRef.current) {
        const mDrag = marqueeDragRef.current;
        const rect = latestMarqueeRef.current;
        marqueeDragRef.current = null;
        latestMarqueeRef.current = null;
        setMarqueeRect(null);

        if (rect && (rect.width >= 6 || rect.height >= 6)) {
          const hitIds = getNodesInMarqueeRect(graph.nodes, rect);
          const nextIds = mDrag.additive
            ? Array.from(new Set([...mDrag.baseSelectedIds, ...hitIds]))
            : hitIds;
          onSelectNodes(nextIds);
        } else if (!mDrag.additive) {
          onSelectNodes([]);
          onSelectFrame(null);
          onSelectEdge(null);
        }
      }

      if (wireDraft) {
        const source = nodeMap.get(wireDraft.sourceNodeId);
        const target = wireDraft.snappedTargetId
          ? nodeMap.get(wireDraft.snappedTargetId)
          : undefined;
        setWireDraft(null);
        setConnectingSourceId(null);
        if (source && target) {
          onConnect(source, target);
        }
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [
    graph.nodes,
    nodeMap,
    nodes,
    onConnect,
    onMoveFrame,
    onMoveNodesBatch,
    onResizeFrame,
    onSelectEdge,
    onSelectFrame,
    onSelectNodes,
    toWorldPoint,
    viewport.zoom,
    wireDraft,
  ]);

  const draftCurve = useMemo(() => {
    if (!wireDraft) return null;
    const source = nodeMap.get(wireDraft.sourceNodeId);
    if (!source) return null;
    const startX = source.x + source.width;
    const startY = source.y + Math.round(source.height / 2);
    const snappedTarget = wireDraft.snappedTargetId
      ? nodeMap.get(wireDraft.snappedTargetId)
      : undefined;
    const endX = snappedTarget ? snappedTarget.x : wireDraft.worldX;
    const endY = snappedTarget
      ? snappedTarget.y + Math.round(snappedTarget.height / 2)
      : wireDraft.worldY;
    return {
      path: buildEdgeCurve(startX, startY, endX, endY).path,
      snapped: Boolean(snappedTarget),
    };
  }, [nodeMap, wireDraft]);

  const renderNodeQuickAction = (node: EasySetupNode) => {
    if (node.kind === "macro") {
      return (
        <button
          type="button"
          onPointerDown={STOP_POINTER_DOWN}
          onClick={(e) => {
            e.stopPropagation();
            onExecuteMacro(node.entityId);
          }}
          aria-label={`اجرای دکمه ${node.title}`}
          title={`اجرای دکمه ${node.title}`}
          className="pointer-events-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border border-accent3/50 bg-accent3/10 px-2 text-xs font-bold text-accent3 transition-colors hover:bg-accent3 hover:text-accent3-foreground pointer-coarse:min-h-9"
        >
          <Play className="size-3.5" aria-hidden="true" />
          <span>اجرا</span>
        </button>
      );
    }

    if (node.kind === "lighting") {
      return (
        <button
          type="button"
          onPointerDown={STOP_POINTER_DOWN}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFlasher();
          }}
          aria-label={node.active ? "توقف رقص نور" : "شروع رقص نور"}
          title={node.active ? "توقف رقص نور" : "شروع رقص نور"}
          className={`pointer-events-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-bold transition-colors ${
            node.active
              ? "border-destructive/50 bg-destructive-soft text-destructive hover:bg-destructive hover:text-destructive-foreground"
              : "border-success/50 bg-success/15 text-success hover:bg-success hover:text-white"
          }`}
        >
          {node.active ? (
            <>
              <Square className="size-3" aria-hidden="true" />
              <span>توقف رقص نور</span>
            </>
          ) : (
            <>
              <Play className="size-3" aria-hidden="true" />
              <span>شروع رقص نور</span>
            </>
          )}
        </button>
      );
    }

    if (node.kind === "segment_output" && node.pin) {
      const pin = node.pin;
      return (
        <button
          type="button"
          onPointerDown={STOP_POINTER_DOWN}
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin(pin);
          }}
          aria-pressed={node.active}
          aria-label={node.active ? `خاموش کردن ${node.title}` : `روشن کردن ${node.title}`}
          title={node.active ? `خاموش کردن ${node.title}` : `روشن کردن ${node.title}`}
          className={`pointer-events-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-bold transition-colors ${
            node.active
              ? "border-success/50 bg-success/15 text-success hover:bg-success hover:text-white"
              : "border-border-color bg-bg-main text-text-secondary hover:border-accent3 hover:text-accent3"
          }`}
        >
          <Power className="size-3" aria-hidden="true" />
          <span>{node.active ? "روشن" : "خاموش"}</span>
        </button>
      );
    }

    if (node.kind === "custom_group") {
      const allOn = Boolean(node.memberCount && node.memberActiveCount === node.memberCount);
      return (
        <button
          type="button"
          disabled={!node.memberCount}
          onPointerDown={STOP_POINTER_DOWN}
          onClick={(e) => {
            e.stopPropagation();
            onSetCustomGroupAllState(node.entityId, !allOn);
          }}
          aria-pressed={allOn}
          aria-label={
            allOn ? `خاموش کردن همه خروجی‌های ${node.title}` : `روشن کردن همه خروجی‌های ${node.title}`
          }
          title={
            allOn ? `خاموش کردن همه خروجی‌های ${node.title}` : `روشن کردن همه خروجی‌های ${node.title}`
          }
          className={`pointer-events-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-bold transition-colors disabled:opacity-40 pointer-coarse:min-h-9 ${
            allOn
              ? "border-success/50 bg-success/15 text-success hover:bg-success hover:text-white"
              : "border-border-color bg-bg-main text-text-secondary hover:border-accent3 hover:text-accent3"
          }`}
        >
          <Power className="size-3" aria-hidden="true" />
          <span>{allOn ? "خاموش همه" : "روشن همه"}</span>
        </button>
      );
    }

    if (node.kind === "segment_input") {
      return (
        <button
          type="button"
          onPointerDown={STOP_POINTER_DOWN}
          onClick={(e) => {
            e.stopPropagation();
            onOpenBoardRules(node.entityId);
          }}
          aria-label={`ویرایش شرط‌های برد ${node.title}`}
          title={`ویرایش شرط‌های برد ${node.title}`}
          className="pointer-events-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-accent3/50 bg-accent3/10 px-2 text-xs font-bold text-accent3 transition-colors hover:bg-accent3 hover:text-accent3-foreground"
        >
          <SlidersHorizontal className="size-3" aria-hidden="true" />
          <span>شرط برد</span>
        </button>
      );
    }

    if (node.kind === "automation") {
      return (
        <button
          type="button"
          onPointerDown={STOP_POINTER_DOWN}
          onClick={(e) => {
            e.stopPropagation();
            onToggleAutomation(node.entityId);
          }}
          aria-label={node.active ? `غیرفعال کردن ${node.title}` : `فعال کردن ${node.title}`}
          title={node.active ? `غیرفعال کردن ${node.title}` : `فعال کردن ${node.title}`}
          className={`pointer-events-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-bold transition-colors ${
            node.active
              ? "border-success/50 bg-success/15 text-success"
              : "border-border-color bg-bg-main text-text-muted"
          }`}
        >
          <span>{node.active ? "فعال" : "غیرفعال"}</span>
        </button>
      );
    }

    return null;
  };

  const activeSourceId = wireDraft?.sourceNodeId ?? connectingSourceId;
  const activeSourceNode = activeSourceId ? nodeMap.get(activeSourceId) : undefined;

  return (
    <GraphCanvas
      ref={viewportRef}
      dir="ltr"
      tabIndex={0}
      aria-label="بوم راه‌اندازی سیستم"
      onPointerDown={handleRootPointerDown}
      onKeyDown={handleKeyDown}
      onContextMenu={handleCanvasContextMenu}
      className={`@container/canvas h-full min-h-0 flex-1 bg-bg-primary/50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent3 ${
        isPanning
          ? "cursor-grabbing"
          : interactionMode === "select"
            ? "cursor-crosshair"
            : "cursor-grab"
      }`}
    >
      <GraphCanvasGrid ref={gridLayerRef} style={initialGridStyle} className="opacity-70" />

      {/* Top Controls Overlay */}
      <div
        dir="rtl"
        data-block-interactive="true"
        className="pointer-events-none absolute top-2 right-2 left-2 z-20 flex flex-col gap-1.5 @min-[360px]/canvas:top-2.5 @min-[360px]/canvas:right-2.5 @min-[360px]/canvas:left-2.5 @min-[480px]/canvas:top-3 @min-[480px]/canvas:flex-row @min-[480px]/canvas:flex-wrap @min-[480px]/canvas:items-start @min-[480px]/canvas:justify-between @min-[480px]/canvas:gap-2 @min-[640px]/canvas:right-3 @min-[640px]/canvas:left-3"
      >
        <div className="pointer-events-auto flex max-w-full min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-xl border border-border-color bg-card-bg/95 px-2 py-1 text-xs font-semibold text-text-secondary tabular-nums shadow-md backdrop-blur-md @min-[360px]/canvas:px-2.5 @min-[360px]/canvas:py-1.5 @min-[360px]/canvas:text-xs">
          <span className="inline-flex items-center gap-1.5">
            <span>{nodes.length} گره</span>
            <span aria-hidden="true" className="text-border-color">
              •
            </span>
            <span>{graph.edges.length > 0 ? `${graph.edges.length} اتصال` : "بدون اتصال"}</span>
          </span>
          {frames.length > 0 && (
            <span className="hidden items-center gap-1.5 @min-[420px]/canvas:inline-flex">
              <span aria-hidden="true" className="text-border-color">
                •
              </span>
              <span>{frames.length} کادر</span>
            </span>
          )}
          {selectedNodesList.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="text-border-color">
                •
              </span>
              <span className="font-bold text-accent3">
                {selectedNodesList.length} گره انتخاب‌شده
              </span>
            </span>
          )}
          {activeSourceNode && (
            <span className="w-full text-xs leading-4 text-accent3 @min-[480px]/canvas:w-auto">
              سیم «{activeSourceNode.title}» را به پورت ورودی گره مقصد وصل کن
            </span>
          )}
        </div>

        <div className="pointer-events-auto flex w-full items-center justify-between gap-1.5 @min-[480px]/canvas:w-auto @min-[480px]/canvas:justify-end">
          {/* Select / Pan mode toggle */}
          <fieldset
            aria-label="حالت تعامل بوم"
            className="m-0 inline-flex min-w-0 items-center gap-0.5 rounded-xl border border-border-color bg-card-bg/95 p-0.5 shadow-md backdrop-blur-md @min-[640px]/canvas:p-1"
          >
            <Button
              type="button"
              size="sm"
              variant={interactionMode === "select" ? "accent" : "ghost"}
              onPointerDown={STOP_POINTER_DOWN}
              onClick={() => setInteractionMode("select")}
              aria-pressed={interactionMode === "select"}
              title="حالت انتخاب گروهی گره‌ها"
              className="min-h-11 gap-1 rounded-lg px-2.5 text-xs font-bold @min-[480px]/canvas:min-h-8 @min-[480px]/canvas:px-2"
            >
              <MousePointerClick className="size-3.5 shrink-0" aria-hidden="true" />
              <span>انتخاب</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={interactionMode === "pan" ? "accent" : "ghost"}
              onPointerDown={STOP_POINTER_DOWN}
              onClick={() => setInteractionMode("pan")}
              aria-pressed={interactionMode === "pan"}
              title="حالت جابه‌جایی بوم"
              className="min-h-11 gap-1 rounded-lg px-2.5 text-xs font-bold @min-[480px]/canvas:min-h-8 @min-[480px]/canvas:px-2"
            >
              <Hand className="size-3.5 shrink-0" aria-hidden="true" />
              <span>جابه‌جایی</span>
            </Button>
          </fieldset>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onPointerDown={STOP_POINTER_DOWN}
            onClick={() => setIsLocked((prev) => !prev)}
            aria-label={isLocked ? "باز کردن قفل جابه‌جایی" : "قفل کردن جابه‌جایی"}
            className={`min-h-11 shrink-0 gap-1.5 rounded-xl px-2.5 text-xs font-bold shadow-md backdrop-blur-md @min-[480px]/canvas:min-h-8 ${
              isLocked
                ? "border-warning bg-warning-soft text-warning hover:bg-warning-soft hover:text-warning"
                : "border-border-color bg-card-bg/95 text-text-secondary hover:border-accent3 hover:bg-card-bg/95 hover:text-text-primary"
            }`}
          >
            {isLocked ? (
              <Lock className="size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Unlock className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{isLocked ? "قفل" : "آزاد"}</span>
          </Button>
        </div>
      </div>

      {/* Floating Multi-Selection Contextual Toolbar */}
      {selectedNodesList.length > 1 && (
        <div
          dir="rtl"
          data-block-interactive="true"
          data-testid="easy-setup-block-toolbar"
          onPointerDown={STOP_POINTER_DOWN}
          className="absolute bottom-3 left-1/2 z-30 hidden max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-2xl border border-accent3/60 bg-card-bg-solid/95 px-2.5 py-1.5 shadow-xl backdrop-blur-md @min-[640px]/canvas:flex"
        >
          <span className="px-1 text-xs font-bold text-accent3 tabular-nums">
            {selectedNodesList.length} گره
          </span>
          <span className="h-4 w-px bg-border-color" aria-hidden="true" />
          <button
            type="button"
            onClick={onCreateFrameFromSelection}
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-warning/70 bg-warning/15 px-2.5 text-xs font-bold text-warning hover:bg-warning/25"
          >
            <Frame className="size-3.5" aria-hidden="true" />
            <span>ساخت کادر</span>
          </button>
          <button
            type="button"
            disabled={selectedOutputCount === 0}
            onClick={onCreateCustomGroupFromSelection}
            aria-label="ساخت گره گروهی از خروجی‌های انتخاب‌شده"
            title="خروجی‌های انتخاب‌شده را در یک گره گروهی کن"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-accent3/60 bg-accent3/10 px-2.5 text-xs font-bold text-accent3 hover:bg-accent3 hover:text-accent3-foreground disabled:opacity-40"
          >
            <Boxes className="size-3.5" aria-hidden="true" />
            <span>ساخت گره گروهی</span>
          </button>
          <button
            type="button"
            disabled={selectedDuplicableCount === 0}
            onClick={onDuplicateSelectedBlock}
            aria-label="کپی گره‌های انتخاب‌شده"
            title="کپی گره‌های انتخاب‌شده"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-color bg-bg-main px-2.5 text-xs font-bold text-text-primary hover:border-accent3 disabled:opacity-40"
          >
            <Copy className="size-3.5" aria-hidden="true" />
            <span>کپی</span>
          </button>
          <button
            type="button"
            disabled={selectedDuplicableCount === 0}
            onClick={onDeleteSelectedBlock}
            aria-label="حذف گره‌های انتخاب‌شده"
            title="حذف گره‌های انتخاب‌شده"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-destructive/50 bg-destructive-soft px-2.5 text-xs font-bold text-destructive hover:bg-destructive hover:text-destructive-foreground disabled:opacity-40"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <span>حذف</span>
          </button>
          <button
            type="button"
            aria-label="لغو انتخاب"
            onClick={() => onSelectNodes([])}
            className="grid size-8 cursor-pointer place-items-center rounded-lg text-text-muted hover:bg-bg-main hover:text-text-primary"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {emptyState && nodes.length === 0 && (
        <div
          dir="rtl"
          data-block-interactive="true"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4"
        >
          <div className="pointer-events-auto w-full max-w-sm rounded-2xl border border-dashed border-border-color bg-card-bg-solid/95 px-4 py-6 text-center shadow-sm backdrop-blur-sm">
            <p className="text-sm font-bold text-balance text-text-primary">{emptyState.title}</p>
            {emptyState.description && (
              <p className="mt-1.5 text-xs leading-6 text-pretty text-text-secondary">
                {emptyState.description}
              </p>
            )}
            {emptyState.actionLabel && emptyState.onAction && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={emptyState.onAction}
                className="mt-4 min-h-11 px-3 text-xs font-semibold @min-[480px]/canvas:min-h-9"
              >
                {emptyState.actionLabel}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Bottom Viewport Zoom Controls */}
      <TooltipProvider>
        <div
          dir="rtl"
          data-canvas-chrome="true"
          data-block-interactive="true"
          onPointerDown={STOP_POINTER_DOWN}
          className="absolute right-2 bottom-[calc(var(--workspace-dock-clearance)-0.5rem)] z-20 flex items-center gap-0.5 rounded-xl border border-border-color bg-card-bg/95 p-1 shadow-md backdrop-blur-md @min-[360px]/canvas:right-2.5 @min-[480px]/canvas:right-3 md:bottom-3"
        >
          <CanvasViewportControls
            zoom={viewport.zoom}
            onZoomBy={handleZoomBy}
            onFitView={fitCanvasView}
            trackZoom
          />
        </div>
      </TooltipProvider>

      {/* World Plane */}
      <GraphCanvasPlane ref={worldPlaneRef} viewport={viewport}>
        {/* Colored Dashed Grouping Frames Layer (behind edges & nodes) */}
        {renderedFrames.map((frame) => {
          const colorMeta = getFrameColorMeta(frame.color);
          const lineClass = getFrameLineStyleClass(frame.lineStyle);
          const isSelected = selectedFrameId === frame.id;

          return (
            <div
              key={frame.id}
              dir="rtl"
              data-testid={`easy-setup-frame-${frame.id}`}
              style={{
                left: frame.x,
                top: frame.y,
                width: frame.width,
                height: frame.height,
              }}
              className={`pointer-events-none absolute rounded-2xl border-2 ${lineClass} ${colorMeta.border} ${colorMeta.background} ${
                isSelected ? "ring-2 ring-accent3/40" : ""
              }`}
            >
              <button
                type="button"
                data-block-interactive="true"
                aria-label={`جابه‌جایی ${frame.title}`}
                title={`جابه‌جایی کادر ${frame.title}`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectFrame(frame.id);
                  onSelectNodes([]);
                  onSelectEdge(null);
                  if (isLocked) return;

                  const enclosedIds = new Set(getNodeIdsInsideFrame(graph.nodes, frame));
                  const enclosed = graph.nodes
                    .filter((n) => enclosedIds.has(n.id))
                    .map((n) => ({ id: n.id, initX: n.x, initY: n.y }));

                  dragFrameRef.current = {
                    frameId: frame.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    initX: frame.x,
                    initY: frame.y,
                    width: frame.width,
                    height: frame.height,
                    enclosed,
                  };
                  latestFrameRectRef.current = {
                    id: frame.id,
                    x: frame.x,
                    y: frame.y,
                    width: frame.width,
                    height: frame.height,
                  };
                }}
                className={`pointer-events-auto absolute -top-7 right-2 flex max-w-[90%] cursor-move items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold shadow-xs ${colorMeta.badge}`}
              >
                <Frame className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{frame.title}</span>
              </button>

              {frame.note && (
                <div
                  title={frame.note}
                  className="absolute right-3 bottom-2 left-8 truncate text-xs font-medium text-text-muted"
                >
                  {frame.note}
                </div>
              )}

              {!isLocked && (
                <button
                  type="button"
                  data-block-interactive="true"
                  aria-label={`تغییر اندازه کادر ${frame.title}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectFrame(frame.id);
                    resizeFrameRef.current = {
                      frameId: frame.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      initX: frame.x,
                      initY: frame.y,
                      initWidth: frame.width,
                      initHeight: frame.height,
                    };
                    latestFrameRectRef.current = {
                      id: frame.id,
                      x: frame.x,
                      y: frame.y,
                      width: frame.width,
                      height: frame.height,
                    };
                  }}
                  className="pointer-events-auto absolute right-1.5 bottom-1.5 size-4 cursor-nwse-resize rounded-sm border border-border-color bg-card-bg-solid/90 shadow-xs hover:border-accent3"
                />
              )}
            </div>
          );
        })}

        {/* SVG Edges Layer */}
        <svg
          aria-label="اتصال‌های بین گره‌های سیستم"
          className="pointer-events-none absolute top-0 left-0 size-[4000px] overflow-visible"
        >
          <title>اتصال‌های بین گره‌های سیستم</title>
          {graph.edges.map((edge) => {
            const src = nodeMap.get(edge.sourceNodeId);
            const dst = nodeMap.get(edge.targetNodeId);
            if (!src || !dst) return null;

            const sx = src.x + src.width;
            const sy = src.y + Math.round(src.height / 2);
            const tx = dst.x;
            const ty = dst.y + Math.round(dst.height / 2);
            const curve = buildEdgeCurve(sx, sy, tx, ty);
            const isSelected = selectedEdgeId === edge.id;

            const strokeColor = isSelected
              ? "var(--accent3)"
              : edge.active
                ? "var(--success)"
                : edge.bindingKind === "custom_group_segment"
                  ? "var(--accent3)"
                  : "var(--border-color)";

            return (
              <g key={edge.id} className="group/edge pointer-events-auto">
                <path
                  d={curve.path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={18}
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectEdge(edge.id);
                    onSelectNodes([]);
                    onSelectFrame(null);
                  }}
                />
                <path
                  d={curve.path}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={edge.active || isSelected ? 2.6 : 2}
                  strokeDasharray={edge.bindingKind === "custom_group_segment" ? "5 4" : undefined}
                  strokeLinecap="round"
                  className="pointer-events-none transition-colors"
                />
                <circle
                  cx={curve.midX}
                  cy={curve.midY}
                  r={3}
                  fill={strokeColor}
                  className="pointer-events-none"
                />
                {(edge.label || edge.deletable) && (
                  <foreignObject
                    x={curve.midX - 72}
                    y={curve.midY - 18}
                    width={144}
                    height={36}
                    className="overflow-visible"
                  >
                    <div
                      dir="rtl"
                      data-block-interactive="true"
                      className="flex size-full items-center justify-center gap-1"
                    >
                      {edge.label && (
                        <button
                          type="button"
                          title={edge.label}
                          onPointerDown={STOP_POINTER_DOWN}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEdge(edge.id);
                            onSelectNodes([]);
                            onSelectFrame(null);
                          }}
                          className={`cursor-pointer rounded-md border px-2 py-0.5 text-xs font-bold shadow-xs ${
                            isSelected
                              ? "border-accent3 bg-accent3 text-accent3-foreground"
                              : "border-border-color bg-card-bg-solid text-text-secondary"
                          }`}
                        >
                          {edge.label}
                        </button>
                      )}
                      {edge.deletable && (
                        <m.div
                          initial={false}
                          animate={
                            shouldAnimateMotion && isSelected ? { scale: 1.05 } : { scale: 1 }
                          }
                          transition={SPRING_BOUNCE}
                          className={
                            isSelected
                              ? "pointer-events-auto opacity-100"
                              : "pointer-events-none opacity-0 transition-opacity group-hover/edge:pointer-events-auto group-hover/edge:opacity-100"
                          }
                        >
                          <button
                            type="button"
                            aria-label="قطع اتصال"
                            onPointerDown={STOP_POINTER_DOWN}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDisconnectEdge(edge);
                            }}
                            className="flex size-6 cursor-pointer items-center justify-center rounded border border-destructive/60 bg-card-bg-solid text-destructive hover:bg-destructive hover:text-destructive-foreground pointer-coarse:size-8"
                          >
                            {isSelected ? (
                              <X className="size-3" aria-hidden="true" />
                            ) : (
                              <Scissors className="size-3" aria-hidden="true" />
                            )}
                          </button>
                        </m.div>
                      )}
                    </div>
                  </foreignObject>
                )}
              </g>
            );
          })}

          {draftCurve && (
            <path
              d={draftCurve.path}
              fill="none"
              stroke={draftCurve.snapped ? "var(--success)" : "var(--accent3)"}
              strokeWidth={2.5}
              strokeDasharray="6 4"
              strokeLinecap="round"
              className="pointer-events-none"
            />
          )}
        </svg>

        {/* Edge Signal Particles */}
        {shouldAnimateMotion &&
          graph.edges.map((edge) => {
            if (!edge.active) return null;
            const src = nodeMap.get(edge.sourceNodeId);
            const dst = nodeMap.get(edge.targetNodeId);
            if (!src || !dst) return null;
            const curve = buildEdgeCurve(
              src.x + src.width,
              src.y + Math.round(src.height / 2),
              dst.x,
              dst.y + Math.round(dst.height / 2),
            );
            return (
              <CompositedBezierParticle
                key={`${edge.id}-spark`}
                curve={curve}
                durationMs={1350}
                className="flex size-3 items-center justify-center rounded-full bg-success/30"
              >
                <span className="size-1.5 rounded-full bg-success" />
              </CompositedBezierParticle>
            );
          })}

        {/* Nodes Layer */}
        {nodes.map((node) => {
          const IconComp = resolveNodeIcon(node);
          const isSelected = selectedSet.has(node.id);
          const isCompatibleTarget =
            Boolean(activeSourceNode) && canConnectEasySetupPorts(activeSourceNode, node).ok;
          const isSnapped = wireDraft?.snappedTargetId === node.id;
          const midY = Math.round(node.height / 2);
          const groupColorMeta =
            node.kind === "custom_group" && node.groupColor
              ? getFrameColorMeta(node.groupColor)
              : null;

          return (
            <div
              key={node.id}
              dir="rtl"
              data-canvas-drag-handle="true"
              data-block-interactive="true"
              data-testid={`easy-setup-node-${node.id}`}
              style={{
                left: node.x,
                top: node.y,
                width: node.width,
                minHeight: node.height,
              }}
              className={`pointer-events-auto absolute flex flex-col justify-between rounded-2xl border bg-card-bg-solid text-start select-none transition-colors ${
                isSelected
                  ? "border-accent3 ring-2 ring-accent3/35 shadow-lg"
                  : groupColorMeta
                    ? `${groupColorMeta.border} shadow-sm`
                    : node.active
                      ? "border-success/70 shadow-md"
                      : "border-border-color hover:border-accent3/60 shadow-sm"
              }`}
            >
              <NodePerimeterSpark
                active={node.active}
                animationsEnabled={shouldAnimateMotion}
                radius={16}
                color="var(--success)"
                speed="flow"
              />

              {node.hasInPort && (
                <GraphNodePort
                  side="in"
                  aria-label={`پورت ورودی ${node.title}`}
                  onPointerDown={(e) => {
                    if (connectingSourceId) e.stopPropagation();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (activeSourceNode && canConnectEasySetupPorts(activeSourceNode, node).ok) {
                      onConnect(activeSourceNode, node);
                      setConnectingSourceId(null);
                    }
                  }}
                  style={{ top: midY }}
                  className={`size-5 bg-card-bg-solid ${
                    isSnapped
                      ? "scale-125 border-success bg-success text-white ring-2 ring-success/40"
                      : isCompatibleTarget
                        ? "scale-110 border-accent3 text-accent3 ring-2 ring-accent3/35"
                        : "border-border-color text-text-muted hover:border-accent3"
                  }`}
                />
              )}

              {node.hasOutPort && (
                <GraphNodePort
                  side="out"
                  aria-label={`پورت خروجی ${node.title}`}
                  onPointerDown={(e) => {
                    if (isLocked) return;
                    e.stopPropagation();
                    const pt = toWorldPoint(e.clientX, e.clientY);
                    setConnectingSourceId(node.id);
                    setWireDraft({
                      sourceNodeId: node.id,
                      worldX: pt.x,
                      worldY: pt.y,
                      snappedTargetId: null,
                    });
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setConnectingSourceId((prev) => (prev === node.id ? null : node.id));
                  }}
                  style={{ top: midY }}
                  className={`size-5 bg-card-bg-solid ${
                    activeSourceId === node.id
                      ? "scale-125 border-accent3 bg-accent3 text-accent3-foreground ring-2 ring-accent3/40"
                      : "border-border-color text-accent3 hover:border-accent3"
                  }`}
                />
              )}

              <button
                type="button"
                aria-label={`انتخاب ${node.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectFrame(null);
                  onSelectEdge(null);
                  if (e.shiftKey || e.ctrlKey || e.metaKey) {
                    const next = isSelected
                      ? selectedNodeIds.filter((id) => id !== node.id)
                      : [...selectedNodeIds, node.id];
                    onSelectNodes(next);
                  } else {
                    onSelectNodes([node.id]);
                  }
                }}
                className="absolute inset-0 z-0 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
              />

              <GraphNodeHeader
                locked={isLocked}
                active={node.active}
                className="pointer-events-none relative z-10"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <GraphNodeDragHandle
                    locked={isLocked}
                    className={isLocked ? undefined : "pointer-events-auto"}
                    onPointerDown={(e) => {
                      if (isLocked) return;
                      e.stopPropagation();
                      const dragIds = isSelected ? selectedNodeIds : [node.id];
                      if (!isSelected) {
                        onSelectNodes([node.id]);
                        onSelectFrame(null);
                        onSelectEdge(null);
                      }
                      const items = dragIds
                        .map((id) => nodeMap.get(id))
                        .filter((n): n is EasySetupNode => Boolean(n))
                        .map((n) => ({ id: n.id, initX: n.x, initY: n.y }));

                      dragNodesRef.current = {
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        items,
                      };
                      const initMap = new Map<string, EasySetupNodePosition>();
                      for (const item of items) {
                        initMap.set(item.id, { x: item.initX, y: item.initY });
                      }
                      latestNodePosRef.current = initMap;
                      setTransientNodePos(initMap);
                    }}
                  />
                  {node.kind === "macro" ? (
                    <span className="grid shrink-0 place-items-center text-accent3">
                      <MacroGlyph
                        {...(node.icon !== undefined ? { icon: node.icon } : {})}
                        className="size-3.5 shrink-0"
                      />
                    </span>
                  ) : (
                    <IconComp
                      className={`size-3.5 shrink-0 ${node.active ? "text-success" : "text-accent3"}`}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate text-xs font-bold text-text-secondary">
                    {node.code}
                  </span>
                </span>

                {renderNodeQuickAction(node)}
              </GraphNodeHeader>

              <div className="pointer-events-none relative z-10 flex flex-1 flex-col justify-center gap-0.5 p-2.5">
                <div title={node.title} className="truncate text-sm font-bold text-text-primary">
                  {node.title}
                </div>
                <div title={node.subtitle} className="truncate text-xs leading-5 text-text-muted">
                  {node.subtitle}
                </div>
              </div>
            </div>
          );
        })}

        {/* Marquee Selection Rectangle */}
        {marqueeRect && (marqueeRect.width >= 2 || marqueeRect.height >= 2) && (
          <div
            data-testid="easy-setup-marquee"
            style={{
              left: marqueeRect.x,
              top: marqueeRect.y,
              width: marqueeRect.width,
              height: marqueeRect.height,
            }}
            className="pointer-events-none absolute z-40 rounded-md border-2 border-dashed border-accent3 bg-accent3/15"
          />
        )}
      </GraphCanvasPlane>
    </GraphCanvas>
  );
}
