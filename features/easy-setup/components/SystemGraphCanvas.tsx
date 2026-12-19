"use client";

import { m } from "motion/react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CompositedBezierParticle } from "@/components/motion/composited-bezier-particle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { CanvasViewportControls } from "@/components/ui/canvas-viewport-controls";
import {
  Activity,
  ClockIcon,
  Cpu,
  Globe,
  Lightbulb,
  Lock,
  Play,
  Power,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Square,
  Unlock,
  X,
} from "@/components/ui/dashboard-direct-icons";
import { GraphCanvas, GraphCanvasGrid, GraphCanvasPlane } from "@/components/ui/graph-canvas";
import { GraphNodeDragHandle, GraphNodeHeader, GraphNodePort } from "@/components/ui/graph-node";
import { Settings2 } from "@/components/ui/hugeicons-groups/navigation";
import { Mic, Zap } from "@/components/ui/hugeicons-groups/shell";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NodePerimeterSpark, useIoTStore, useSheetViewportGestures } from "@/features/iot";
import { SPRING_BOUNCE } from "@/lib/ease";
import { buildCanvasBezierPath } from "@/lib/graph-canvas-geometry";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import type { EasySetupEdge, EasySetupGraph, EasySetupNode } from "../model/easySetupTypes";
import { canConnectEasySetupPorts } from "../model/systemGraphBuilder";

interface SystemGraphCanvasProps {
  graph: EasySetupGraph;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onConnect: (source: EasySetupNode, target: EasySetupNode) => boolean;
  onDisconnectEdge: (edge: EasySetupEdge) => void;
  onTogglePin: (pin: string) => void;
  onExecuteMacro: (macroId: string) => void;
  onToggleFlasher: () => void;
  onToggleAutomation: (automationId: string) => void;
  onOpenBoardRules: (segmentId: string) => void;
}

