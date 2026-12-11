"use client";

import React from "react";
import { useShallow } from "zustand/react/shallow";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import BatchedWireParticles from "./BatchedWireParticles";
import { buildBezierWireGeometry, type BezierWireGeometry } from "./canvasGeometry";
import { createCanvasActiveWireGeometrySelector } from "./canvasStoreSelectors";
import type { CanvasNodeRect, CanvasWireConnection } from "./canvasTypes";
import type { CanvasTransientNodeGeometryStore } from "./canvasTransientNodeGeometry";

interface CanvasWiresLayerProps {
  connections: CanvasWireConnection[];
  nodes: Record<string, CanvasNodeRect>;
  selectedNodeId: string | null;
  animationsEnabled: boolean;
  transientNodeGeometry: CanvasTransientNodeGeometryStore;
}

interface CanvasWireItemProps {
  connection: CanvasWireConnection;
  geometry: BezierWireGeometry;
  isHighlighted: boolean;
}

interface CanvasActiveWireParticlesProps {
  connections: CanvasWireConnection[];
  nodes: Record<string, CanvasNodeRect>;
  transientRects: ReadonlyMap<string, CanvasNodeRect>;
  transientVersion: number;
}

interface CachedWireGeometry {
  sourceX: number;
  sourceY: number;
  sourceWidth: number;
  sourceHeight: number;
  targetX: number;
  targetY: number;
  targetWidth: number;
  targetHeight: number;
  geometry: BezierWireGeometry;
}

const wireGeometryCache = new WeakMap<
  CanvasNodeRect,
  WeakMap<CanvasNodeRect, CachedWireGeometry>
>();

function getCachedWireGeometry(
  sourceRect: CanvasNodeRect,
  targetRect: CanvasNodeRect,
): BezierWireGeometry {
  let byTarget = wireGeometryCache.get(sourceRect);

  if (!byTarget) {
    byTarget = new WeakMap<CanvasNodeRect, CachedWireGeometry>();
    wireGeometryCache.set(sourceRect, byTarget);
  }

  const cached = byTarget.get(targetRect);

  if (
    cached &&
    cached.sourceX === sourceRect.x &&
    cached.sourceY === sourceRect.y &&
    cached.sourceWidth === sourceRect.width &&
    cached.sourceHeight === sourceRect.height &&
    cached.targetX === targetRect.x &&
    cached.targetY === targetRect.y &&
    cached.targetWidth === targetRect.width &&
    cached.targetHeight === targetRect.height
  ) {
    return cached.geometry;
  }

  const geometry = buildBezierWireGeometry(sourceRect, targetRect);

  if (cached) {
    cached.sourceX = sourceRect.x;
    cached.sourceY = sourceRect.y;
    cached.sourceWidth = sourceRect.width;
    cached.sourceHeight = sourceRect.height;
    cached.targetX = targetRect.x;
    cached.targetY = targetRect.y;
    cached.targetWidth = targetRect.width;
    cached.targetHeight = targetRect.height;
    cached.geometry = geometry;
  } else {
    byTarget.set(targetRect, {
      sourceX: sourceRect.x,
      sourceY: sourceRect.y,
      sourceWidth: sourceRect.width,
      sourceHeight: sourceRect.height,
      targetX: targetRect.x,
      targetY: targetRect.y,
      targetWidth: targetRect.width,
      targetHeight: targetRect.height,
      geometry,
    });
  }

  return geometry;
}

function resolveWireNodeRect(
  nodes: Record<string, CanvasNodeRect>,
  transientRects: ReadonlyMap<string, CanvasNodeRect>,
  nodeId: string,
): CanvasNodeRect | undefined {
  return transientRects.get(nodeId) ?? nodes[nodeId];
}

