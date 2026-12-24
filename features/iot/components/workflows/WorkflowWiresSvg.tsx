"use client";

import React from "react";
import { CompositedBezierParticle } from "@/components/motion/composited-bezier-particle";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import type { WorkflowTransientGeometryStore } from "./workflowTransientGeometry";
import { WorkflowDraftWire, WorkflowEdgeItem } from "./WorkflowEdgeItem";
import { buildWorkflowBezierPath, getNodeInputCount, getPortAnchor } from "./workflowEngine";
import type { Segment } from "@/features/iot/hooks/store/types";
import {
  getWorkflowEdgeGradientId,
  resolveWorkflowNodeSignalColor,
  WORKFLOW_SIGNAL_COLORS,
} from "./workflowEdgeColors";
import type { WorkflowEdge, WorkflowNode } from "./workflowTypes";

type WorkflowBezierGeometry = ReturnType<typeof buildWorkflowBezierPath>;

interface WorkflowWiresSvgProps {
  nodes: WorkflowNode[];
  segments: Segment[];
  selectedNodeId: string | null;
  edges: WorkflowEdge[];
  activeEdgeIds: Set<string>;
  selectedEdgeId: string | null;
  transientGeometry: WorkflowTransientGeometryStore;
  animationsEnabled: boolean;
  onSelectEdge: (edgeId: string | null) => void;
  onDeleteEdge: (edgeId: string) => void;
}

interface WorkflowEdgeItemsProps {
  edges: WorkflowEdge[];
  geometryByEdgeId: Map<string, WorkflowBezierGeometry>;
  nodeColorsById: ReadonlyMap<string, string>;
  selectedNodeId: string | null;
  activeEdgeIds: Set<string>;
  selectedEdgeId: string | null;
  animationsEnabled: boolean;
  onSelectEdge: (edgeId: string | null) => void;
  onDeleteEdge: (edgeId: string) => void;
  onHoverEdge: (edgeId: string | null) => void;
}

const WorkflowEdgeItems = React.memo(function WorkflowEdgeItems({
  edges,
  geometryByEdgeId,
  nodeColorsById,
  selectedNodeId,
  activeEdgeIds,
  selectedEdgeId,
  animationsEnabled,
  onSelectEdge,
  onDeleteEdge,
  onHoverEdge,
}: WorkflowEdgeItemsProps) {
  return edges.map((edge, index) => {
    const geometry = geometryByEdgeId.get(edge.id);

    if (!geometry) return null;

    return (
      <WorkflowEdgeItem
        key={edge.id}
        edge={edge}
        geometry={geometry}
        gradientId={getWorkflowEdgeGradientId(index)}
        sourceColor={nodeColorsById.get(edge.sourceId) ?? WORKFLOW_SIGNAL_COLORS.unknown}
        targetColor={nodeColorsById.get(edge.targetId) ?? WORKFLOW_SIGNAL_COLORS.unknown}
        isRelatedToSelection={Boolean(
          selectedNodeId && (edge.sourceId === selectedNodeId || edge.targetId === selectedNodeId),
        )}
        isDimmedBySelection={Boolean(
          selectedNodeId && edge.sourceId !== selectedNodeId && edge.targetId !== selectedNodeId,
        )}
        isActive={activeEdgeIds.has(edge.id)}
        isSelected={selectedEdgeId === edge.id}
        animationsEnabled={animationsEnabled}
        onSelectEdge={onSelectEdge}
        onDeleteEdge={onDeleteEdge}
        onHoverEdge={onHoverEdge}
      />
    );
  });
});

interface WorkflowSignalParticlesProps {
  edges: WorkflowEdge[];
  geometryByEdgeId: Map<string, WorkflowBezierGeometry>;
  activeEdgeIds: Set<string>;
  hoveredEdgeId: string | null;
}

const WorkflowSignalParticles = React.memo(function WorkflowSignalParticles({
  edges,
  geometryByEdgeId,
  activeEdgeIds,
  hoveredEdgeId,
}: WorkflowSignalParticlesProps) {
  return edges.map((edge) => {
    if (!activeEdgeIds.has(edge.id) || hoveredEdgeId === edge.id) return null;

    const curve = geometryByEdgeId.get(edge.id);

    if (!curve) return null;

    return (
      <React.Fragment key={`${edge.id}-particles`}>
        <CompositedBezierParticle
          curve={curve}
          durationMs={1250}
          className="flex size-3.5 items-center justify-center rounded-full bg-success/30"
        >
          <span className="size-1.5 rounded-full bg-success" />
        </CompositedBezierParticle>
        <CompositedBezierParticle
          curve={curve}
          durationMs={1250}
          delayMs={-625}
          className="flex size-3.5 items-center justify-center rounded-full bg-success/30"
        >
          <span className="size-1.5 rounded-full bg-success" />
        </CompositedBezierParticle>
      </React.Fragment>
    );
  });
});

/**
 * Subscribes only to transient pointer wire draft updates so edge rails and node cards stay idle
 * during 60-240Hz connection dragging.
 */
