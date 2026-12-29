"use client";

import { GripHorizontal, Pencil } from "@/components/ui/dashboard-direct-icons";
import { m } from "motion/react";
import React from "react";
import { useShallow } from "zustand/react/shallow";
import { DeleteButton } from "@/components/ui/delete-button";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import type { AuxNodeConfig, Macro, Segment } from "@/features/iot/hooks/store/types";
import { getMacrosForGroup } from "@/features/iot/utils/macroGroupUtils";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { AUX_CHIP_META } from "@/features/iot/utils/auxNodeUtils";
import { getSegmentIcon, hasIcon, ICON_MAP } from "@/features/iot/utils/icons";
import { canBridgeUserEditHardwareConfig } from "@/lib/authSessionBridge";
import { SPRING_MOUSE, SPRING_PANEL } from "@/lib/ease";
import CanvasGroupBody from "./CanvasGroupBody";
import CanvasResizeHandles from "./CanvasResizeHandles";
import { getCanvasNodeDomStyle } from "./canvasNodeDom";
import { createCanvasGroupNodeSelector } from "./canvasStoreSelectors";
import type {
  CanvasGroupHandlers,
  CanvasNodeRect,
  CanvasResizeDirection,
  CanvasSubMode,
} from "./canvasTypes";
import NodePerimeterSpark from "./NodePerimeterSpark";
import { resolveCanvasNodeMotionState } from "./nodeMotion";

interface CanvasGroupNodeProps extends CanvasGroupHandlers {
  nodeId: string;
  groupName: string;
  groupSegments: Segment[];
  rect: CanvasNodeRect;
  subMode: CanvasSubMode;
  compactView: boolean;
  isSelected: boolean;
  isDragging?: boolean;
  dragTiltDeg?: number;
  isLocked: boolean;
  animationsEnabled: boolean;
  onSelect: (nodeId: string) => void;
  onStartDrag: (nodeId: string, e: React.PointerEvent<HTMLElement>) => void;
  onStartResize: (
    nodeId: string,
    kind: "group" | "segment",
    direction: CanvasResizeDirection,
    e: React.PointerEvent<HTMLElement>,
  ) => void;
  workspaceMacros?: Macro[];
  handleExecuteMacro?: (macro: Macro) => void;
}

const GROUP_NODE_INITIAL = { opacity: 0, scale: 0.95, y: 8 } as const;
const TOUCH_ACTION_NONE_STYLE: React.CSSProperties = { touchAction: "none" };
const DEFAULT_GROUP_ICON = React.createElement(ICON_MAP.Layers, { className: "size-4" });

const STOP_NON_TOUCH_POINTER_DOWN = (e: React.PointerEvent<HTMLElement>) => {
  if (e.button !== 2 && e.pointerType !== "touch") e.stopPropagation();
};

function resolveGroupBorderClass(
  isDragging: boolean,
  isSelected: boolean,
  activeCount: number,
): string {
  if (isDragging) return "border-accent3 ring-2 ring-accent3/40 shadow-2xl";

  if (isSelected) return "border-accent3 ring-2 ring-accent3/35 shadow-xl";

  if (activeCount > 0) return "border-accent3/65 shadow-sm";

  return "border-border-color shadow-xs";
}

function renderGroupHeaderIcon(groupIcon?: string) {
  if (!groupIcon) return DEFAULT_GROUP_ICON;

  if (hasIcon(groupIcon)) {
    return React.createElement(getSegmentIcon(groupIcon), { className: "size-4" });
  }

  return <span className="text-sm leading-none">{groupIcon}</span>;
}