function createActiveWireGeometrySelector(
  connections: readonly CanvasWireConnection[],
  nodes: Record<string, CanvasNodeRect>,
  transientRects: ReadonlyMap<string, CanvasNodeRect>,
) {
  const entries: Array<{ pin: string; geometry: BezierWireGeometry }> = [];

  for (const connection of connections) {
    if (!connection.pin) continue;

    const sourceRect = resolveWireNodeRect(nodes, transientRects, connection.sourceId);
    const targetRect = resolveWireNodeRect(nodes, transientRects, connection.targetId);

    if (!sourceRect || !targetRect) continue;

    entries.push({
      pin: connection.pin,
      geometry: getCachedWireGeometry(sourceRect, targetRect),
    });
  }

  return createCanvasActiveWireGeometrySelector(entries);
}

/**
 * Each wire subscribes only to its own GPIO state. A single pin transition updates
 * its own visual path instead of invalidating every sibling wire in the SVG layer.
 */
const CanvasWireItem = React.memo(function CanvasWireItem({
  connection,
  geometry,
  isHighlighted,
}: CanvasWireItemProps) {
  const isActive = useIoTStore((state) =>
    connection.pin ? Boolean(state.pinsState[connection.pin]) : false,
  );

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

/** Stable SVG subtree: it changes only when wire geometry or node selection changes. */
const CanvasWirePaths = React.memo(function CanvasWirePaths({
  connections,
  nodes,
  selectedNodeId,
  transientRects,
  transientVersion,
}: Omit<CanvasWiresLayerProps, "animationsEnabled" | "transientNodeGeometry"> & {
  transientRects: ReadonlyMap<string, CanvasNodeRect>;
  transientVersion: number;
}) {
  if (connections.length === 0) return null;

  const wireItems: React.ReactNode[] = [];

  for (const connection of connections) {
    const sourceRect = resolveWireNodeRect(nodes, transientRects, connection.sourceId);
    const targetRect = resolveWireNodeRect(nodes, transientRects, connection.targetId);

    if (!sourceRect || !targetRect) continue;

    const geometry = getCachedWireGeometry(sourceRect, targetRect);

    wireItems.push(
      <CanvasWireItem
        key={connection.id}
        connection={connection}
        geometry={geometry}
        isHighlighted={
          selectedNodeId === connection.sourceId || selectedNodeId === connection.targetId
        }
      />,
    );
  }

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 overflow-visible"
      style={{ width: 1, height: 1, contain: "layout style" }}
    >
      {wireItems}
    </svg>
  );
});

/** Particle updates cannot force the stable SVG path list to be rebuilt. */
const CanvasActiveWireParticles = React.memo(function CanvasActiveWireParticles({
  connections,
  nodes,
  transientRects,
  transientVersion,
}: CanvasActiveWireParticlesProps) {
  const selectActiveGeometries = React.useMemo(
    () => createActiveWireGeometrySelector(connections, nodes, transientRects),
    [connections, nodes, transientRects, transientVersion],
  );

  const activeGeometries = useIoTStore(useShallow(selectActiveGeometries));

  if (activeGeometries.length === 0) return null;

  return <BatchedWireParticles geometries={activeGeometries} />;
});

export default React.memo(function CanvasWiresLayer({
  connections,
  nodes,
  selectedNodeId,
  animationsEnabled,
  transientNodeGeometry,
}: CanvasWiresLayerProps) {
  const isLiteTier = useIsLitePerformanceTier();

  const transientVersion = React.useSyncExternalStore(
    transientNodeGeometry.subscribe,
    transientNodeGeometry.getVersion,
    transientNodeGeometry.getServerVersion,
  );

  const transientRects = transientNodeGeometry.getRects();
  const showParticles = animationsEnabled && !isLiteTier;

  if (connections.length === 0) return null;

  return (
    <>
      <CanvasWirePaths
        connections={connections}
        nodes={nodes}
        selectedNodeId={selectedNodeId}
        transientRects={transientRects}
        transientVersion={transientVersion}
      />

      {showParticles && (
        <CanvasActiveWireParticles
          connections={connections}
          nodes={nodes}
          transientRects={transientRects}
          transientVersion={transientVersion}
        />
      )}
    </>
  );
});
