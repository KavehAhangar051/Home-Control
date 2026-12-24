"use client";

import { AnimatePresence, m } from "motion/react";
import React from "react";
import { createPortal } from "react-dom";
// Source: https://microinteractions.dev/resize-handle/
import { ResizableSidebar } from "@/components/microinteractions";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { GraphCanvas, GraphCanvasGrid, GraphCanvasPlane } from "@/components/ui/graph-canvas";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { useMediaQuery } from "@/features/iot/hooks/useMediaQuery";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";
import { TRANSITION_ENTER_QUICK, TRANSITION_EXIT_QUICK } from "@/lib/ease";
import { usePortalTarget } from "@/lib/hooks/use-portal-target";
import { ExecutionBoundaryNotice } from "../ExecutionBoundaryNotice";
import { useWorkflowStudio } from "./useWorkflowStudio";
import WorkflowEmptyState from "./WorkflowEmptyState";
import WorkflowFooterControls from "./WorkflowFooterControls";
import WorkflowHeaderBar from "./WorkflowHeaderBar";
import WorkflowNodeCard from "./WorkflowNodeCard";
import WorkflowPalettePanel from "./WorkflowPalettePanel";
import WorkflowWiresSvg from "./WorkflowWiresSvg";
import { WORKFLOW_SIGNAL_COLORS, WORKFLOW_SIGNAL_LEGEND } from "./workflowEdgeColors";
import { WORKFLOW_PALETTE_MIME } from "./workflowPaletteData";
import type { WorkflowPaletteDragPayload } from "./workflowTypes";

export interface WorkflowStudioCatalog {
  documents: readonly { id: string; name: string }[];
  activeId: string | null;
}

interface WorkflowStudioProps {
  documentRequest?: { id: string };
  onCatalogChange?: (catalog: WorkflowStudioCatalog) => void;
  onOpenInputRules?: (segmentId: string) => void;
  onTogglePin: (pin: string) => void;
  onSetPinState: (
    pin: string,
    state: boolean,
    origin: import("@/lib/iot/safety-boundary/types").CommandOrigin,
    preventMqtt?: boolean,
  ) => void;
}

const EMPTY_PINS_STATE: Record<string, boolean> = {};

