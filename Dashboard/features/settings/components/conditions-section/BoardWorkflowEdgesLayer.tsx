"use client";

import { m } from "motion/react";
import type React from "react";
import { CompositedBezierParticle } from "@/components/motion/composited-bezier-particle";
import { Scissors, X } from "@/components/ui/dashboard-direct-icons";
import { SPRING_BOUNCE } from "@/lib/ease";
import type { buildCanvasBezierPath } from "@/lib/graph-canvas-geometry";
import type { BoardEdgeCurveItem } from "./boardCanvasHelpers";
import type { FlowSelection } from "./conditionFlowGraph";

type DraftWireCurve = ReturnType<typeof buildCanvasBezierPath> & { snapped: boolean };

interface BoardWorkflowEdgesLayerProps {
  edgeCurves: readonly BoardEdgeCurveItem[];
  draftWireCurve: DraftWireCurve | null;
  selection: FlowSelection;
  simulationEnabled: boolean;
  activeEdgeIds: ReadonlySet<string>;
  hoveredEdgeId: string | null;
  shouldAnimateMotion: boolean;
  isLiteTier: boolean;
  onSelect: (next: FlowSelection, openInspector?: boolean) => void;
  onDeleteEdge: (edgeId: string) => void;
  onHoverEdge: (edgeId: string | null) => void;
  stopPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
}

function resolveEdgeStrokeColor(options: {
  isSelected: boolean;
  isSimActive: boolean;
  isWarningTone: boolean;
  isAccentTone: boolean;
}): string {
  if (options.isSelected) return "var(--accent3)";

  if (options.isSimActive) return "var(--success)";

  if (options.isWarningTone) return "var(--warning)";

  if (options.isAccentTone) return "var(--accent3)";

  return "var(--border-color)";
}

export function BoardWorkflowEdgesLayer({
  edgeCurves,
  draftWireCurve,
  selection,
  simulationEnabled,
  activeEdgeIds,
  hoveredEdgeId,
  shouldAnimateMotion,
  isLiteTier,
  onSelect,
  onDeleteEdge,
  onHoverEdge,
  stopPointerDown,
}: BoardWorkflowEdgesLayerProps) {
  return (
    <>
      <svg
        aria-label="سیم‌کشی بین گره‌های مدار شرط"
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        style={{ width: 1, height: 1 }}
      >
        <title>سیم‌کشی بین گره‌های مدار شرط</title>

        {edgeCurves.map(({ edge, branchLabel, isWarningTone, isAccentTone, geometry }) => {
          const { path, midX, midY, startX, startY, endX, endY } = geometry;
          const isSelected = selection.kind === "edge" && selection.edgeId === edge.id;
          const isSimActive = simulationEnabled && activeEdgeIds.has(edge.id);

          const strokeColor = resolveEdgeStrokeColor({
            isSelected,
            isSimActive,
            isWarningTone,
            isAccentTone,
          });

          const highlighted = isSimActive || isSelected;
          const endpointFill = isSimActive ? "var(--success)" : "var(--card-bg-solid)";

          return (
            <g
              key={edge.id}
              className="group/edge pointer-events-auto"
              onPointerEnter={() => onHoverEdge(edge.id)}
              onPointerLeave={() => onHoverEdge(null)}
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
                      onPointerDown={stopPointerDown}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect({ kind: "edge", edgeId: edge.id }, true);
                      }}
                      className={`cursor-pointer rounded-md border px-1.5 py-0.5 text-nano font-bold shadow-xs transition-colors ${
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
                      onPointerDown={stopPointerDown}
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

      {shouldAnimateMotion && !isLiteTier && simulationEnabled && (
        <div
          aria-hidden="true"
          style={{ contain: "layout style" }}
          className="pointer-events-none absolute top-0 left-0 size-0 overflow-visible"
        >
          {edgeCurves.map(({ edge, geometry }) => {
            if (!activeEdgeIds.has(edge.id) || hoveredEdgeId === edge.id) {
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
    </>
  );
}

