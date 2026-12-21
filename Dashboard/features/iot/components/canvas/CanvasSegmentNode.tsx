"use client";

import { GripHorizontal, SlidersHorizontal } from "@/components/ui/dashboard-direct-icons";
import { m } from "motion/react";
import React, { useCallback, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import CardBody from "@/features/iot/components/sortable-segment-card/components/CardBody";
import SegmentActions from "@/features/iot/components/sortable-segment-card/components/SegmentActions";
import { EMPTY_PERSONALIZATION_STYLE } from "@/features/iot/components/sortable-segment-card/hooks/segmentPersonalizationStyle";
import { useAutoOffTimer } from "@/features/iot/components/sortable-segment-card/hooks/useAutoOffTimer";
import {
  type SegmentMenuPosition,
  useCardHeaderLayout,
} from "@/features/iot/components/sortable-segment-card/hooks/useCardHeaderLayout";
import { useOptimisticPinState } from "@/features/iot/components/sortable-segment-card/hooks/useOptimisticPinState";
import useSegmentButtonProps from "@/features/iot/components/sortable-segment-card/hooks/useSegmentButtonProps";
import { useSegmentPersonalizationStyle } from "@/features/iot/components/sortable-segment-card/hooks/useSegmentPersonalizationStyle";
import type { TrellisSegmentHandlers } from "@/features/iot/components/trellis/TrellisSegmentTile";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { canBridgeUserEditHardwareConfig } from "@/lib/authSessionBridge";
import { isAnalogInputSegment } from "@/features/iot/utils/analogInput";
import { isAnalogOutputSegment } from "@/features/iot/utils/analogOutput";
import { SPRING_MOUSE, SPRING_PANEL } from "@/lib/ease";
import CanvasResizeHandles from "./CanvasResizeHandles";
import { getCanvasNodeDomStyle } from "./canvasNodeDom";
import {
  buildCanvasNodeTransformCss,
  buildSegmentShapeSvgGeometry,
  type CanvasSegmentShapeConfig,
  DEFAULT_SEGMENT_SHAPE_CONFIG,
  hasCustomEdgeShapes,
} from "./canvasSegmentShape";
import {
  CanvasSegmentRotateHandle,
  CanvasSegmentShapeLayer,
  CanvasSegmentShapeStrokeLayer,
} from "./CanvasSegmentShapeLayer";
import { CanvasSegmentShapeToolbar } from "./CanvasSegmentShapeToolbar";
import type { CanvasNodeRect, CanvasResizeDirection } from "./canvasTypes";
import NodePerimeterSpark from "./NodePerimeterSpark";
import { resolveCanvasNodeMotionState } from "./nodeMotion";

interface CanvasSegmentNodeProps extends TrellisSegmentHandlers {
  nodeId: string;
  segment: Segment;
  rect: CanvasNodeRect;
  isSelected: boolean;
  isDragging?: boolean;
  isRotating?: boolean;
  dragTiltDeg?: number;
  isLocked: boolean;
  showPort: boolean;
  compactView: boolean;
  animationsEnabled: boolean;
  shapeConfig?: CanvasSegmentShapeConfig;
  onSelect: (nodeId: string) => void;
  onStartDrag: (nodeId: string, e: React.PointerEvent<HTMLElement>) => void;
  onStartResize: (
    nodeId: string,
    kind: "group" | "segment",
    direction: CanvasResizeDirection,
    e: React.PointerEvent<HTMLElement>,
  ) => void;
  onStartRotate?: (nodeId: string, e: React.PointerEvent<HTMLElement>) => void;
  onUpdateShapeConfig?: (
    nodeId: string,
    updater: (prev: CanvasSegmentShapeConfig) => CanvasSegmentShapeConfig,
  ) => void;
  onResetShapeConfig?: (nodeId: string) => void;
}

// SAFETY: React CSSProperties supports CSS custom properties
const CARD_SPACING_STYLE: React.CSSProperties = Object.freeze({
  "--card-spacing": "0px",
}) as React.CSSProperties;

const SEGMENT_NODE_INITIAL = { opacity: 0, scale: 0.94, y: 8 } as const;
const TOUCH_ACTION_NONE_STYLE: React.CSSProperties = Object.freeze({ touchAction: "none" });

const STOP_NON_TOUCH_POINTER_DOWN = (e: React.PointerEvent<HTMLDivElement>) => {
  if (e.button !== 2 && e.pointerType !== "touch") e.stopPropagation();
};

function resolveSegmentBorderClass(
  isDragging: boolean,
  isSelected: boolean,
  isPinOn: boolean,
): string {
  if (isDragging) return "border-accent3 ring-2 ring-accent3/40 shadow-2xl";

  if (isSelected) return "border-accent3 ring-2 ring-accent3/35 shadow-lg";

  if (!isPinOn) return "border-border-color shadow-xs";

  return "border-accent3 shadow-sm";
}

function resolveSegmentPortClass(isPinOn: boolean): string {
  if (!isPinOn) return "border-border-color bg-card-bg-solid";

  return "border-accent3 bg-accent3 shadow-[0_0_8px_var(--accent3)]";
}

function resolveSegmentZIndex(
  isSettingsOpen: boolean,
  isDragging: boolean,
  isSelected: boolean,
  baseZIndex: number,
): number {
  if (isSettingsOpen) return 999;

  if (isDragging) return 950;

  if (isSelected) return 900;

  return baseZIndex;
}

const CanvasSegmentGraphOverlay = React.memo(function CanvasSegmentGraphOverlay({
  isPinOn,
  animationsEnabled,
}: {
  isPinOn: boolean;
  animationsEnabled: boolean;
}) {
  return (
    <>
      <NodePerimeterSpark
        active={isPinOn}
        animationsEnabled={animationsEnabled}
        radius={16}
        color="var(--accent3)"
        speed="flow"
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 -right-2 z-30 size-3.5 -translate-y-1/2 rounded-full border-2 transition-colors ${resolveSegmentPortClass(
          isPinOn,
        )}`}
      />
    </>
  );
});

const CanvasPlaceholderBody = React.memo(function CanvasPlaceholderBody({
  segmentId,
  label,
  isUltraCompact,
  canEditHardware,
  onSetupPlaceholder,
}: {
  segmentId: string;
  label: string;
  isUltraCompact: boolean;
  canEditHardware: boolean;
  onSetupPlaceholder?: (segmentId: string) => void;
}) {
  return (
    <button
      type="button"
      disabled={!canEditHardware}
      onClick={() => {
        if (canEditHardware) onSetupPlaceholder?.(segmentId);
      }}
      className={`flex size-full flex-col items-center justify-center gap-1.5 border-0 bg-transparent p-2 text-center ${
        canEditHardware ? "cursor-pointer" : "cursor-default opacity-70"
      }`}
    >
      <div className="flex size-8 items-center justify-center rounded-xl border border-border-color bg-accent3-transparent text-accent3">
        <Plus className="size-4" strokeWidth={2.5} />
      </div>
      {!isUltraCompact && (
        <span className="font-sans text-xs font-bold text-text-primary">{label}</span>
      )}
    </button>
  );
});

interface CanvasSegmentHeaderProps {
  nodeId: string;
  segment: Segment;
  canEditHardware: boolean;
  isLocked: boolean;
  isPlaceholder: boolean;
  isSelected: boolean;
  compactView: boolean;
  isPinOn: boolean;
  isUltraCompact: boolean;
  isCompact: boolean;
  mode: "switch" | "push";
  countdown: number | null;
  isSettingsOpen: boolean;
  setIsSettingsOpen: (val: boolean) => void;
  menuPosition: SegmentMenuPosition | null;
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  menuRef: React.RefObject<HTMLDivElement | null>;
  autoOffMenuProps: {
    showAutoOffMenu: boolean;
    setShowAutoOffMenu: (val: boolean) => void;
    autoOffButtonRef: React.RefObject<HTMLButtonElement | null>;
    autoOffMenuRef: React.RefObject<HTMLDivElement | null>;
  };
  onSelect: (nodeId: string) => void;
  onToggleShapePanel?: () => void;
  onStartDrag: (nodeId: string, e: React.PointerEvent<HTMLElement>) => void;
  onRemoveSegment: (id: string) => void;
  onUpdateSegmentMode?: (id: string, mode: "switch" | "push") => void;
  onUpdateSegmentAutoOff?: (id: string, sec: number) => void;
}

const CanvasSegmentHeader = React.memo(function CanvasSegmentHeader({
  nodeId,
  segment,
  canEditHardware,
  isLocked,
  isPlaceholder,
  isSelected,
  compactView,
  isPinOn,
  isUltraCompact,
  isCompact,
  mode,
  countdown,
  isSettingsOpen,
  setIsSettingsOpen,
  menuPosition,
  buttonRef,
  menuRef,
  autoOffMenuProps,
  onSelect,
  onToggleShapePanel,
  onStartDrag,
  onRemoveSegment,
  onUpdateSegmentMode,
  onUpdateSegmentAutoOff,
}: CanvasSegmentHeaderProps) {
  return (
    <div
      onPointerDown={(e) => {
        if (e.button === 0 && e.pointerType !== "touch") onStartDrag(nodeId, e);
      }}
      className={
        compactView
          ? `absolute inset-x-1 top-1 z-30 flex h-7 items-center justify-between gap-2 rounded-lg border border-border-color/80 bg-card-bg-solid px-1 text-[11px] shadow-xs transition-opacity ${
              isSelected
                ? "opacity-100"
                : "pointer-events-none opacity-0 group-hover/canvas-segment-node:pointer-events-auto group-hover/canvas-segment-node:opacity-100 group-focus-within/canvas-segment-node:pointer-events-auto group-focus-within/canvas-segment-node:opacity-100"
            }`
          : `flex h-8 shrink-0 items-center justify-between gap-2 rounded-t-2xl border-b border-border-color/60 bg-secondary/65 px-2.5 text-[11px] ${
              isLocked ? "cursor-default" : "md:cursor-grab md:active:cursor-grabbing"
            }`
      }
    >
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <span
          data-canvas-drag-handle={isLocked ? undefined : "true"}
          onPointerDown={
            isLocked
              ? undefined
              : (e) => {
                  if (e.button === 0) onStartDrag(nodeId, e);
                }
          }
          style={isLocked ? undefined : TOUCH_ACTION_NONE_STYLE}
          className={`inline-flex size-6 shrink-0 items-center justify-center rounded-md text-text-muted ${
            isLocked ? "" : "cursor-grab active:cursor-grabbing"
          }`}
        >
          <GripHorizontal className="size-3.5" aria-hidden="true" />
        </span>
        {!compactView && (
          <button
            type="button"
            onClick={() => onSelect(nodeId)}
            aria-label={`انتخاب ${segment.title}`}
            className="flex min-w-0 flex-1 cursor-pointer items-center border-0 bg-transparent p-0 text-start"
          >
            <span className="truncate font-semibold text-text-muted">
              {segment.group || "Test"}
            </span>
          </button>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1" onPointerDown={STOP_NON_TOUCH_POINTER_DOWN}>
        {!isLocked && onToggleShapePanel && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleShapePanel();
            }}
            aria-pressed={isSelected}
            aria-label={`تنظیم شکل، جهت و زاویه ${segment.title}`}
            title="شکل، برآمدگی/تورفتگی، عمودی/افقی و زاویه"
            className={`inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
              isSelected
                ? "border-accent3 bg-accent3/20 text-accent3"
                : "border-border-color/70 bg-card-bg-solid/80 text-text-muted hover:border-accent3/60 hover:text-text-primary"
            }`}
          >
            <SlidersHorizontal className="size-3" strokeWidth={2} aria-hidden="true" />
          </button>
        )}
        {isPlaceholder ? (
          canEditHardware ? (
            <DeleteButton
              size="xs"
              resetAfter={0}
              onConfirm={() => onRemoveSegment(segment.id)}
              label="حذف جایگاه خالی"
            />
          ) : null
        ) : (
          <SegmentActions
            segment={segment}
            isPinOn={isPinOn}
            isUltraCompact={isUltraCompact}
            isCompact={isCompact}
            inHeaderBar
            onRemove={onRemoveSegment}
            onUpdateSegmentMode={onUpdateSegmentMode}
            onUpdateSegmentAutoOff={onUpdateSegmentAutoOff}
            mode={mode}
            countdown={countdown}
            isSettingsOpen={isSettingsOpen}
            setIsSettingsOpen={setIsSettingsOpen}
            menuPosition={menuPosition}
            buttonRef={buttonRef}
            menuRef={menuRef}
            autoOffMenuProps={autoOffMenuProps}
          />
        )}
      </div>
    </div>
  );
});

export default React.memo(function CanvasSegmentNode({
  nodeId,
  segment,
  rect,
  isSelected,
  isDragging = false,
  isRotating = false,
  dragTiltDeg = 0,
  isLocked,
  showPort,
  compactView,
  animationsEnabled,
  shapeConfig = DEFAULT_SEGMENT_SHAPE_CONFIG,
  onSelect,
  onStartDrag,
  onStartResize,
  onStartRotate,
  onUpdateShapeConfig,
  onResetShapeConfig,
  onRemoveSegment,
  onTogglePin,
  onSetPinState,
  onUpdateSegmentMode,
  onUpdateSegmentAutoOff,
  onSetupPlaceholder,
}: CanvasSegmentNodeProps) {
  const isPinOn = useIoTStore((s) => Boolean(s.pinsState[segment.pin]));
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);

  const personalizationStyle = useSegmentPersonalizationStyle(
    segment.id,
    segment.group?.trim() || "Test",
  );

  const cardStyle = useMemo(() => {
    if (personalizationStyle === EMPTY_PERSONALIZATION_STYLE) {
      return CARD_SPACING_STYLE;
    }

    return { ...CARD_SPACING_STYLE, ...personalizationStyle };
  }, [personalizationStyle]);

  const { effectivePinOn, handleTogglePinOptimistic, handleSetPinStateOptimistic } =
    useOptimisticPinState({
      isPinOn,
      onTogglePin,
      onSetPinState,
    });

  const {
    isSettingsOpen,
    setIsSettingsOpen,
    showAutoOffMenu,
    setShowAutoOffMenu,
    menuPosition,
    buttonRef,
    menuRef,
    autoOffButtonRef,
    autoOffMenuRef,
  } = useCardHeaderLayout(segment.id);

  const autoOffMenuProps = useMemo(
    () => ({
      showAutoOffMenu,
      setShowAutoOffMenu,
      autoOffButtonRef,
      autoOffMenuRef,
    }),
    [showAutoOffMenu, setShowAutoOffMenu, autoOffButtonRef, autoOffMenuRef],
  );

  const mode = segment.mode || "switch";

  const buttonProps = useSegmentButtonProps({
    mode,
    pin: segment.pin,
    isPinOn: effectivePinOn,
    onTogglePin: handleTogglePinOptimistic,
    onSetPinState: handleSetPinStateOptimistic,
  });

  const { countdown } = useAutoOffTimer({
    isPinOn: effectivePinOn,
    autoOff: segment.auto_off,
    mode,
    pin: segment.pin,
    onSetPinState,
  });

  const rawId = React.useId();
  const clipPathId = useMemo(() => `seg-clip-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`, [rawId]);
  const isUltraCompact = rect.width < 185 || rect.height < 118;
  const isCompact = rect.width < 235 || rect.height < 142;
  const isPlaceholder = segment.type === "placeholder";
  const supportsOrientation =
    !isPlaceholder &&
    (isAnalogOutputSegment(segment) ||
      (segment.type !== "input" && !isAnalogInputSegment(segment)));
  const customEdges = hasCustomEdgeShapes(shapeConfig);
  const shapeGeometry = useMemo(
    () =>
      customEdges
        ? buildSegmentShapeSvgGeometry(rect.width, rect.height, 16, shapeConfig)
        : null,
    [customEdges, rect.height, rect.width, shapeConfig],
  );
  const surfaceBorderClass = customEdges
    ? "border-transparent bg-transparent shadow-none ring-0"
    : resolveSegmentBorderClass(isDragging, isSelected, effectivePinOn);
  const zIndex = isRotating
    ? 960
    : resolveSegmentZIndex(isSettingsOpen, isDragging, isSelected, rect.zIndex);

  const animateState = resolveCanvasNodeMotionState(
    animationsEnabled,
    isDragging,
    dragTiltDeg,
    1.022,
  );

  const hasOpenOverlayMenu = isSettingsOpen || showAutoOffMenu;
  const needsOverflowPaint =
    hasOpenOverlayMenu || showPort || isDragging || isRotating || isSelected || customEdges;

  const nodeStyle = useMemo<React.CSSProperties>(() => {
    const base = getCanvasNodeDomStyle(rect, shapeConfig.rotationDeg);
    const hasSkew = Math.abs(shapeConfig.skewXDeg) >= 0.01 || Math.abs(shapeConfig.skewYDeg) >= 0.01;
    const hasRotate = Math.abs(shapeConfig.rotationDeg) >= 0.01;

    return {
      ...base,
      ...(hasSkew
        ? {
            transform: buildCanvasNodeTransformCss(
              "var(--canvas-node-x)",
              "var(--canvas-node-y)",
              hasRotate ? "var(--canvas-node-rotate)" : null,
              shapeConfig.skewXDeg,
              shapeConfig.skewYDeg,
            ),
            transformOrigin: "center center",
          }
        : {}),
      zIndex,
      contain: needsOverflowPaint ? "layout style" : "layout style paint",
      willChange: isDragging || isRotating ? "transform" : undefined,
    };
  }, [
    isDragging,
    isRotating,
    needsOverflowPaint,
    rect,
    shapeConfig.rotationDeg,
    shapeConfig.skewXDeg,
    shapeConfig.skewYDeg,
    zIndex,
  ]);

  const [isShapeToolbarOpen, setIsShapeToolbarOpen] = React.useState(false);

  React.useEffect(() => {
    if (!isSelected) setIsShapeToolbarOpen(false);
  }, [isSelected]);

  const handleToggleShapePanel = useCallback(() => {
    if (!isSelected) onSelect(nodeId);

    // Pointer-down can select the node before click fires (especially on touch).
    // Toggle from the toolbar's own state so that selection never cancels its first open.
    setIsShapeToolbarOpen((open) => !open);
  }, [isSelected, nodeId, onSelect]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 2) onSelect(nodeId);
    },
    [nodeId, onSelect],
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
      onPointerDown={handlePointerDown}
      style={nodeStyle}
      className="absolute top-0 left-0 flex flex-col select-none"
    >
      <m.div
        data-canvas-node-motion="true"
        initial={animationsEnabled ? SEGMENT_NODE_INITIAL : false}
        animate={animateState}
        transition={isDragging ? SPRING_MOUSE : SPRING_PANEL}
        className="group/canvas-segment-node relative size-full"
      >
        {showPort && (
          <CanvasSegmentGraphOverlay
            isPinOn={effectivePinOn}
            animationsEnabled={animationsEnabled}
          />
        )}

        {shapeGeometry && (
          <CanvasSegmentShapeLayer
            geometry={shapeGeometry}
            clipPathId={clipPathId}
            isPinOn={effectivePinOn}
          />
        )}

        <Card
          className={`@container/segment relative flex size-full flex-col justify-between !gap-0 !overflow-visible !rounded-2xl !p-0 !ring-0 border transition-colors duration-150 ${
            customEdges ? "" : "bg-card-bg-solid"
          } ${surfaceBorderClass}`}
          style={{
            ...cardStyle,
            ...(shapeGeometry ? { clipPath: `url(#${clipPathId})` } : {}),
          }}
        >
          <CanvasSegmentHeader
            nodeId={nodeId}
            segment={segment}
            canEditHardware={canEditHardware}
            isLocked={isLocked}
            isPlaceholder={isPlaceholder}
            isSelected={isSelected}
            compactView={compactView}
            isPinOn={effectivePinOn}
            isUltraCompact={isUltraCompact}
            isCompact={isCompact}
            mode={mode}
            countdown={countdown}
            isSettingsOpen={isSettingsOpen}
            setIsSettingsOpen={setIsSettingsOpen}
            menuPosition={menuPosition}
            buttonRef={buttonRef}
            menuRef={menuRef}
            autoOffMenuProps={autoOffMenuProps}
            onSelect={onSelect}
            onToggleShapePanel={
              onUpdateShapeConfig && onResetShapeConfig ? handleToggleShapePanel : undefined
            }
            onStartDrag={onStartDrag}
            onRemoveSegment={onRemoveSegment}
            onUpdateSegmentMode={onUpdateSegmentMode}
            onUpdateSegmentAutoOff={onUpdateSegmentAutoOff}
          />

          <div
            className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-b-[15px]"
            style={
              shapeGeometry
                ? {
                    paddingTop: shapeGeometry.notchInset.top || undefined,
                    paddingRight: shapeGeometry.notchInset.right || undefined,
                    paddingBottom: shapeGeometry.notchInset.bottom || undefined,
                    paddingLeft: shapeGeometry.notchInset.left || undefined,
                  }
                : undefined
            }
          >
            {isPlaceholder ? (
              <CanvasPlaceholderBody
                segmentId={segment.id}
                label={
                  segment.isVirtual && segment.nodeId
                    ? segment.title || "تخصیص پایه برد کمکی"
                    : "تخصیص قطعه هوشمند"
                }
                isUltraCompact={isUltraCompact}
                canEditHardware={canEditHardware}
                onSetupPlaceholder={onSetupPlaceholder}
              />
            ) : (
              <CardBody
                segment={segment}
                isPinOn={effectivePinOn}
                isCompact={isCompact}
                isUltraCompact={isUltraCompact}
                hasExternalHeader
                mode={mode}
                buttonProps={buttonProps}
                animationsEnabled={animationsEnabled}
                countdown={countdown}
                compactDisplay={compactView}
                orientation={shapeConfig.orientation}
              />
            )}
          </div>
        </Card>

        {shapeGeometry && (
          <CanvasSegmentShapeStrokeLayer
            geometry={shapeGeometry}
            isPinOn={effectivePinOn}
            isSelected={isSelected}
            isDragging={isDragging}
          />
        )}

        {!isLocked && (
          <CanvasResizeHandles
            nodeId={nodeId}
            kind="segment"
            ariaLabel={`تغییر اندازه ${segment.title}`}
            isSelected={isSelected}
            onStartResize={onStartResize}
          />
        )}

        {!isLocked && isSelected && onStartRotate && (
          <CanvasSegmentRotateHandle
            nodeId={nodeId}
            segmentTitle={segment.title}
            rotationDeg={shapeConfig.rotationDeg}
            isRotating={isRotating}
            onStartRotate={onStartRotate}
          />
        )}

        {!isLocked && isSelected && isShapeToolbarOpen && onUpdateShapeConfig && onResetShapeConfig && (
          <CanvasSegmentShapeToolbar
            nodeId={nodeId}
            segmentTitle={segment.title}
            supportsOrientation={supportsOrientation}
            config={shapeConfig}
            onUpdate={onUpdateShapeConfig}
            onReset={onResetShapeConfig}
          />
        )}
      </m.div>
    </div>
  );
});