export default function WorkflowStudio({
  onTogglePin,
  onSetPinState,
  onOpenInputRules,
  documentRequest,
  onCatalogChange,
}: WorkflowStudioProps) {
  const segments = useIoTStore((s) => s.segments);
  const groupsOrder = useIoTStore((s) => s.groupsOrder);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const reduceMotion = useDashboardReducedMotion();
  const showToast = useIoTStore((s) => s.showToast);
  const isDesktop = useMediaQuery("(min-width: 768px)");

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const footerSlot = usePortalTarget("dashboard-footer-center");

  const studio = useWorkflowStudio({
    containerRef,
    documentRequest,
    segments,
    onSetPinState,
    showToast,
  });

  const { workflows, activeWorkflow } = studio;
  const activeId = activeWorkflow?.id ?? null;
  const lastCatalog = React.useRef<WorkflowStudioCatalog | null>(null);
  const lastCatalogListener = React.useRef(onCatalogChange);
  React.useEffect(() => {
    if (!onCatalogChange) return;
    const prior = lastCatalog.current;
    if (
      lastCatalogListener.current === onCatalogChange &&
      prior?.activeId === activeId &&
      prior.documents.length === workflows.length &&
      workflows.every(
        (workflow, index) =>
          workflow.id === prior.documents[index].id &&
          workflow.name === prior.documents[index].name,
      )
    )
      return;
    const next = { activeId, documents: workflows.map(({ id, name }) => ({ id, name })) };
    lastCatalog.current = next;
    lastCatalogListener.current = onCatalogChange;
    onCatalogChange(next);
  }, [activeId, onCatalogChange, workflows]);

  const setConnectingFromId = studio.setConnectingFromId;
  const activateOutput = React.useCallback(
    (nodeId: string) => {
      setConnectingFromId((current) => (current === nodeId ? null : nodeId));
    },
    [setConnectingFromId],
  );

  const activeEdges = studio.activeWorkflow?.edges;
  const activeNodes = studio.activeWorkflow?.nodes;

  const incomingCountByNode = React.useMemo(() => {
    const map = new Map<string, number>();

    if (!activeEdges) return map;

    for (const edge of activeEdges) {
      map.set(edge.targetId, (map.get(edge.targetId) ?? 0) + 1);
    }

    return map;
  }, [activeEdges]);

  const subflowChildCountByGroup = React.useMemo(() => {
    const map = new Map<string, number>();

    if (!activeNodes) return map;

    for (const node of activeNodes) {
      if (node.parentGroupId) {
        map.set(node.parentGroupId, (map.get(node.parentGroupId) ?? 0) + 1);
      }
    }

    return map;
  }, [activeNodes]);

  const [migrationReview, setMigrationReview] = React.useState<{
    workflowId: string;
    sourceRule: Segment["rule"];
  } | null>(null);

  if (!studio.activeWorkflow) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <WorkflowEmptyState
          onStartDesigning={studio.handleStartDesigningFirstWorkflow}
          onImportWorkflow={studio.handleImportWorkflow}
        />
      </div>
    );
  }

  const wf = studio.activeWorkflow;

  const selectedNode = wf.nodes.find((node) => node.id === studio.selectedNodeId);
  const inputRuleSource =
    selectedNode?.kind === "segment" ? selectedNode.segmentId : wf.copiedInputRuleId;
  const linkedInput = inputRuleSource
    ? segments.find((segment) => segment.id === inputRuleSource)
    : undefined;

  const originalRule = segments.find((segment) => segment.id === wf.copiedInputRuleId)?.rule;
  const hasOriginalActions = Boolean(
    originalRule?.highActions?.length ||
      originalRule?.lowActions?.length ||
      originalRule?.analogRanges?.some((range) => range.enabled !== false),
  );
  const needsMigrationReview = Boolean(wf.copiedInputRuleId && hasOriginalActions);
  const migrationReviewed =
    migrationReview?.workflowId === wf.id && migrationReview.sourceRule === originalRule;
  const allowMigrationRun = () => {
    if (!needsMigrationReview || migrationReviewed) return true;
    showToast("پیش از اجرا یا فعال‌سازی، تداخل با شرط اصلی برد را بررسی و تأیید کن.", "error");
    return false;
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const raw = e.dataTransfer.getData(WORKFLOW_PALETTE_MIME);

    if (!raw || !containerRef.current) return;

    e.preventDefault();

    try {
      // SAFETY: Drag payload is serialized from WorkflowPaletteDragPayload
      const payload = JSON.parse(raw) as WorkflowPaletteDragPayload;
      const rect = containerRef.current.getBoundingClientRect();
      const worldX = Math.round((e.clientX - rect.left - wf.viewport.x) / wf.viewport.zoom - 110);
      const worldY = Math.round((e.clientY - rect.top - wf.viewport.y) / wf.viewport.zoom - 60);
      studio.handleAddNode(payload, worldX, worldY);
    } catch {
      // Ignore malformed drop payload
    }
  };

  const footerControls = (
    <WorkflowFooterControls
      inPortal={Boolean(footerSlot)}
      zoom={wf.viewport.zoom}
      snapToGrid={studio.snapToGrid}
      isLocked={studio.isLocked}
      canUndo={studio.canUndo}
      canRedo={studio.canRedo}
      hasSelection={Boolean(studio.selectedNodeId)}
      hasClipboard={studio.hasClipboard}
      onZoomBy={studio.handleZoomBy}
      onFitView={studio.handleFitView}
      onToggleSnap={() => studio.setSnapToGrid(!studio.snapToGrid)}
      onToggleLock={() => studio.setIsLocked(!studio.isLocked)}
      onUndo={studio.handleUndo}
      onRedo={studio.handleRedo}
      onCopy={studio.handleCopySelectedNode}
      onPaste={studio.handlePasteClipboard}
      onDuplicate={studio.handleDuplicateSelectedNode}
      onToggleSubflowGroup={() => studio.handleToggleSubflowGroup()}
    />
  );

  return (
    <div className="relative flex size-full min-h-0 flex-1 flex-col overflow-clip bg-bg-main">
      <WorkflowHeaderBar
        workflows={studio.workflows}
        hasWorkspacePicker={Boolean(onCatalogChange)}
        activeWorkflow={wf}
        isPaletteOpen={studio.isPaletteOpen}
        isConnecting={Boolean(studio.connectingFromId)}
        onTogglePalette={() => studio.setIsPaletteOpen(!studio.isPaletteOpen)}
        onSelectWorkflow={studio.handleSelectWorkflow}
        onCreateWorkflow={studio.handleCreateWorkflow}
        onRenameWorkflow={studio.handleRenameWorkflow}
        onDeleteWorkflow={studio.handleDeleteWorkflow}
        onToggleEnabled={(id, enabled) => {
          if (!enabled || allowMigrationRun()) studio.handleToggleEnabled(id, enabled);
        }}
        onRunTest={() => {
          if (allowMigrationRun()) studio.handleRunTest();
        }}
        onCancelConnect={() => studio.setConnectingFromId(null)}
        onExportWorkflow={studio.handleExportWorkflow}
        onShareWorkflow={studio.handleShareWorkflow}
        onImportWorkflow={studio.handleImportWorkflow}
      />

      <div className="border-b border-border-color bg-card-bg/85 px-2.5 py-1.5 sm:px-3">
        <ExecutionBoundaryNotice kind="browser-tab" compact className="rounded-lg" />
        {onOpenInputRules && linkedInput && isReadOnlyInputSegment(linkedInput) && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-1 min-h-11 text-xs sm:min-h-8"
            onClick={() => onOpenInputRules(linkedInput.id)}
          >
            شرط‌های برد: <bdi>{linkedInput.title}</bdi>
          </Button>
        )}
        {needsMigrationReview && (
          <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-2 px-1 text-xs leading-5 text-text-secondary sm:min-h-9">
            <input
              type="checkbox"
              checked={migrationReviewed}
              onChange={(event) =>
                setMigrationReview(
                  event.target.checked ? { workflowId: wf.id, sourceRule: originalRule } : null,
                )
              }
            />
            تداخل این گردش کار با شرط اصلی برد بررسی شد.
          </label>
        )}
      </div>

      {/* Mobile & Tablet Overlay Node Palette Drawer */}
      {!isDesktop && (
        <WorkflowPalettePanel
          isOpen={studio.isPaletteOpen}
          onClose={() => studio.setIsPaletteOpen(false)}
          segments={segments}
          groupsOrder={groupsOrder}
          animationsEnabled={animationsEnabled}
          onAddNode={(payload) => studio.handleAddNode(payload)}
        />
      )}

      {/* Desktop Resizable Split Sidebar + Permanently Mounted Canvas Area */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <ResizableSidebar
          dir="ltr"
          defaultWidth={288}
          mainMinWidth={320}
          sidebarOpen={isDesktop && studio.isPaletteOpen}
          handleLabel="تغییر عرض کتابخانه گره‌ها"
          sidebar={
            isDesktop ? (
              <WorkflowPalettePanel
                embedded
                isOpen={studio.isPaletteOpen}
                onClose={() => studio.setIsPaletteOpen(false)}
                segments={segments}
                groupsOrder={groupsOrder}
                animationsEnabled={animationsEnabled}
                onAddNode={(payload) => studio.handleAddNode(payload)}
              />
            ) : null
          }
        >
          <GraphCanvas
            ref={containerRef}
            aria-label="بوم طراحی گردش کار"
            onPointerDown={studio.handleCanvasPointerDown}
            onContextMenu={studio.handleCanvasContextMenu}
            onScroll={(e) => {
              if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0;

              if (e.currentTarget.scrollTop !== 0) e.currentTarget.scrollTop = 0;
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleCanvasDrop}
            className={`min-h-0 ${studio.isPanning ? "cursor-grabbing" : "cursor-default"}`}
          >
            {/* GPU-composited dot grid layer */}
            <GraphCanvasGrid
              ref={studio.gridLayerRef}
              className="will-change-transform"
              style={studio.initialGridStyle}
            />
            {/* Mobile & Tablet Connecting Banner */}
            <AnimatePresence>
              {studio.connectingFromId && (
                <m.div
                  key="connecting-banner"
                  dir="rtl"
                  initial={reduceMotion ? false : { opacity: 0, scale: 0.95, y: -6 }}
                  animate={{
                    opacity: 1,
                    scale: 1,
                    y: 0,
                    transition: reduceMotion ? { duration: 0 } : TRANSITION_ENTER_QUICK,
                  }}
                  exit={
                    reduceMotion
                      ? { opacity: 0, transition: { duration: 0 } }
                      : { opacity: 0, scale: 0.96, y: -4, transition: TRANSITION_EXIT_QUICK }
                  }
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute top-3 left-1/2 z-30 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-2 rounded-xl border border-accent3/45 bg-card-bg-solid px-3 py-1.5 text-xs font-bold text-accent3 shadow-lg lg:hidden"
                >
                  <span className="min-w-0 break-words">پورت ورودی گره مقصد را انتخاب کن</span>
                  <button
                    type="button"
                    onClick={() => studio.setConnectingFromId(null)}
                    className="min-h-11 cursor-pointer rounded-md bg-accent3 px-2.5 text-xs text-accent3-foreground transition-transform duration-150 ease-[var(--ease-out)] pointer-fine:[-webkit-tap-highlight-color:transparent] active:scale-[0.97] motion-reduce:transition-none sm:min-h-8"
                  >
                    لغو
                  </button>
                </m.div>
              )}
            </AnimatePresence>

            {/* Subtle Empty Canvas Guide when workflow has 0 nodes */}
            <AnimatePresence>
              {wf.nodes.length === 0 && (
                <m.div
                  key="empty-canvas-guide"
                  dir="rtl"
                  initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
                  animate={{
                    opacity: 1,
                    scale: 1,
                    transition: reduceMotion ? { duration: 0 } : TRANSITION_ENTER_QUICK,
                  }}
                  exit={
                    reduceMotion
                      ? { opacity: 0, transition: { duration: 0 } }
                      : { opacity: 0, scale: 0.96, transition: TRANSITION_EXIT_QUICK }
                  }
                  className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
                >
                  <div className="max-w-sm rounded-2xl border border-dashed border-border-color bg-card-bg-solid/95 px-5 py-4 text-center shadow-xs">
                    <p className="text-sm font-bold text-balance text-text-primary">
                      بوم آماده است
                    </p>
                    <p className="mt-1 text-xs leading-6 text-pretty text-text-muted">
                      گیت‌های منطقی، محرک‌ها یا قطعه‌ها را از کتابخانه به بوم بکش. برای جابه‌جایی بوم،
                      راست‌کلیک کن و بکش.
                    </p>
                  </div>
                </m.div>
              )}
            </AnimatePresence>

            <section
              aria-label="راهنمای رنگ اتصالات"
              dir="rtl"
              className="pointer-events-none absolute top-3 right-3 z-20 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-border-color bg-card-bg-solid/95 px-3 py-2 text-xs shadow-md backdrop-blur-sm"
            >
              <span className="font-bold text-text-secondary">رنگ سیم‌ها:</span>
              {WORKFLOW_SIGNAL_LEGEND.map((item) => (
                <span
                  key={item.family}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap text-text-muted"
                >
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: WORKFLOW_SIGNAL_COLORS[item.family] }}
                  />
                  {item.label}
                </span>
              ))}
              <span className="basis-full text-xs text-text-muted">
                رنگ اتصال از مبدأ شروع می‌شود و به رنگ مقصد می‌رسد.
              </span>
            </section>

            {/* Transformed Infinite Plane */}
            <GraphCanvasPlane ref={studio.worldPlaneRef} viewport={wf.viewport}>
              <WorkflowWiresSvg
                nodes={wf.nodes}
                segments={segments}
                selectedNodeId={studio.selectedNodeId}
                edges={wf.edges}
                activeEdgeIds={studio.evaluation.activeEdgeIds}
                selectedEdgeId={studio.selectedEdgeId}
                transientGeometry={studio.transientGeometry}
                animationsEnabled={animationsEnabled}
                onSelectEdge={studio.setSelectedEdgeId}
                onDeleteEdge={studio.handleDeleteEdge}
              />

              {wf.nodes.map((node) => (
                <div key={node.id} className="pointer-events-auto">
                  <WorkflowNodeCard
                    node={node}
                    segments={segments}
                    pinsState={
                      node.kind === "segment" || node.kind === "group"
                        ? studio.pinsState
                        : EMPTY_PINS_STATE
                    }
                    outputSignal={Boolean(studio.evaluation.nodeOutputs.get(node.id))}
                    incomingCount={incomingCountByNode.get(node.id) ?? 0}
                    timerCountdown={studio.timerCountdowns.get(node.id) ?? null}
                    isSelected={studio.selectedNodeId === node.id}
                    isDragging={
                      studio.draggingNodeId === node.id ||
                      (Boolean(node.parentGroupId) && studio.draggingNodeId === node.parentGroupId)
                    }
                    isLocked={studio.isLocked}
                    animationsEnabled={animationsEnabled}
                    isConnectingSource={studio.connectingFromId === node.id}
                    isMagneticTarget={studio.magneticTargetId === node.id}
                    isConnectTargetHighlight={
                      Boolean(studio.connectingFromId) && studio.connectingFromId !== node.id
                    }
                    subflowChildCount={subflowChildCountByGroup.get(node.id) ?? 0}
                    onSelect={studio.bringNodeToFront}
                    onStartDrag={studio.startNodeDrag}
                    onStartResize={studio.startNodeResize}
                    onDeleteNode={studio.handleDeleteNode}
                    onUpdateNode={studio.handleUpdateNode}
                    onActivateOutput={activateOutput}
                    onStartPortConnect={studio.handleStartPortConnect}
                    onCompletePortConnect={studio.handleCompletePortConnect}
                    onTogglePin={onTogglePin}
                    onTriggerManualPulse={(nodeId) => {
                      if (allowMigrationRun()) studio.handleTriggerManualPulse(nodeId);
                    }}
                    onToggleSubflowGroup={studio.handleToggleSubflowGroup}
                  />
                </div>
              ))}
            </GraphCanvasPlane>

            {footerSlot ? createPortal(footerControls, footerSlot) : footerControls}
          </GraphCanvas>
        </ResizableSidebar>
      </div>
    </div>
  );
}
