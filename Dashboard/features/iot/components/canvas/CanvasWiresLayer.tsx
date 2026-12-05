"use client";

import React from "react";
import { useShallow } from "zustand/react/shallow";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import BatchedWireParticles from "./BatchedWireParticles";
import { buildBezierWireGeometry, type BezierWireGeometry } from "./canvasGeometry";
import { createCanvasWireActivitySelector } from "./canvasStoreSelectors";
import type { CanvasNodeRect, CanvasWireConnection } from "./canvasTypes";

interface CanvasWiresLayerProps {
  connections: CanvasWireConnection[];
  nodes: Record<string, CanvasNodeRect>;
  selectedNodeId: string | null;
  animationsEnabled: boolean;
}

interface CanvasWireItemProps {
  isHighlighted: boolean;
  isActive: boolean;
  geometry: BezierWireGeometry;
}

const wireGeometryCache = new WeakMap<
  CanvasNodeRect,
  WeakMap<CanvasNodeRect, BezierWireGeometry>
>();

function getCachedWireGeometry(
  sourceRect: CanvasNodeRect,
  targetRect: CanvasNodeRect,
): BezierWireGeometry {
  let byTarget = wireGeometryCache.get(sourceRect);

  if (!byTarget) {
    byTarget = new WeakMap<CanvasNodeRect, BezierWireGeometry>();
    wireGeometryCache.set(sourceRect, byTarget);
  }

  const cached = byTarget.get(targetRect);

  if (cached) return cached;

  const geometry = buildBezierWireGeometry(sourceRect, targetRect);
  byTarget.set(targetRect, geometry);

  return geometry;
}

const CanvasWireItem = React.memo(function CanvasWireItem({
  isHighlighted,
  isActive,
  geometry,
}: CanvasWireItemProps) {
  const { path, startX, startY, endX, endY } = geometry;
  const strokeColor = isActive || isHighlighted ? "var(--accent3)" : "var(--border-color)";

  return (
    <g>
      {(isActive || isHighlighted) && (
        <path
          d={path}
          fill="none"
          stroke={strokeColor}
          strokeWidth={5.5}
          strokeOpacity={0.18}
          strokeLinecap="round"
        />
      )}

      <path
        d={path}
        fill="none"
        stroke={strokeColor}
        strokeWidth={isActive || isHighlighted ? 2.5 : 1.75}
        strokeOpacity={isActive ? 0.92 : isHighlighted ? 0.78 : 0.55}
        strokeLinecap="round"
      />

      {isActive && (
        <path
          d={path}
          fill="none"
          stroke="color-mix(in oklab, var(--accent3) 72%, white)"
          strokeWidth={2}
          strokeOpacity={0.45}
          strokeDasharray="6 10"
          strokeLinecap="round"
        />
      )}

      <circle
        cx={startX}
        cy={startY}
        r={4}
        fill={isActive ? strokeColor : "var(--card-bg-solid)"}
        stroke={strokeColor}
        strokeWidth={2}
      />
      <circle
        cx={endX}
        cy={endY}
        r={4}
        fill={isActive ? strokeColor : "var(--card-bg-solid)"}
        stroke={strokeColor}
        strokeWidth={2}
      />
    </g>
  );
});

export default React.memo(function CanvasWiresLayer({
  connections,
  nodes,
  selectedNodeId,
  animationsEnabled,
}: CanvasWiresLayerProps) {
  const selectActiveStates = React.useMemo(
    () => createCanvasWireActivitySelector(connections),
    [connections],
  );

  const activeStates = useIoTStore(useShallow(selectActiveStates));
  const isLiteTier = useIsLitePerformanceTier();
  const showParticles = animationsEnabled && !isLiteTier;

  const { wireItems, activeGeometries } = React.useMemo(() => {
    const wireItems: React.ReactNode[] = [];
    const activeGeometries: BezierWireGeometry[] = [];

    for (let index = 0; index < connections.length; index += 1) {
      const connection = connections[index];

      if (!connection) continue;

      const sourceRect = nodes[connection.sourceId];
      const targetRect = nodes[connection.targetId];

      if (!sourceRect || !targetRect) continue;

      const geometry = getCachedWireGeometry(sourceRect, targetRect);
      const isActive = activeStates[index] ?? false;

      wireItems.push(
        <CanvasWireItem
          key={connection.id}
          geometry={geometry}
          isActive={isActive}
          isHighlighted={
            selectedNodeId === connection.sourceId || selectedNodeId === connection.targetId
          }
        />,
      );

      if (showParticles && connection.pin && isActive) activeGeometries.push(geometry);
    }

    return { wireItems, activeGeometries };
  }, [connections, nodes, activeStates, selectedNodeId, showParticles]);

  if (connections.length === 0) return null;

  return (
    <>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        style={{ width: 1, height: 1, contain: "layout style" }}
      >
        {wireItems}
      </svg>

      {showParticles && <BatchedWireParticles geometries={activeGeometries} />}
    </>
  );
});