interface WireDraftState {
  sourceNodeId: string;
  worldX: number;
  worldY: number;
  snappedTargetId: string | null;
}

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
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
  onMoveNode,
  onConnect,
  onDisconnectEdge,
  onTogglePin,
  onExecuteMacro,
  onToggleFlasher,
  onToggleAutomation,
  onOpenBoardRules,
}: SystemGraphCanvasProps) {
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const reduceMotion = useDashboardReducedMotion();
  const isLiteTier = useIsLitePerformanceTier();
  const shouldAnimateMotion = animationsEnabled && !reduceMotion && !isLiteTier;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ x: 24, y: 24, zoom: 0.88 });
  const viewportRefState = useRef(viewport);
  const [isLocked, setIsLocked] = useState(false);

  const [transientPos, setTransientPos] = useState<{ id: string; x: number; y: number } | null>(
    null,
  );

  const [connectingSourceId, setConnectingSourceId] = useState<string | null>(null);
  const [wireDraft, setWireDraft] = useState<WireDraftState | null>(null);
  const didInitialFitRef = useRef(false);

  const dragNodeRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    initX: number;
    initY: number;
  } | null>(null);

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
      onSelectNode(null);
      onSelectEdge(null);
      setConnectingSourceId(null);
    },
  });

  const nodes = useMemo(() => {
    if (!transientPos) return graph.nodes;

    return graph.nodes.map((node) =>
      node.id === transientPos.id ? { ...node, x: transientPos.x, y: transientPos.y } : node,
    );
  }, [graph.nodes, transientPos]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, EasySetupNode>();

    for (const node of nodes) {
      map.set(node.id, node);
    }

    return map;
  }, [nodes]);

  const fitCanvasView = useCallback(() => {
    const el = viewportRef.current;

    if (!el || nodes.length === 0) return;

    const rect = el.getBoundingClientRect();

    if (rect.width <= 80 || rect.height <= 80) return;

    let maxRight = 320;
    let maxBottom = 260;

    for (const n of nodes) {
      if (n.x + n.width + 48 > maxRight) maxRight = n.x + n.width + 48;

      if (n.y + n.height + 48 > maxBottom) maxBottom = n.y + n.height + 48;
    }

    const zoom = Number(
      Math.max(
        0.35,
        Math.min(1, Math.min((rect.width - 32) / maxRight, (rect.height - 32) / maxBottom)),
      ).toFixed(2),
    );

    const x = Math.max(16, Math.round((rect.width - maxRight * zoom) / 2));
    const y = 20;

    animateToViewport({ x, y, zoom });
  }, [animateToViewport, nodes]);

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

  // Node drag tracking
  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      if (dragNodeRef.current) {
        const drag = dragNodeRef.current;
        const dx = (e.clientX - drag.startClientX) / viewport.zoom;
        const dy = (e.clientY - drag.startClientY) / viewport.zoom;

        setTransientPos({
          id: drag.id,
          x: Math.round(drag.initX + dx),
          y: Math.round(drag.initY + dy),
        });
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
      if (dragNodeRef.current) {
        const moved = transientPos;
        const id = dragNodeRef.current.id;
        dragNodeRef.current = null;
        setTransientPos(null);

        if (moved && moved.id === id) {
          onMoveNode(id, moved.x, moved.y);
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
  }, [nodeMap, nodes, onConnect, onMoveNode, toWorldPoint, transientPos, viewport.zoom, wireDraft]);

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
          className="pointer-events-auto inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-accent3/50 bg-accent3/10 px-2 text-[10px] font-bold text-accent3 transition-colors hover:bg-accent3 hover:text-accent3-foreground"
        >
          <Play className="size-3" aria-hidden="true" />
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
          className={`pointer-events-auto inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border px-2 text-[10px] font-bold transition-colors ${
            node.active
              ? "border-destructive/50 bg-destructive-soft text-destructive hover:bg-destructive hover:text-destructive-foreground"
              : "border-success/50 bg-success/15 text-success hover:bg-success hover:text-white"
          }`}
        >
          {node.active ? (
            <>
              <Square className="size-3" aria-hidden="true" />
              <span>توقف افکت</span>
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
          className={`pointer-events-auto inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border px-2 text-[10px] font-bold transition-colors ${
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

    if (node.kind === "segment_input") {
      return (
        <button
          type="button"
          onPointerDown={STOP_POINTER_DOWN}
          onClick={(e) => {
            e.stopPropagation();
            onOpenBoardRules(node.entityId);
          }}
          className="pointer-events-auto inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-accent3/50 bg-accent3/10 px-2 text-[10px] font-bold text-accent3 transition-colors hover:bg-accent3 hover:text-accent3-foreground"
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
          className={`pointer-events-auto inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border px-2 text-[10px] font-bold transition-colors ${
            node.active
              ? "border-success/50 bg-success/15 text-success"
              : "border-border-color bg-bg-main text-text-muted"
          }`}
        >
          <span>{node.active ? "فعال" : "خاموش"}</span>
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
      aria-label="بوم گره‌محور راه‌اندازی آسوده سیستم"
      onPointerDown={handleCanvasPointerDown}
      onContextMenu={handleCanvasContextMenu}
      className={`h-full min-h-0 flex-1 bg-bg-primary/50 ${
        isPanning ? "cursor-grabbing" : "cursor-default"
      }`}
    >
      <GraphCanvasGrid ref={gridLayerRef} style={initialGridStyle} className="opacity-70" />

      {/* Top Controls Overlay */}
      <div
        dir="rtl"
        data-block-interactive="true"
        className="pointer-events-none absolute top-3 right-3 left-3 z-20 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-border-color bg-card-bg/95 px-2.5 py-1.5 text-[11px] font-semibold text-text-secondary shadow-md backdrop-blur-md">
          <span>{nodes.length} گره</span>
          <span className="text-border-color">•</span>
          <span>{graph.edges.length} اتصال</span>
          {activeSourceNode && (
            <>
              <span className="text-border-color">•</span>
              <span className="text-accent3">
                اتصال از «{activeSourceNode.title}» را روی پورت ورودی هدف رها یا کلیک کن
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onPointerDown={STOP_POINTER_DOWN}
          onClick={() => setIsLocked((prev) => !prev)}
          className={`pointer-events-auto inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold shadow-md backdrop-blur-md ${
            isLocked
              ? "border-warning bg-warning-soft text-warning"
              : "border-border-color bg-card-bg/95 text-text-secondary hover:border-accent3 hover:text-text-primary"
          }`}
        >
          {isLocked ? (
            <Lock className="size-3.5" aria-hidden="true" />
          ) : (
            <Unlock className="size-3.5" aria-hidden="true" />
          )}
          <span>{isLocked ? "قفل" : "آزاد"}</span>
        </button>
      </div>

      {/* Bottom Viewport Zoom Controls */}
      <TooltipProvider>
        <div
          dir="rtl"
          data-canvas-chrome="true"
          data-block-interactive="true"
          onPointerDown={STOP_POINTER_DOWN}
          className="absolute right-3 bottom-3 z-20 flex items-center gap-0.5 rounded-xl border border-border-color bg-card-bg/95 p-1 shadow-md backdrop-blur-md"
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
        {/* SVG Edges Layer */}
        <svg
          aria-label="سیم‌کشی بین گره‌های سیستم"
          className="pointer-events-none absolute top-0 left-0 size-[4000px] overflow-visible"
        >
          <title>سیم‌کشی بین گره‌های سیستم</title>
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
                    onSelectNode(null);
                  }}
                />
                <path
                  d={curve.path}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={edge.active || isSelected ? 2.6 : 2}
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
                    x={curve.midX - 48}
                    y={curve.midY - 15}
                    width={96}
                    height={30}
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
                          onPointerDown={STOP_POINTER_DOWN}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEdge(edge.id);
                            onSelectNode(null);
                          }}
                          className={`cursor-pointer rounded-md border px-1.5 py-0.5 text-[10px] font-bold shadow-xs ${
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
                            className="flex size-5 cursor-pointer items-center justify-center rounded border border-destructive/60 bg-card-bg-solid text-destructive hover:bg-destructive hover:text-destructive-foreground"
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
          const isSelected = selectedNodeId === node.id;

          const isCompatibleTarget =
            Boolean(activeSourceNode) && canConnectEasySetupPorts(activeSourceNode, node).ok;

          const isSnapped = wireDraft?.snappedTargetId === node.id;
          const midY = Math.round(node.height / 2);

          return (
            <div
              key={node.id}
              dir="rtl"
              data-canvas-drag-handle="true"
              data-block-interactive="true"
              style={{
                left: node.x,
                top: node.y,
                width: node.width,
                minHeight: node.height,
              }}
              className={`pointer-events-auto absolute flex flex-col justify-between rounded-2xl border bg-card-bg-solid text-start select-none transition-colors ${
                isSelected
                  ? "border-accent3 ring-2 ring-accent3/35 shadow-lg"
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
                  onSelectNode(node.id);
                  onSelectEdge(null);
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
                      dragNodeRef.current = {
                        id: node.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        initX: node.x,
                        initY: node.y,
                      };
                      setTransientPos({ id: node.id, x: node.x, y: node.y });
                    }}
                  />
                  <IconComp
                    className={`size-3.5 shrink-0 ${node.active ? "text-success" : "text-accent3"}`}
                    aria-hidden="true"
                  />
                  <span className="truncate text-[10px] font-bold text-text-secondary">
                    {node.code}
                  </span>
                </span>

                {renderNodeQuickAction(node)}
              </GraphNodeHeader>

              <div className="pointer-events-none relative z-10 flex flex-1 flex-col justify-center gap-0.5 p-2.5">
                <div className="truncate text-xs font-bold text-text-primary">{node.title}</div>
                <div className="truncate text-[10px] text-text-muted">{node.subtitle}</div>
              </div>
            </div>
          );
        })}
      </GraphCanvasPlane>
    </GraphCanvas>
  );
}
