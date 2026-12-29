"use client";

import { m } from "motion/react";
import type React from "react";
import { CompositedBezierParticle } from "@/components/motion/composited-bezier-particle";
import { Scissors, X } from "@/components/ui/dashboard-direct-icons";
import { SPRING_BOUNCE } from "@/lib/ease";
import { buildCanvasBezierPath } from "@/lib/graph-canvas-geometry";
import type { EasySetupEdge, EasySetupNode } from "../model/easySetupTypes";

export function buildSystemEdgeCurve(startX: number, startY: number, endX: number, endY: number) {
  const dx = Math.abs(endX - startX);
  const dir = endX >= startX ? 1 : -1;
  const offset = dir * Math.max(48, Math.round(dx * 0.45));

  return buildCanvasBezierPath(startX, startY, endX, endY, offset);
}

function resolveSystemEdgeStrokeColor(edge: EasySetupEdge, isSelected: boolean): string {
  if (isSelected) return "var(--accent3)";

  if (edge.active) return "var(--success)";

  if (edge.bindingKind === "custom_group_segment") return "var(--accent3)";

  return "var(--border-color)";
}

interface SystemGraphEdgesLayerProps {
  edges: readonly EasySetupEdge[];
  nodeMap: ReadonlyMap<string, EasySetupNode>;
  selectedEdgeId: string | null;
  draftCurve: { path: string; snapped: boolean } | null;
  shouldAnimateMotion: boolean;
  onSelectEdge: (edgeId: string | null) => void;
  onClearNodesAndFrame: () => void;
  onDisconnectEdge: (edge: EasySetupEdge) => void;
  stopPointerDown: (e: React.PointerEvent) => void;
}

export function SystemGraphEdgesLayer({
  edges,
  nodeMap,
  selectedEdgeId,
  draftCurve,
  shouldAnimateMotion,
  onSelectEdge,
  onClearNodesAndFrame,
  onDisconnectEdge,
  stopPointerDown,
}: SystemGraphEdgesLayerProps) {
  return (
    <>
      <svg
        aria-label="اتصال‌های بین گره‌های سیستم"
        className="pointer-events-none absolute top-0 left-0 size-[4000px] overflow-visible"
      >
        <title>اتصال‌های بین گره‌های سیستم</title>
        {edges.map((edge) => {
          const src = nodeMap.get(edge.sourceNodeId);
          const dst = nodeMap.get(edge.targetNodeId);

          if (!src || !dst) return null;

          const sx = src.x + src.width;
          const sy = src.y + Math.round(src.height / 2);
          const tx = dst.x;
          const ty = dst.y + Math.round(dst.height / 2);
          const curve = buildSystemEdgeCurve(sx, sy, tx, ty);
          const isSelected = selectedEdgeId === edge.id;
          const strokeColor = resolveSystemEdgeStrokeColor(edge, isSelected);

          const selectThisEdge = (e: React.MouseEvent | React.PointerEvent) => {
            e.stopPropagation();
            onSelectEdge(edge.id);
            onClearNodesAndFrame();
          };

          return (
            <g key={edge.id} className="group/edge pointer-events-auto">
              <path
                d={curve.path}
                fill="none"
                stroke="transparent"
                strokeWidth={18}
                className="cursor-pointer"
                onPointerDown={selectThisEdge}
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
                        onPointerDown={stopPointerDown}
                        onClick={selectThisEdge}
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
                        animate={shouldAnimateMotion && isSelected ? { scale: 1.05 } : { scale: 1 }}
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
                          onPointerDown={stopPointerDown}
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

      {shouldAnimateMotion &&
        edges.map((edge) => {
          if (!edge.active) return null;

          const src = nodeMap.get(edge.sourceNodeId);
          const dst = nodeMap.get(edge.targetNodeId);

          if (!src || !dst) return null;

          const curve = buildSystemEdgeCurve(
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
    </>
  );
}

