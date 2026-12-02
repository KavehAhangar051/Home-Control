"use client";

import React from "react";
import { useShallow } from "zustand/react/shallow";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { CompositedBezierParticle } from "@/components/motion/composited-bezier-particle";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import { buildBezierWireGeometry, type BezierWireGeometry } from "./canvasGeometry";
import type { CanvasNodeRect, CanvasWireConnection } from "./canvasTypes";

interface CanvasWiresLayerProps {
  connections: CanvasWireConnection[];
  nodes: Record<string, CanvasNodeRect>;
  selectedNodeId: string | null;
  animationsEnabled: boolean;
}

interface CanvasWireItemProps {
  sourceRect: CanvasNodeRect | undefined;
  targetRect: CanvasNodeRect | undefined;
  isHighlighted: boolean;
  isActive: boolean;
  geometry: BezierWireGeometry | undefined;
}

interface CanvasWireParticlesItemProps {
  sourceRect: CanvasNodeRect | undefined;
  targetRect: CanvasNodeRect | undefined;
  geometry: BezierWireGeometry | undefined;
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
  sourceRect,
  targetRect,
  isHighlighted,
  isActive,
  geometry,
}: CanvasWireItemProps) {
  if (!sourceRect || !targetRect || !geometry) return null;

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

const CanvasWireSignalParticle = React.memo(function CanvasWireSignalParticle({
  sourceRect,
  targetRect,
  geometry,
}: CanvasWireParticlesItemProps) {
  if (!sourceRect || !targetRect || !geometry) return null;

  return (
    <>
      <CompositedBezierParticle
        curve={geometry}
        durationMs={1300}
        className="flex size-3.5 items-center justify-center rounded-full bg-accent3/30"
      >
        <span className="size-1.5 rounded-full bg-accent3" />
      </CompositedBezierParticle>
      <CompositedBezierParticle
        curve={geometry}
        durationMs={1300}
        delayMs={-650}
        className="flex size-3.5 items-center justify-center rounded-full bg-accent3/30"
      >
        <span className="size-1.5 rounded-full bg-accent3" />
      </CompositedBezierParticle>
    </>
  );
});

export default React.memo(function CanvasWiresLayer({
  connections,
  nodes,
  selectedNodeId,
  animationsEnabled,
}: CanvasWiresLayerProps) {
  const activeStates = useIoTStore(
    useShallow(
      React.useCallback(
        (state) =>
          connections.map((connection) =>
            connection.pin ? Boolean(state.pinsState[connection.pin]) : false,
          ),
        [connections],
      ),
    ),
  );

  const isLiteTier = useIsLitePerformanceTier();

  const showParticles = animationsEnabled && !isLiteTier;

  const wireGeometryById = React.useMemo(() => {
    const geometryById = new Map<string, BezierWireGeometry>();

    for (const connection of connections) {
      const sourceRect = nodes[connection.sourceId];
      const targetRect = nodes[connection.targetId];

      if (sourceRect && targetRect) {
        geometryById.set(connection.id, getCachedWireGeometry(sourceRect, targetRect));
      }
    }

    return geometryById;
  }, [connections, nodes]);

  const { wireItems, particleItems } = React.useMemo(() => {
    const wireItems: React.ReactNode[] = [];
    const particleItems: React.ReactNode[] = [];

    for (let index = 0; index < connections.length; index += 1) {
      const connection = connections[index];

      if (!connection) continue;

      const sourceRect = nodes[connection.sourceId];
      const targetRect = nodes[connection.targetId];
      const geometry = wireGeometryById.get(connection.id);

      wireItems.push(
        <CanvasWireItem
          key={connection.id}
          sourceRect={sourceRect}
          targetRect={targetRect}
          geometry={geometry}
          isActive={activeStates[index] ?? false}
          isHighlighted={
            selectedNodeId === connection.sourceId || selectedNodeId === connection.targetId
          }
        />,
      );

      if (
        showParticles &&
        connection.pin &&
        activeStates[index] &&
        sourceRect &&
        targetRect &&
        geometry
      ) {
        particleItems.push(
          <CanvasWireSignalParticle
            key={connection.id}
            sourceRect={sourceRect}
            targetRect={targetRect}
            geometry={geometry}
          />,
        );
      }
    }

    return { wireItems, particleItems };
  }, [connections, nodes, wireGeometryById, activeStates, selectedNodeId, showParticles]);

  if (connections.length === 0) return null;

  return (
    <>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        style={{ width: 1, height: 1 }}
      >
        {wireItems}
      </svg>

      {showParticles && (
        <div
          aria-hidden="true"
          style={{ contain: "layout style" }}
          className="pointer-events-none absolute top-0 left-0 size-0 overflow-visible"
        >
          {particleItems}
        </div>
      )}
    </>
  );
});
