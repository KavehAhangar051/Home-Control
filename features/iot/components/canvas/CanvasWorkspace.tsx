"use client";

import React from "react";
import type { IoTWorkspaceProps } from "@/features/iot/components/workspace/core/types";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import { filterVisibleBridgeGroups, isSegmentVisibleForBridgeUser } from "@/lib/authSessionBridge";
import MacroWorkspaceCard from "../workspace/components/MacroWorkspaceCard";
import { getCanvasNodeDomStyle } from "./canvasNodeDom";
import CanvasChromeBar from "./CanvasChromeBar";
import CanvasGroupNode from "./CanvasGroupNode";
import CanvasSegmentNode from "./CanvasSegmentNode";
import CanvasWiresLayer from "./CanvasWiresLayer";
import { canvasGroupNodeId, canvasMacroNodeId, canvasSegmentNodeId } from "./canvasGeometry";
import { type CanvasWorkspaceScope, useCanvasController } from "./useCanvasController";

export type CanvasWorkspaceProps = Omit<
  IoTWorkspaceProps,
  | "sensors"
  | "handleDragStart"
  | "handleDragOver"
  | "handleDragEnd"
  | "activeSegmentId"
  | "activeGroupId"
> & {
  workspaceScope?: CanvasWorkspaceScope;
};

const EMPTY_GROUP_SEGMENTS: Segment[] = [];

