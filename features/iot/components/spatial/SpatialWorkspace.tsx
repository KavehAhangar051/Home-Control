"use client";

/**
 * @file features/iot/components/spatial/SpatialWorkspace.tsx
 * @description Root 3D Spatial View workspace component.
 * Mounts the pure Three.js WebGL scene (`SpatialSceneEngine`) alongside a synchronized
 * CSS3D React overlay rendering real Dashboard Segment and Group cards on volumetric
 * 3D floor-grounded blocks (`Z = 0`), with graceful WebGL fallback and full GPU cleanup.
 */

import DualSpatialCanvas from "@/components/spatial/DualSpatialCanvas";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Box, FilterX } from "@/components/ui/dashboard-direct-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { IoTWorkspaceProps } from "@/features/iot/components/workspace/core/types";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import { filterVisibleBridgeGroups, isSegmentVisibleForBridgeUser } from "@/lib/authSessionBridge";
import { endPerfumeMark, startPerfumeMark } from "@/lib/perfumeMonitor";
import SpatialChromeBar from "./SpatialChromeBar";
import SpatialModelViewer from "./SpatialModelViewer";
import { SpatialGroupHtmlCard, SpatialSegmentHtmlCard } from "./SpatialNodeHtml";
import SpatialWebGLFallback, { type SpatialWebGLFailureReason } from "./SpatialWebGLFallback";
import { spatialGroupNodeId, spatialSegmentNodeId } from "./spatialGeometry";
import { detectWebGLSupport, SpatialSceneEngine } from "./spatialSceneEngine";
import type { SpatialNavMode } from "./spatialTypes";
import { useSpatialController } from "./useSpatialController";

const EMPTY_GROUP_SEGMENTS: Segment[] = [];

export type SpatialWorkspaceProps = Omit<
  IoTWorkspaceProps,
  | "sensors"
  | "handleDragStart"
  | "handleDragOver"
  | "handleDragEnd"
  | "activeSegmentId"
  | "activeGroupId"
>;