const WorkflowDraftWireLayer = React.memo(function WorkflowDraftWireLayer({
  nodeMap,
  transientGeometry,
}: {
  nodeMap: ReadonlyMap<string, WorkflowNode>;
  transientGeometry: WorkflowTransientGeometryStore;
}) {
  const draftVersion = React.useSyncExternalStore(
    transientGeometry.subscribeDraft,
    transientGeometry.getDraftVersion,
    transientGeometry.getServerVersion,
  );

  void draftVersion;
  const connectingDraft = transientGeometry.getDraft();
  const draftSource = connectingDraft ? nodeMap.get(connectingDraft.sourceId) : undefined;
  const draftAnchor = draftSource ? getPortAnchor(draftSource, "out") : null;

  if (!draftAnchor || !connectingDraft) return null;

  const draftGeometry = buildWorkflowBezierPath(
    draftAnchor.x,
    draftAnchor.y,
    connectingDraft.pointerWorldX,
    connectingDraft.pointerWorldY,
  );

  return (
    <WorkflowDraftWire
      draftAnchor={draftAnchor}
      connectingDraft={connectingDraft}
      geometry={draftGeometry}
    />
  );
});

/**
 * Renders interactive workflow Bezier wires with compositor-friendly signal particle animations.
 * Stable edge and particle layers are isolated from pointer-rate drag and draft wire updates.
 */
export default React.memo(function WorkflowWiresSvg({
  nodes,
  segments,
  selectedNodeId,
  edges,
  activeEdgeIds,
  selectedEdgeId,
  transientGeometry,
  animationsEnabled,
  onSelectEdge,
  onDeleteEdge,
}: WorkflowWiresSvgProps) {
  const isLiteTier = useIsLitePerformanceTier();
  const [hoveredEdgeId, setHoveredEdgeId] = React.useState<string | null>(null);

  const transientNodesVersion = React.useSyncExternalStore(
    transientGeometry.subscribeNodes,
    transientGeometry.getNodesVersion,
    transientGeometry.getServerVersion,
  );

  const nodeMap = React.useMemo(() => {
    void transientNodesVersion;
    const transientRects = transientGeometry.getRects();
    const map = new Map<string, WorkflowNode>();

    for (const node of nodes) {
      const override = transientRects.get(node.id);
      map.set(node.id, override ? { ...node, ...override } : node);
    }

    return map;
  }, [nodes, transientGeometry, transientNodesVersion]);

  const nodeColorsById = React.useMemo(() => {
    const colors = new Map<string, string>();

    for (const node of nodes) {
      colors.set(node.id, resolveWorkflowNodeSignalColor(node, segments));
    }

    return colors;
  }, [nodes, segments]);

  const geometryByEdgeId = React.useMemo(() => {
    const countsByTarget = new Map<string, number>();
    const geometryMap = new Map<string, WorkflowBezierGeometry>();

    for (const edge of edges) {
      const fallbackPortIndex = countsByTarget.get(edge.targetId) ?? 0;
      countsByTarget.set(edge.targetId, fallbackPortIndex + 1);

      const source = nodeMap.get(edge.sourceId);
      const target = nodeMap.get(edge.targetId);

      if (!source || !target) continue;

      const start = getPortAnchor(source, "out");

      const end = getPortAnchor(
        target,
        "in",
        edge.targetPortIndex ?? fallbackPortIndex,
        getNodeInputCount(target),
      );

      geometryMap.set(edge.id, buildWorkflowBezierPath(start.x, start.y, end.x, end.y));
    }

    return geometryMap;
  }, [edges, nodeMap]);

  const showParticles = animationsEnabled && !isLiteTier;

  return (
    <>
      <svg
        aria-label="اتصالات گردش کار"
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        style={{ width: 1, height: 1 }}
      >
        <defs>
          {edges.map((edge, index) => {
            const geometry = geometryByEdgeId.get(edge.id);

            if (!geometry) return null;

            return (
              <linearGradient
                key={edge.id}
                id={getWorkflowEdgeGradientId(index)}
                gradientUnits="userSpaceOnUse"
                x1={geometry.startX}
                y1={geometry.startY}
                x2={geometry.endX}
                y2={geometry.endY}
              >
                <stop
                  offset="0%"
                  stopColor={nodeColorsById.get(edge.sourceId) ?? WORKFLOW_SIGNAL_COLORS.unknown}
                />
                <stop
                  offset="100%"
                  stopColor={nodeColorsById.get(edge.targetId) ?? WORKFLOW_SIGNAL_COLORS.unknown}
                />
              </linearGradient>
            );
          })}
        </defs>
        <WorkflowEdgeItems
          edges={edges}
          geometryByEdgeId={geometryByEdgeId}
          nodeColorsById={nodeColorsById}
          selectedNodeId={selectedNodeId}
          activeEdgeIds={activeEdgeIds}
          selectedEdgeId={selectedEdgeId}
          animationsEnabled={animationsEnabled}
          onSelectEdge={onSelectEdge}
          onDeleteEdge={onDeleteEdge}
          onHoverEdge={setHoveredEdgeId}
        />

        <WorkflowDraftWireLayer nodeMap={nodeMap} transientGeometry={transientGeometry} />
      </svg>

      {showParticles && (
        <div
          aria-hidden="true"
          style={{ contain: "layout style" }}
          className="pointer-events-none absolute top-0 left-0 size-0 overflow-visible"
        >
          <WorkflowSignalParticles
            edges={edges}
            geometryByEdgeId={geometryByEdgeId}
            activeEdgeIds={activeEdgeIds}
            hoveredEdgeId={hoveredEdgeId}
          />
        </div>
      )}
    </>
  );
});