const CanvasGroupGraphPort = React.memo(function CanvasGroupGraphPort({
  active,
  animationsEnabled,
}: {
  active: boolean;
  animationsEnabled: boolean;
}) {
  return (
    <>
      <NodePerimeterSpark
        active={active}
        animationsEnabled={animationsEnabled}
        radius={24}
        color="var(--accent3)"
        speed="flow"
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 -left-2 z-30 size-4 -translate-y-1/2 rounded-full border-2 transition-colors ${
          active
            ? "border-accent3 bg-accent3 shadow-[0_0_10px_var(--accent3)]"
            : "border-border-color bg-card-bg-solid"
        }`}
      >
        {active && animationsEnabled && (
          <span
            aria-hidden="true"
            className="animate-port-wakeup pointer-events-none absolute inset-0 rounded-full border border-accent3"
          />
        )}
      </div>
    </>
  );
});

interface CanvasGroupHeaderProps {
  nodeId: string;
  groupName: string;
  groupIcon?: string;
  segmentCount: number;
  activeCount: number;
  auxNode?: AuxNodeConfig;
  auxUsedCount?: number;
  onEditAuxNode?: () => void;
  canEditHardware: boolean;
  isLocked: boolean;
  isCompactContainer: boolean;
  onSelect: (nodeId: string) => void;
  onStartDrag: (nodeId: string, e: React.PointerEvent<HTMLElement>) => void;
  onAddPlaceholder: (groupName: string) => void;
  onDeleteGroup: (groupName: string) => void;
}

const CanvasGroupHeader = React.memo(function CanvasGroupHeader({
  nodeId,
  groupName,
  groupIcon,
  segmentCount,
  activeCount,
  auxNode,
  auxUsedCount = 0,
  onEditAuxNode,
  canEditHardware,
  isLocked,
  isCompactContainer,
  onSelect,
  onStartDrag,
  onAddPlaceholder,
  onDeleteGroup,
}: CanvasGroupHeaderProps) {
  const handleHeaderPointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button === 0 && e.pointerType !== "touch") onStartDrag(nodeId, e);
    },
    [nodeId, onStartDrag],
  );

  const handleGripPointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLSpanElement>) => {
      if (e.button === 0) onStartDrag(nodeId, e);
    },
    [nodeId, onStartDrag],
  );

  const handleSelectClick = React.useCallback(() => {
    onSelect(nodeId);
  }, [nodeId, onSelect]);

  const handleAddClick = React.useCallback(() => {
    onAddPlaceholder(groupName);
  }, [groupName, onAddPlaceholder]);

  const handleDeleteConfirm = React.useCallback(() => {
    onDeleteGroup(groupName);
  }, [groupName, onDeleteGroup]);

  return (
    <div
      onPointerDown={handleHeaderPointerDown}
      className={`flex shrink-0 items-center justify-between gap-2 rounded-t-2xl border-b border-border-color bg-card-hover-bg px-3 py-2.5 ${
        isLocked ? "cursor-default" : "md:cursor-grab md:active:cursor-grabbing"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <span
          data-canvas-drag-handle={isLocked ? undefined : "true"}
          onPointerDown={isLocked ? undefined : handleGripPointerDown}
          style={isLocked ? undefined : TOUCH_ACTION_NONE_STYLE}
          className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors ${
            isLocked ? "" : "cursor-grab hover:text-text-primary active:cursor-grabbing"
          }`}
        >
          <GripHorizontal className="size-4" aria-hidden="true" strokeWidth={1.5} />
        </span>
        <button
          type="button"
          onClick={handleSelectClick}
          aria-label={`انتخاب گروه ${groupName}`}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent p-0 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
        >
          <div
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-accent4/35 bg-accent4-transparent text-accent4"
          >
            {renderGroupHeaderIcon(groupIcon)}
          </div>

          <div className="min-w-0">
            <h2 className="heading-panel truncate font-sans">{groupName}</h2>
            {auxNode ? (
              <span
                dir="ltr"
                className="mt-0.5 inline-flex max-w-full items-center gap-1 rounded border border-accent4/40 bg-accent4-transparent px-1.5 py-0 font-mono text-nano font-medium tabular-nums text-text-primary"
              >
                <span
                  className={`size-1.5 shrink-0 rounded-full ${
                    auxNode.online ? "bg-success" : "bg-text-muted/60"
                  }`}
                />
                <span className="truncate">
                  {AUX_CHIP_META[auxNode.chipType].shortLabel} · {auxNode.mac} · {auxUsedCount}/
                  {auxNode.pinCapacity}
                </span>
              </span>
            ) : (
              <span className="block text-micro font-normal tabular-nums text-text-muted">
                {segmentCount} مورد · {activeCount} فعال
              </span>
            )}
          </div>
        </button>
      </div>

      {canEditHardware && (
        <div
          className="flex shrink-0 items-center gap-1"
          onPointerDown={STOP_NON_TOUCH_POINTER_DOWN}
        >
          {auxNode && onEditAuxNode && (
            <button
              type="button"
              onClick={onEditAuxNode}
              aria-label={`ویرایش برد کمکی ${auxNode.name}`}
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-card-bg text-text-secondary transition-[color,border-color,transform] duration-150 hover:border-accent3 hover:text-accent3 [-webkit-tap-highlight-color:transparent] active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
            >
              <Pencil className="size-3.5 shrink-0" strokeWidth={1.75} />
            </button>
          )}

          <button
            type="button"
            onClick={handleAddClick}
            aria-label={`افزودن قطعه به ${groupName}`}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-border-color bg-card-bg px-2 text-xs font-medium text-text-primary transition-[background-color,color,transform] duration-150 hover:bg-accent3 hover:text-accent3-foreground [-webkit-tap-highlight-color:transparent] active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
          >
            <Plus className="size-3.5 shrink-0" strokeWidth={1.75} />
            {!isCompactContainer && <span>قطعه</span>}
          </button>

          <DeleteButton
            size="xs"
            left
            resetAfter={0}
            onConfirm={handleDeleteConfirm}
            label={auxNode ? `حذف برد کمکی ${groupName}` : `حذف گروه ${groupName}`}
          />
        </div>
      )}
    </div>
  );
});

export default React.memo(function CanvasGroupNode({
  nodeId,
  groupName,
  groupSegments,
  rect,
  subMode,
  compactView,
  isSelected,
  isDragging = false,
  dragTiltDeg = 0,
  isLocked,
  animationsEnabled,
  onSelect,
  onStartDrag,
  onStartResize,
  onAddPlaceholder,
  onDeleteGroup,
  onRemoveSegment,
  onTogglePin,
  onSetPinState,
  onUpdateSegmentMode,
  onUpdateSegmentAutoOff,
  onSetupPlaceholder,
  workspaceMacros = [],
  handleExecuteMacro,
}: CanvasGroupNodeProps) {
  const selectGroupNodeState = React.useMemo(
    () => createCanvasGroupNodeSelector(groupName, groupSegments),
    [groupName, groupSegments],
  );

  const { groupIcon, auxNode, auxUsedCount, openAuxNodeModal, activeCount, controllableCount } =
    useIoTStore(useShallow(selectGroupNodeState));

  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);

  const groupMacros = React.useMemo(
    () => getMacrosForGroup(workspaceMacros, groupName),
    [groupName, workspaceMacros],
  );

  const borderClass = resolveGroupBorderClass(isDragging, isSelected, activeCount);
  const zIndex = isDragging ? 950 : isSelected ? 890 : rect.zIndex;

  const animateState = resolveCanvasNodeMotionState(
    animationsEnabled,
    isDragging,
    dragTiltDeg,
    1.016,
  );

  const handleNodePointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 2 && e.pointerType !== "touch") onSelect(nodeId);
    },
    [nodeId, onSelect],
  );

  const auxNodeId = auxNode?.nodeId;

  const handleEditAuxNode = React.useMemo(
    () => (auxNodeId ? () => openAuxNodeModal(auxNodeId) : undefined),
    [auxNodeId, openAuxNodeModal],
  );

  const nodeStyle = React.useMemo<React.CSSProperties>(
    () => ({
      ...getCanvasNodeDomStyle(rect),
      zIndex,
      contain: subMode === "graph" || isDragging ? "layout style" : "layout style paint",
      willChange: isDragging ? "transform" : undefined,
    }),
    [isDragging, rect, subMode, zIndex],
  );

  return (
    <div
      data-canvas-node="true"
      data-canvas-node-id={nodeId}
      data-canvas-node-x={rect.x}
      data-canvas-node-y={rect.y}
      data-canvas-node-width={rect.width}
      data-canvas-node-height={rect.height}
      data-canvas-node-active={isSelected || isDragging ? "true" : "false"}
      dir="rtl"
      onPointerDown={handleNodePointerDown}
      style={nodeStyle}
      className="absolute top-0 left-0 select-none"
    >
      <m.div
        data-canvas-node-motion="true"
        initial={animationsEnabled ? GROUP_NODE_INITIAL : false}
        animate={animateState}
        transition={isDragging ? SPRING_MOUSE : SPRING_PANEL}
        className={`relative flex size-full flex-col rounded-2xl border bg-card-bg-solid text-start transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${borderClass}`}
      >
        {subMode === "graph" && (
          <CanvasGroupGraphPort active={activeCount > 0} animationsEnabled={animationsEnabled} />
        )}

        <CanvasGroupHeader
          nodeId={nodeId}
          groupName={groupName}
          {...(groupIcon !== undefined ? { groupIcon } : {})}
          segmentCount={groupSegments.length + groupMacros.length}
          activeCount={activeCount}
          {...(auxNode !== undefined ? { auxNode } : {})}
          auxUsedCount={auxUsedCount}
          {...(handleEditAuxNode !== undefined ? { onEditAuxNode: handleEditAuxNode } : {})}
          canEditHardware={canEditHardware}
          isLocked={isLocked}
          isCompactContainer={rect.width < 320}
          onSelect={onSelect}
          onStartDrag={onStartDrag}
          onAddPlaceholder={onAddPlaceholder}
          onDeleteGroup={onDeleteGroup}
        />

        <CanvasGroupBody
          groupName={groupName}
          groupSegments={groupSegments}
          subMode={subMode}
          compactView={compactView}
          activeCount={activeCount}
          controllableCount={controllableCount}
          isCompactContainer={rect.width < 320}
          animationsEnabled={animationsEnabled}
          onAddPlaceholder={onAddPlaceholder}
          onRemoveSegment={onRemoveSegment}
          onTogglePin={onTogglePin}
          onSetPinState={onSetPinState}
          {...(onUpdateSegmentMode !== undefined ? { onUpdateSegmentMode } : {})}
          {...(onUpdateSegmentAutoOff !== undefined ? { onUpdateSegmentAutoOff } : {})}
          {...(onSetupPlaceholder !== undefined ? { onSetupPlaceholder } : {})}
          {...(workspaceMacros !== undefined ? { workspaceMacros } : {})}
          {...(handleExecuteMacro !== undefined ? { onExecuteMacro: handleExecuteMacro } : {})}
        />

        {!isLocked && (
          <CanvasResizeHandles
            nodeId={nodeId}
            kind="group"
            ariaLabel={`تغییر اندازه گروه ${groupName}`}
            isSelected={isSelected}
            cornerRadiusClass="size-4 rounded-bl-[18px]"
            onStartResize={onStartResize}
          />
        )}
      </m.div>
    </div>
  );
});