export default function SpatialWorkspace({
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
}: SpatialWorkspaceProps) {
  const {
    segments,
    compositeDevices,
    isDark,
    accent3,
    accent4,
    darkBlackness,
    lightWhiteness,
    lowDataMode,
    isPageVisible,
    setWorkspaceDisplayMode,
    setSelectedGroupFilter,
  } = useIoTStore(
    useShallow((s) => ({
      segments: s.segments,
      compositeDevices: s.compositeDevices,
      isDark: s.isDark,
      accent3: s.accent3,
      accent4: s.accent4,
      darkBlackness: s.darkBlackness,
      lightWhiteness: s.lightWhiteness,
      lowDataMode: s.lowDataMode,
      isPageVisible: s.isPageVisible,
      setWorkspaceDisplayMode: s.setWorkspaceDisplayMode,
      setSelectedGroupFilter: s.setSelectedGroupFilter,
    })),
  );

  const bridgeUser = useBridgeAuthUser();
  const reducedMotion = useDashboardReducedMotion();

  const visibleGroupsOrder = useMemo(
    () => filterVisibleBridgeGroups(bridgeUser, groupsOrder, segments, compositeDevices),
    [bridgeUser, groupsOrder, segments, compositeDevices],
  );

  const permittedSegments = useMemo(
    () =>
      segments.filter((seg) =>
        isSegmentVisibleForBridgeUser(bridgeUser, seg.id, resolveSegmentGroup(seg.group)),
      ),
    [bridgeUser, segments],
  );

  const interactionRef = useRef<HTMLElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const css3dViewportRef = useRef<HTMLDivElement | null>(null);
  const css3dCameraRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SpatialSceneEngine | null>(null);
  const pendingElementsRef = useRef(new Map<string, HTMLDivElement>());
  const pendingActiveRef = useRef(new Map<string, boolean>());

  const [webglFailure, setWebglFailure] = useState<SpatialWebGLFailureReason | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [isModelViewerOpen, setIsModelViewerOpen] = useState(false);
  const handleCloseModelViewer = useCallback(() => setIsModelViewerOpen(false), []);

  const {
    settings,
    updateSettings,
    nodes,
    selectedNodeId,
    draggingNodeId,
    resizingNodeId,
    visibleGroups,
    visibleSegments,
    segmentsByGroup,
    visibleNodeIds,
    resolveInitialCamera,
    handleCameraCommit,
    handleSelectNode,
    startNodeDrag,
    startNodeResize,
    handleFitView,
    handleTopView,
    handleResetCamera,
    handleZoomIn,
    handleZoomOut,
    handleChangeSubMode,
    handleResetLayout,
  } = useSpatialController({
    groupsOrder: visibleGroupsOrder,
    segments: permittedSegments,
    selectedGroupFilter,
    engineRef,
  });

  // A read-only top-down overview uses the same permitted, visible layout as the 3D scene.
  // It is intentionally independent of the interactive Three.js camera and controls.
  const overviewNodes = useMemo(() => {
    const activeSegments = new Map(
      visibleSegments.map((segment) => [spatialSegmentNodeId(segment.id), Boolean(segment.state)]),
    );

    return visibleNodeIds.flatMap((id, index) => {
      const transform = nodes[id];

      if (!transform) return [];

      const active = id.startsWith("group:")
        ? (segmentsByGroup.get(id.slice(6)) ?? EMPTY_GROUP_SEGMENTS).some(
            (segment) => segment.state,
          )
        : (activeSegments.get(id) ?? false);

      return [
        {
          id,
          x: 0.5 + transform.x / 40,
          y: 0.5 + transform.y / 40,
          radius: Math.max(0.04, Math.min(0.18, Math.max(transform.width, transform.height) / 40)),
          intensity: active ? 0.95 : 0.24,
          r: 1,
          g: active ? 0.65 : 0.7,
          b: active ? 0.25 : 0.85,
          phase: (index % 16) / 16,
        },
      ];
    });
  }, [nodes, visibleNodeIds, visibleSegments, segmentsByGroup]);

  // Stable refs so engine lifecycle mount effect never tears down the WebGL context on prop updates
  const callbacksRef = useRef({
    onCameraCommit: handleCameraCommit,
    onSelectNode: handleSelectNode,
  });

  callbacksRef.current.onCameraCommit = handleCameraCommit;
  callbacksRef.current.onSelectNode = handleSelectNode;

  const initContextRef = useRef({
    resolveInitialCamera,
    subMode: settings.subMode,
    navMode: settings.navMode,
    isDark,
    animationsEnabled,
    lowDataMode,
    nodes,
    visibleNodeIds,
  });

  initContextRef.current = {
    resolveInitialCamera,
    subMode: settings.subMode,
    navMode: settings.navMode,
    isDark,
    animationsEnabled,
    lowDataMode,
    nodes,
    visibleNodeIds,
  };

  // Mount Three.js WebGL engine once (or on explicit retry) and dispose cleanly on unmount
  useEffect(() => {
    // Reference retryNonce so clicking Retry re-initializes the engine cleanly
    if (retryNonce < 0) return;

    const capability = detectWebGLSupport();

    if (!capability.supported) {
      setWebglFailure("unsupported");

      return;
    }

    const canvasMountEl = canvasMountRef.current;
    const interactionEl = interactionRef.current;
    const css3dViewportEl = css3dViewportRef.current;
    const css3dCameraEl = css3dCameraRef.current;

    if (!canvasMountEl || !interactionEl || !css3dViewportEl || !css3dCameraEl) return;

    const rect = canvasMountEl.getBoundingClientRect();
    const initialAspect = rect.height > 0 ? rect.width / rect.height : 1.5;
    const ctx = initContextRef.current;

    let engine: SpatialSceneEngine;

    startPerfumeMark("dashboard_spatial_init");

    try {
      engine = new SpatialSceneEngine({
        canvasMountEl,
        interactionEl,
        css3dViewportEl,
        css3dCameraEl,
        initialCamera: ctx.resolveInitialCamera(ctx.subMode, initialAspect),
        isDark: ctx.isDark,
        animationsEnabled: ctx.animationsEnabled,
        lowDataMode: ctx.lowDataMode,
        navMode: ctx.navMode,
        callbacks: {
          onCameraCommit: (cam) => callbacksRef.current.onCameraCommit(cam),
          onSelectNode: (id) => callbacksRef.current.onSelectNode(id),
          onContextLost: () => setWebglFailure("context-lost"),
          onContextRestored: () => setWebglFailure(null),
        },
      });
    } catch {
      endPerfumeMark("dashboard_spatial_init");
      setWebglFailure("init-error");

      return;
    }

    setWebglFailure(null);
    engineRef.current = engine;

    // Replay any CSS3D element refs and active pin states registered before engine init finished
    for (const [id, el] of pendingElementsRef.current.entries()) {
      engine.registerNodeElement(id, el);
    }

    for (const [id, isActive] of pendingActiveRef.current.entries()) {
      engine.setNodeActiveState(id, isActive);
    }

    engine.syncNodes(ctx.nodes, ctx.visibleNodeIds);
    endPerfumeMark("dashboard_spatial_init");

    return () => {
      engineRef.current = null;
      engine.dispose();
    };
  }, [retryNonce]);

  // Sync nodes & visibility into 3D scene
  useEffect(() => {
    engineRef.current?.syncNodes(nodes, visibleNodeIds);
  }, [nodes, visibleNodeIds]);

  // Sync selection & dragging highlight state
  useEffect(() => {
    engineRef.current?.setSelectionAndDrag(selectedNodeId, draggingNodeId);
  }, [selectedNodeId, draggingNodeId]);

  // Sync drag navigation mode (Orbit vs Pan)
  useEffect(() => {
    engineRef.current?.setNavMode(settings.navMode);
  }, [settings.navMode]);

  // Sync runtime preferences & tab visibility
  useEffect(() => {
    engineRef.current?.setRuntimePreferences({
      animationsEnabled,
      lowDataMode,
      isPageVisible,
    });
  }, [animationsEnabled, lowDataMode, isPageVisible]);

  const themeSignature = `${isDark}:${accent3}:${accent4}:${darkBlackness}:${lightWhiteness}`;

  // Sync live Dashboard theme tokens (wait one frame so CSS variables have updated on <html>)
  useEffect(() => {
    if (!themeSignature) return;

    const rafId = requestAnimationFrame(() => {
      engineRef.current?.syncTheme(isDark);
    });

    return () => cancelAnimationFrame(rafId);
  }, [isDark, themeSignature]);

  const registerNodeElement = useCallback((nodeId: string, el: HTMLDivElement | null) => {
    if (el) {
      pendingElementsRef.current.set(nodeId, el);
    } else {
      pendingElementsRef.current.delete(nodeId);
    }

    engineRef.current?.registerNodeElement(nodeId, el);
  }, []);

  const handleNodeActiveChange = useCallback((nodeId: string, isActive: boolean) => {
    pendingActiveRef.current.set(nodeId, isActive);
    engineRef.current?.setNodeActiveState(nodeId, isActive);
  }, []);

  const handleNodeTogglePulse = useCallback((nodeId: string) => {
    engineRef.current?.triggerNodePressPulse(nodeId);
  }, []);

  const handleToggleSnap = useCallback(
    () => updateSettings({ snapToGrid: !settings.snapToGrid }),
    [settings.snapToGrid, updateSettings],
  );

  const handleToggleLock = useCallback(
    () => updateSettings({ isLocked: !settings.isLocked }),
    [settings.isLocked, updateSettings],
  );

  const handleChangeNavMode = useCallback(
    (navMode: SpatialNavMode) => updateSettings({ navMode }),
    [updateSettings],
  );

  const handleRetryWebGL = useCallback(() => {
    setWebglFailure(null);
    setRetryNonce((prev) => prev + 1);
  }, []);

  if (webglFailure) {
    return (
      <SpatialWebGLFallback
        reason={webglFailure}
        onRetry={handleRetryWebGL}
        onSwitchMode={setWorkspaceDisplayMode}
      />
    );
  }

  return (
    <section
      ref={interactionRef}
      dir="ltr"
      aria-label="فضای سه‌بعدی تعاملی قطعات و گروه‌ها"
      onContextMenu={(e) => e.preventDefault()}
      style={{
        touchAction: "none",
        overscrollBehavior: "none",
      }}
      className="relative size-full min-h-0 flex-1 overflow-clip border-0 bg-bg-main"
    >
      <button
        type="button"
        onClick={() => setIsModelViewerOpen(true)}
        aria-label="بارگذاری و نمایش مدل سه‌بعدی GLB"
        className="absolute right-3 top-3 z-30 inline-flex min-h-10 items-center gap-2 rounded-xl border border-border-color bg-card-bg-solid px-3 text-xs font-semibold text-text-primary shadow-md transition-colors hover:border-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
      >
        <Box className="size-4" aria-hidden="true" />
        <span>مدل سه‌بعدی خانه</span>
      </button>
      {isModelViewerOpen && <SpatialModelViewer onClose={handleCloseModelViewer} />}

      {/* Dedicated WebGL Canvas Mount Container (isolated from React children) */}
      <div ref={canvasMountRef} className="absolute inset-0 z-0 size-full overflow-hidden" />

      {/* Non-interactive status overview; the 3D scene remains the authoritative workspace. */}
      <div
        dir="rtl"
        className="pointer-events-none absolute start-3 top-3 z-20 overflow-hidden rounded-xl border border-border-color bg-card-bg-solid shadow-sm"
      >
        <p className="px-2 py-1 text-nano text-text-secondary">نمای کلی وضعیت</p>
        <DualSpatialCanvas
          nodes={overviewNodes}
          reducedMotion={reducedMotion}
          isDarkTheme={isDark}
          ambientHeat={0.2}
          className="relative h-20 w-36 sm:h-24 sm:w-40"
        />
      </div>

      {/* Perspective-Synchronized CSS3D Overlay Hosting Real Interactive Dashboard Cards */}
      <div
        ref={css3dViewportRef}
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      >
        <div
          ref={css3dCameraRef}
          style={{ transformStyle: "preserve-3d" }}
          className="pointer-events-none size-full"
        >
          {settings.subMode === "groups" &&
            visibleGroups.map((groupName) => {
              const nodeId = spatialGroupNodeId(groupName);
              const transform = nodes[nodeId];

              if (!transform) return null;

              return (
                <SpatialGroupHtmlCard
                  key={nodeId}
                  nodeId={nodeId}
                  groupName={groupName}
                  groupSegments={segmentsByGroup.get(groupName) ?? EMPTY_GROUP_SEGMENTS}
                  transform={transform}
                  isSelected={selectedNodeId === nodeId}
                  isDragging={draggingNodeId === nodeId}
                  isResizing={resizingNodeId === nodeId}
                  isLocked={settings.isLocked}
                  animationsEnabled={animationsEnabled}
                  registerElement={registerNodeElement}
                  onActiveChange={handleNodeActiveChange}
                  onTogglePulse={handleNodeTogglePulse}
                  onSelect={handleSelectNode}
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
                  {...(handleExecuteMacro !== undefined ? { handleExecuteMacro } : {})}
                />
              );
            })}

          {settings.subMode === "segments" &&
            visibleSegments.map((segment) => {
              const nodeId = spatialSegmentNodeId(segment.id);
              const transform = nodes[nodeId];

              if (!transform) return null;

              return (
                <SpatialSegmentHtmlCard
                  key={nodeId}
                  nodeId={nodeId}
                  segment={segment}
                  transform={transform}
                  isSelected={selectedNodeId === nodeId}
                  isDragging={draggingNodeId === nodeId}
                  isResizing={resizingNodeId === nodeId}
                  isLocked={settings.isLocked}
                  animationsEnabled={animationsEnabled}
                  registerElement={registerNodeElement}
                  onActiveChange={handleNodeActiveChange}
                  onTogglePulse={handleNodeTogglePulse}
                  onSelect={handleSelectNode}
                  onStartDrag={startNodeDrag}
                  onStartResize={startNodeResize}
                  onRemoveSegment={handleRemoveSegment}
                  onTogglePin={handleTogglePin}
                  onSetPinState={handleSetPinState}
                  onUpdateSegmentMode={handleUpdateSegmentMode}
                  onUpdateSegmentAutoOff={handleUpdateSegmentAutoOff}
                  onSetupPlaceholder={handleSetupPlaceholder}
                />
              );
            })}
        </div>
      </div>

      {/* Empty Filter Banner */}
      {visibleNodeIds.length === 0 && (
        <div
          dir="rtl"
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-4"
        >
          <div className="pointer-events-auto flex flex-col items-center gap-3 rounded-2xl border border-border-color bg-card-bg-solid px-5 py-4 text-center shadow-lg">
            <p className="text-xs font-medium text-text-secondary sm:text-sm">
              {selectedGroupFilter
                ? `در گروه «${selectedGroupFilter}» هیچ قطعه‌ای برای نمایش وجود ندارد.`
                : "هنوز قطعه یا گروهی برای نمایش در فضای سه‌بعدی ثبت نشده است."}
            </p>
            {selectedGroupFilter && (
              <button
                type="button"
                onClick={() => setSelectedGroupFilter(null)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-accent3 px-3 text-xs font-semibold text-accent3-foreground"
              >
                <FilterX className="size-3.5" aria-hidden="true" />
                <span>نمایش همه گروه‌ها</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Compact Controls Toolbar (Desktop Footer Portal / Mobile Floating Chrome) */}
      <SpatialChromeBar
        subMode={settings.subMode}
        navMode={settings.navMode}
        snapToGrid={settings.snapToGrid}
        isLocked={settings.isLocked}
        onChangeSubMode={handleChangeSubMode}
        onChangeNavMode={handleChangeNavMode}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onFitView={handleFitView}
        onTopView={handleTopView}
        onResetCamera={handleResetCamera}
        onToggleSnap={handleToggleSnap}
        onToggleLock={handleToggleLock}
        onResetLayout={handleResetLayout}
      />
    </section>
  );
}