export default function CanvasWorkspace({
  workspaceScope = "home",
  groupsOrder,
  animationsEnabled = true,
  selectedGroupFilter = null,
  handleAddPlaceholder,
  handleRemoveGroup,
  handleRemoveSegment,
  handleTogglePin,
  handleSetPinState,
  handleUpdateSegmentMode,
  handleUpdateSegmentAutoOff,
  handleSetupPlaceholder,
  workspaceMacros = [],
  handleExecuteMacro,
}: CanvasWorkspaceProps) {
  const segments = useIoTStore((s) => s.segments);
  const compositeDevices = useIoTStore((s) => s.compositeDevices);
  const bridgeUser = useBridgeAuthUser();

  const visibleGroupsOrder = React.useMemo(
    () => filterVisibleBridgeGroups(bridgeUser, groupsOrder, segments, compositeDevices),
    [bridgeUser, groupsOrder, segments, compositeDevices],
  );

  const permittedSegments = React.useMemo(
    () =>
      segments.filter((seg) =>
        isSegmentVisibleForBridgeUser(bridgeUser, seg.id, resolveSegmentGroup(seg.group)),
      ),
    [bridgeUser, segments],
  );

  const {
    containerRef,
    worldPlaneRef,
    gridLayerRef,
    initialGridStyle,
    settings,
    updateSettings,
    nodes,
    viewport,
    selectedNodeId,
    isPanning,
    draggingNodeId,
    rotatingNodeId,
    segmentShapes,
    updateSegmentShape,
    resetSegmentShape,
    startNodeRotate,
    visibleGroups,
    visibleSegments,
    visibleMacros,
    segmentsByGroup,
    wireConnections,
    transientNodeGeometry,
    bringNodeToFront,
    startNodeDrag,
    startNodeResize,
    handleZoomBy,
    handleFitView,
    handleResetLayout,
    handleChangeSubMode,
    handleCanvasPointerDown,
    handleCanvasContextMenu,
  } = useCanvasController({
    workspaceScope,
    groupsOrder: visibleGroupsOrder,
    segments: permittedSegments,
    macros: workspaceMacros,
    selectedGroupFilter,
  });

  const handleZoomIn = React.useCallback(() => handleZoomBy(0.15), [handleZoomBy]);
  const handleZoomOut = React.useCallback(() => handleZoomBy(-0.15), [handleZoomBy]);

  const handleToggleSnap = React.useCallback(
    () => updateSettings({ snapToGrid: !settings.snapToGrid }),
    [settings.snapToGrid, updateSettings],
  );

  const handleToggleLock = React.useCallback(
    () => updateSettings({ isLocked: !settings.isLocked }),
    [settings.isLocked, updateSettings],
  );

  const handleToggleCompactView = React.useCallback(
    () => updateSettings({ compactView: !settings.compactView }),
    [settings.compactView, updateSettings],
  );

  return (
    <section
      ref={containerRef}
      dir="ltr"
      aria-label={
        workspaceScope === "workflows"
          ? "بوم گردش‌های کاری اتوماسیون (n8n)"
          : "شیت بوم بی‌نهایت گروه‌ها و قطعات"
      }
      onPointerDown={handleCanvasPointerDown}
      onContextMenu={handleCanvasContextMenu}
      onScroll={(e) => {
        if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0;

        if (e.currentTarget.scrollTop !== 0) e.currentTarget.scrollTop = 0;
      }}
      style={{
        touchAction: "none",
        overscrollBehavior: "none",
      }}
      className={`relative size-full min-h-0 flex-1 overflow-clip border-0 bg-bg-main ${
        isPanning ? "cursor-grabbing" : "cursor-default"
      }`}
    >
      {/* Small transform-based dot grid keeps a stable compositor hint; the text-bearing world plane does not */}
      <div
        ref={gridLayerRef}
        aria-hidden="true"
        className="pointer-events-none absolute z-0"
        style={initialGridStyle}
      />

      {/* Infinite Transformed World Plane */}
      <div
        ref={worldPlaneRef}
        style={{
          transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
          transformOrigin: "0 0",
        }}
        className="pointer-events-none absolute top-0 left-0 size-0 overflow-visible"
      >
        <CanvasWiresLayer
          connections={wireConnections}
          nodes={nodes}
          selectedNodeId={selectedNodeId}
          animationsEnabled={animationsEnabled}
          transientNodeGeometry={transientNodeGeometry}
        />

        {(settings.subMode === "graph" || settings.subMode === "groups") &&
          visibleGroups.map((groupName) => {
            const nodeId = canvasGroupNodeId(groupName);
            const rect = nodes[nodeId];

            if (!rect) return null;

            return (
              <div key={nodeId} className="pointer-events-auto">
                <CanvasGroupNode
                  nodeId={nodeId}
                  groupName={groupName}
                  groupSegments={segmentsByGroup.get(groupName) ?? EMPTY_GROUP_SEGMENTS}
                  rect={rect}
                  subMode={settings.subMode}
                  compactView={settings.compactView}
                  isSelected={selectedNodeId === nodeId}
                  isDragging={draggingNodeId === nodeId}
                  isLocked={settings.isLocked}
                  animationsEnabled={animationsEnabled}
                  onSelect={bringNodeToFront}
                  onStartDrag={startNodeDrag}
                  onStartResize={startNodeResize}
                  onAddPlaceholder={handleAddPlaceholder}
                  onDeleteGroup={handleRemoveGroup}
                  onRemoveSegment={handleRemoveSegment}
                  onTogglePin={handleTogglePin}
                  onSetPinState={handleSetPinState}
                  onUpdateSegmentMode={handleUpdateSegmentMode}
                  onUpdateSegmentAutoOff={handleUpdateSegmentAutoOff}
                  onSetupPlaceholder={handleSetupPlaceholder}
                  workspaceMacros={workspaceMacros}
                  handleExecuteMacro={handleExecuteMacro}
                />
              </div>
            );
          })}

        {(settings.subMode === "graph" || settings.subMode === "segments") &&
          visibleSegments.map((segment) => {
            const nodeId = canvasSegmentNodeId(segment.id);
            const rect = nodes[nodeId];

            if (!rect) return null;

            return (
              <div key={nodeId} className="pointer-events-auto">
                <CanvasSegmentNode
                  nodeId={nodeId}
                  segment={segment}
                  rect={rect}
                  isSelected={selectedNodeId === nodeId}
                  isDragging={
                    draggingNodeId === nodeId ||
                    (settings.subMode === "graph" &&
                      draggingNodeId === canvasGroupNodeId(resolveSegmentGroup(segment.group)))
                  }
                  isRotating={rotatingNodeId === nodeId}
                  isLocked={settings.isLocked}
                  showPort={settings.subMode === "graph"}
                  compactView={settings.compactView}
                  animationsEnabled={animationsEnabled}
                  shapeConfig={segmentShapes[nodeId]}
                  onSelect={bringNodeToFront}
                  onStartDrag={startNodeDrag}
                  onStartResize={startNodeResize}
                  onStartRotate={startNodeRotate}
                  onUpdateShapeConfig={updateSegmentShape}
                  onResetShapeConfig={resetSegmentShape}
                  onRemoveSegment={handleRemoveSegment}
                  onTogglePin={handleTogglePin}
                  onSetPinState={handleSetPinState}
                  onUpdateSegmentMode={handleUpdateSegmentMode}
                  onUpdateSegmentAutoOff={handleUpdateSegmentAutoOff}
                  onSetupPlaceholder={handleSetupPlaceholder}
                />
              </div>
            );
          })}

        {settings.subMode === "segments" &&
          visibleMacros.map((macro) => {
            const nodeId = canvasMacroNodeId(macro.id);
            const rect = nodes[nodeId];

            if (!rect) return null;

            return (
              <div
                key={nodeId}
                data-canvas-node="true"
                data-canvas-node-id={nodeId}
                data-canvas-node-x={rect.x}
                data-canvas-node-y={rect.y}
                data-canvas-node-width={rect.width}
                data-canvas-node-height={rect.height}
                data-canvas-node-active={selectedNodeId === nodeId ? "true" : "false"}
                dir="rtl"
                onPointerDown={(event) => {
                  event.stopPropagation();

                  if (event.button !== 2) bringNodeToFront(nodeId);
                }}
                style={getCanvasNodeDomStyle(rect)}
                className="pointer-events-auto absolute top-0 left-0 select-none"
              >
                <MacroWorkspaceCard macro={macro} onExecute={handleExecuteMacro} />
              </div>
            );
          })}
      </div>

      {/* Bottom / Footer Chrome Controls */}
      <CanvasChromeBar
        workspaceScope={workspaceScope}
        subMode={settings.subMode}
        zoom={viewport.zoom}
        snapToGrid={settings.snapToGrid}
        isLocked={settings.isLocked}
        compactView={settings.compactView}
        onChangeSubMode={handleChangeSubMode}
        onToggleCompactView={handleToggleCompactView}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onFitView={handleFitView}
        onToggleSnap={handleToggleSnap}
        onToggleLock={handleToggleLock}
        onResetLayout={handleResetLayout}
      />
    </section>
  );
}
