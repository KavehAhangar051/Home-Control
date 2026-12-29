"use client";

/**
 * @file features/iot/components/spatial/SpatialNodeHtml.tsx
 * @description Real React Dashboard UI surfaces projected onto the front faces of
 * 3D volumetric nodes (`SpatialSegmentHtmlCard` and `SpatialGroupHtmlCard`).
 * Reuses the exact existing IoT hooks, CardBody, SegmentActions, and CanvasGroupBody
 * with strict pointer isolation so controls never fight 3D OrbitControls or node drag.
 */

import { ArrowUpDown, GripHorizontal, Pencil } from "@/components/ui/dashboard-direct-icons";
import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import CanvasGroupBody from "@/features/iot/components/canvas/CanvasGroupBody";
import { createCanvasGroupNodeSelector } from "@/features/iot/components/canvas/canvasStoreSelectors";
import type { CanvasGroupHandlers } from "@/features/iot/components/canvas/canvasTypes";
import CardBody from "@/features/iot/components/sortable-segment-card/components/CardBody";
import SegmentActions from "@/features/iot/components/sortable-segment-card/components/SegmentActions";
import { EMPTY_PERSONALIZATION_STYLE } from "@/features/iot/components/sortable-segment-card/hooks/segmentPersonalizationStyle";
import { useAutoOffTimer } from "@/features/iot/components/sortable-segment-card/hooks/useAutoOffTimer";
import { useCardHeaderLayout } from "@/features/iot/components/sortable-segment-card/hooks/useCardHeaderLayout";
import { useOptimisticPinState } from "@/features/iot/components/sortable-segment-card/hooks/useOptimisticPinState";
import useSegmentButtonProps from "@/features/iot/components/sortable-segment-card/hooks/useSegmentButtonProps";
import { useSegmentPersonalizationStyle } from "@/features/iot/components/sortable-segment-card/hooks/useSegmentPersonalizationStyle";
import type { TrellisSegmentHandlers } from "@/features/iot/components/trellis/TrellisSegmentTile";
import type { Macro, Segment } from "@/features/iot/hooks/store/types";
import { getMacrosForGroup } from "@/features/iot/utils/macroGroupUtils";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { AUX_CHIP_META } from "@/features/iot/utils/auxNodeUtils";
import { getSegmentIcon, hasIcon, ICON_MAP } from "@/features/iot/utils/icons";
import { canBridgeUserEditHardwareConfig } from "@/lib/authSessionBridge";
import { SPATIAL_PX_PER_UNIT } from "./spatialGeometry";
import type { SpatialNodeTransform, SpatialResizeDirection } from "./spatialTypes";

// SAFETY: React CSSProperties supports custom properties
const CARD_SPACING_STYLE: React.CSSProperties = Object.freeze({
  "--card-spacing": "0px",
}) as React.CSSProperties;

const TOUCH_ACTION_NONE_STYLE: React.CSSProperties = Object.freeze({ touchAction: "none" });

function stopControlPointerPropagation(event: React.PointerEvent<HTMLElement>) {
  // Always prevent OrbitControls from grabbing taps/drags inside interactive UI controls
  event.stopPropagation();
}

const SpatialResizeHandles = React.memo(function SpatialResizeHandles({
  nodeId,
  ariaLabel,
  isSelected,
  onStartResize,
}: {
  nodeId: string;
  ariaLabel: string;
  isSelected: boolean;
  onStartResize: (
    nodeId: string,
    direction: SpatialResizeDirection,
    event: React.PointerEvent<HTMLElement>,
  ) => void;
  workspaceMacros?: Macro[];
  handleExecuteMacro?: (macro: Macro) => void;
}) {
  const handleDown = useCallback(
    (dir: SpatialResizeDirection) => (event: React.PointerEvent<HTMLElement>) => {
      event.stopPropagation();
      onStartResize(nodeId, dir, event);
    },
    [nodeId, onStartResize],
  );

  const cornerStateClass = isSelected
    ? "border-accent3 opacity-100"
    : "border-text-muted/45 opacity-40 hover:opacity-100";

  return (
    <>
      {/* 4 Edge Handles (Width X & Length Y) */}
      <span
        role="presentation"
        aria-hidden="true"
        onPointerDown={handleDown("e")}
        style={TOUCH_ACTION_NONE_STYLE}
        className="absolute inset-y-4 -right-1.5 z-20 w-3 cursor-ew-resize"
      />
      <span
        role="presentation"
        aria-hidden="true"
        onPointerDown={handleDown("w")}
        style={TOUCH_ACTION_NONE_STYLE}
        className="absolute inset-y-4 -left-1.5 z-20 w-3 cursor-ew-resize"
      />
      <span
        role="presentation"
        aria-hidden="true"
        onPointerDown={handleDown("n")}
        style={TOUCH_ACTION_NONE_STYLE}
        className="absolute inset-x-5 -top-1.5 z-20 h-3 cursor-ns-resize"
      />
      <span
        role="presentation"
        aria-hidden="true"
        onPointerDown={handleDown("s")}
        style={TOUCH_ACTION_NONE_STYLE}
        className="absolute inset-x-5 -bottom-1.5 z-20 h-3 cursor-ns-resize"
      />

      {/* 4 Rounded Corner Handles (Width X + Length Y) */}
      <button
        type="button"
        aria-label={ariaLabel}
        onPointerDown={handleDown("ne")}
        style={TOUCH_ACTION_NONE_STYLE}
        className={`absolute -top-1.5 -right-1.5 z-30 size-4 cursor-nesw-resize rounded-tr-[14px] border-t-2 border-r-2 bg-transparent transition-opacity ${cornerStateClass}`}
      />
      <button
        type="button"
        aria-label={ariaLabel}
        onPointerDown={handleDown("nw")}
        style={TOUCH_ACTION_NONE_STYLE}
        className={`absolute -top-1.5 -left-1.5 z-30 size-4 cursor-nwse-resize rounded-tl-[14px] border-t-2 border-l-2 bg-transparent transition-opacity ${cornerStateClass}`}
      />
      <button
        type="button"
        aria-label={ariaLabel}
        onPointerDown={handleDown("se")}
        style={TOUCH_ACTION_NONE_STYLE}
        className={`absolute -right-1.5 -bottom-1.5 z-30 size-4 cursor-nwse-resize rounded-br-[14px] border-r-2 border-b-2 bg-transparent transition-opacity ${cornerStateClass}`}
      />
      <button
        type="button"
        aria-label={ariaLabel}
        onPointerDown={handleDown("sw")}
        style={TOUCH_ACTION_NONE_STYLE}
        className={`absolute -bottom-1.5 -left-1.5 z-30 size-4 cursor-nesw-resize rounded-bl-[14px] border-b-2 border-l-2 bg-transparent transition-opacity ${cornerStateClass}`}
      />
    </>
  );
});

const SpatialDimensionBadge = React.memo(function SpatialDimensionBadge({
  transform,
}: {
  transform: SpatialNodeTransform;
}) {
  return (
    <div
      dir="ltr"
      className="pointer-events-none absolute -top-7 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-full border border-accent3/60 bg-card-bg-solid px-2 py-0.5 font-mono text-nano font-semibold tabular-nums text-text-primary shadow-md"
    >
      W {transform.width.toFixed(2)} · L {transform.height.toFixed(2)} · H{" "}
      {transform.depth.toFixed(2)}
    </div>
  );
});

interface SpatialSegmentHtmlCardProps extends TrellisSegmentHandlers {
  nodeId: string;
  segment: Segment;
  transform: SpatialNodeTransform;
  isSelected: boolean;
  isDragging: boolean;
  isResizing: boolean;
  isLocked: boolean;
  animationsEnabled: boolean;
  registerElement: (nodeId: string, el: HTMLDivElement | null) => void;
  onActiveChange: (nodeId: string, isActive: boolean) => void;
  onTogglePulse: (nodeId: string) => void;
  onSelect: (nodeId: string) => void;
  onStartDrag: (nodeId: string, event: React.PointerEvent<HTMLElement>) => void;
  onStartResize: (
    nodeId: string,
    direction: SpatialResizeDirection,
    event: React.PointerEvent<HTMLElement>,
  ) => void;
}

export const SpatialSegmentHtmlCard = React.memo(function SpatialSegmentHtmlCard({
  nodeId,
  segment,
  transform,
  isSelected,
  isDragging,
  isResizing,
  isLocked,
  animationsEnabled,
  registerElement,
  onActiveChange,
  onTogglePulse,
  onSelect,
  onStartDrag,
  onStartResize,
  onRemoveSegment,
  onTogglePin,
  onSetPinState,
  onUpdateSegmentMode,
  onUpdateSegmentAutoOff,
  onSetupPlaceholder,
}: SpatialSegmentHtmlCardProps) {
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

  const lastPulseAtRef = useRef(0);

  const triggerBounce = useCallback(() => {
    const now = performance.now();

    if (now - lastPulseAtRef.current < 110) return;
    lastPulseAtRef.current = now;
    onTogglePulse(nodeId);
  }, [nodeId, onTogglePulse]);

  const prevPinOnRef = useRef(effectivePinOn);
  useEffect(() => {
    onActiveChange(nodeId, effectivePinOn);

    if (prevPinOnRef.current !== effectivePinOn) {
      prevPinOnRef.current = effectivePinOn;
      triggerBounce();
    }
  }, [nodeId, effectivePinOn, onActiveChange, triggerBounce]);

  const handleSpatialTogglePin = useCallback(
    (pin: string) => {
      triggerBounce();
      handleTogglePinOptimistic(pin);
    },
    [handleTogglePinOptimistic, triggerBounce],
  );

  const handleSpatialSetPinState = useCallback(
    (pin: string, state: boolean) => {
      triggerBounce();
      handleSetPinStateOptimistic(pin, state);
    },
    [handleSetPinStateOptimistic, triggerBounce],
  );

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
    onTogglePin: handleSpatialTogglePin,
    onSetPinState: handleSpatialSetPinState,
  });

  const { countdown } = useAutoOffTimer({
    isPinOn: effectivePinOn,
    autoOff: segment.auto_off,
    mode,
    pin: segment.pin,
    onSetPinState,
  });

  const widthPx = Math.round(transform.width * SPATIAL_PX_PER_UNIT);
  const heightPx = Math.round(transform.height * SPATIAL_PX_PER_UNIT);
  const isUltraCompact = widthPx < 185 || heightPx < 122;
  const isCompact = widthPx < 235 || heightPx < 142;
  const isPlaceholder = segment.type === "placeholder";

  const containerStyle = useMemo<React.CSSProperties>(
    () => ({
      position: "absolute",
      top: 0,
      left: 0,
      width: widthPx,
      height: heightPx,
      transformStyle: "preserve-3d",
      backfaceVisibility: "hidden",
    }),
    [widthPx, heightPx],
  );

  const borderClass = isDragging
    ? "border-accent3 ring-2 ring-accent3/45"
    : isSelected
      ? "border-accent3 ring-2 ring-accent3/35"
      : effectivePinOn
        ? "border-accent3/80"
        : "border-border-color";

  const bindRef = useCallback(
    (el: HTMLDivElement | null) => {
      registerElement(nodeId, el);
    },
    [nodeId, registerElement],
  );

  return (
    <div
      ref={bindRef}
      data-spatial-node-id={nodeId}
      dir="rtl"
      style={containerStyle}
      className="pointer-events-auto select-none"
    >
      <Card
        className={`@container/segment relative flex size-full flex-col justify-between !gap-0 !overflow-visible !rounded-[14px] bg-card-bg-solid !p-0 !ring-0 border transition-colors duration-150 ${borderClass}`}
        style={cardStyle}
      >
        {isResizing && <SpatialDimensionBadge transform={transform} />}

        {/* Top Bar: Dedicated Floor Drag Handle + 3D Height Handle + Group Title + Segment Actions */}
        <div
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.stopPropagation();

            if (!isLocked) {
              onStartDrag(nodeId, event);
            } else {
              onSelect(nodeId);
            }
          }}
          style={isLocked ? undefined : TOUCH_ACTION_NONE_STYLE}
          className={`flex h-8 shrink-0 items-center justify-between gap-1.5 rounded-t-[13px] border-b border-border-color/65 bg-secondary/75 px-2 text-micro ${
            isLocked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1">
            <span
              className="inline-flex size-5 shrink-0 items-center justify-center rounded text-text-muted"
              aria-hidden="true"
            >
              <GripHorizontal className="size-3.5" />
            </span>

            {!isLocked && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label={`تغییر ارتفاع سه‌بعدی ${segment.title}`}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        onStartResize(nodeId, "z", event);
                      }}
                      style={TOUCH_ACTION_NONE_STYLE}
                      className="inline-flex size-5 shrink-0 cursor-ns-resize items-center justify-center rounded border border-border-color/70 bg-card-bg-solid text-text-muted transition-colors hover:border-accent3 hover:text-accent3"
                    >
                      <ArrowUpDown className="size-3" aria-hidden="true" />
                    </button>
                  }
                />
                <TooltipContent>تغییر ارتفاع سه‌بعدی (بالا/پایین بکشید)</TooltipContent>
              </Tooltip>
            )}

            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onSelect(nodeId);
              }}
              aria-label={`انتخاب ${segment.title}`}
              className="flex min-w-0 flex-1 cursor-pointer items-center border-0 bg-transparent p-0 text-start"
            >
              <span className="truncate font-semibold text-text-muted">
                {segment.group || "Test"}
              </span>
            </button>
          </div>

          <div
            className="flex shrink-0 items-center gap-1"
            onPointerDown={stopControlPointerPropagation}
          >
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
                isPinOn={effectivePinOn}
                isUltraCompact={isUltraCompact}
                isCompact={isCompact}
                inHeaderBar
                onRemove={onRemoveSegment}
                {...(onUpdateSegmentMode !== undefined ? { onUpdateSegmentMode } : {})}
                {...(onUpdateSegmentAutoOff !== undefined ? { onUpdateSegmentAutoOff } : {})}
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

        {/* Real Dashboard Control Surface (Isolated from Camera Orbit & Node Drag) */}
        <div
          onPointerDown={stopControlPointerPropagation}
          className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-b-[13px]"
        >
          {isPlaceholder ? (
            <button
              type="button"
              disabled={!canEditHardware}
              onClick={() => {
                if (canEditHardware) onSetupPlaceholder?.(segment.id);
              }}
              className={`flex size-full flex-col items-center justify-center gap-1.5 border-0 bg-transparent p-2 text-center ${
                canEditHardware ? "cursor-pointer" : "cursor-default opacity-70"
              }`}
            >
              <div className="flex size-8 items-center justify-center rounded-xl border border-border-color bg-accent3-transparent text-accent3">
                <Plus className="size-4" strokeWidth={2.5} />
              </div>
              {!isUltraCompact && (
                <span className="font-sans text-xs font-bold text-text-primary">
                  {segment.isVirtual && segment.nodeId
                    ? segment.title || "تخصیص پایه برد کمکی"
                    : "تخصیص قطعه هوشمند"}
                </span>
              )}
            </button>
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
            />
          )}
        </div>

        {!isLocked && (
          <SpatialResizeHandles
            nodeId={nodeId}
            ariaLabel={`تغییر اندازه ${segment.title}`}
            isSelected={isSelected}
            onStartResize={onStartResize}
          />
        )}
      </Card>
    </div>
  );
});

function renderGroupIcon(groupIcon?: string) {
  if (!groupIcon) {
    return React.createElement(ICON_MAP.Layers, { className: "size-4" });
  }

  if (hasIcon(groupIcon)) {
    return React.createElement(getSegmentIcon(groupIcon), { className: "size-4" });
  }

  return <span className="text-sm leading-none">{groupIcon}</span>;
}

interface SpatialGroupHtmlCardProps extends CanvasGroupHandlers {
  nodeId: string;
  groupName: string;
  groupSegments: Segment[];
  transform: SpatialNodeTransform;
  isSelected: boolean;
  isDragging: boolean;
  isResizing: boolean;
  isLocked: boolean;
  animationsEnabled: boolean;
  registerElement: (nodeId: string, el: HTMLDivElement | null) => void;
  onActiveChange: (nodeId: string, isActive: boolean) => void;
  onTogglePulse: (nodeId: string) => void;
  onSelect: (nodeId: string) => void;
  onStartDrag: (nodeId: string, event: React.PointerEvent<HTMLElement>) => void;
  onStartResize: (
    nodeId: string,
    direction: SpatialResizeDirection,
    event: React.PointerEvent<HTMLElement>,
  ) => void;
  workspaceMacros?: Macro[];
  handleExecuteMacro?: (macro: Macro) => void;
}

export const SpatialGroupHtmlCard = React.memo(function SpatialGroupHtmlCard({
  nodeId,
  groupName,
  groupSegments,
  transform,
  isSelected,
  isDragging,
  isResizing,
  isLocked,
  animationsEnabled,
  registerElement,
  onActiveChange,
  onTogglePulse,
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
}: SpatialGroupHtmlCardProps) {
  const selectGroupNodeState = useMemo(
    () => createCanvasGroupNodeSelector(groupName, groupSegments),
    [groupName, groupSegments],
  );

  const { groupIcon, auxNode, auxUsedCount, openAuxNodeModal, activeCount, controllableCount } =
    useIoTStore(useShallow(selectGroupNodeState));

  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);

  const groupMacros = useMemo(
    () => getMacrosForGroup(workspaceMacros, groupName),
    [groupName, workspaceMacros],
  );

  const lastGroupPulseRef = useRef(0);

  const triggerGroupBounce = useCallback(() => {
    const now = performance.now();

    if (now - lastGroupPulseRef.current < 110) return;
    lastGroupPulseRef.current = now;
    onTogglePulse(nodeId);
  }, [nodeId, onTogglePulse]);

  const handleGroupTogglePin = useCallback(
    (pin: string) => {
      triggerGroupBounce();
      onTogglePin(pin);
    },
    [onTogglePin, triggerGroupBounce],
  );

  const handleGroupSetPinState = useCallback(
    (pin: string, state: boolean) => {
      triggerGroupBounce();
      onSetPinState(pin, state);
    },
    [onSetPinState, triggerGroupBounce],
  );

  useEffect(() => {
    onActiveChange(nodeId, activeCount > 0);
  }, [nodeId, activeCount, onActiveChange]);

  const widthPx = Math.round(transform.width * SPATIAL_PX_PER_UNIT);
  const heightPx = Math.round(transform.height * SPATIAL_PX_PER_UNIT);
  const isCompactContainer = widthPx < 320;

  const containerStyle = useMemo<React.CSSProperties>(
    () => ({
      position: "absolute",
      top: 0,
      left: 0,
      width: widthPx,
      height: heightPx,
      transformStyle: "preserve-3d",
      backfaceVisibility: "hidden",
    }),
    [widthPx, heightPx],
  );

  const borderClass = isDragging
    ? "border-accent3 ring-2 ring-accent3/45"
    : isSelected
      ? "border-accent3 ring-2 ring-accent3/35"
      : activeCount > 0
        ? "border-accent3/70"
        : "border-border-color";

  const bindRef = useCallback(
    (el: HTMLDivElement | null) => {
      registerElement(nodeId, el);
    },
    [nodeId, registerElement],
  );

  const handleScrollAreaWheel = useCallback((event: React.WheelEvent<HTMLDivElement>) => {
    const scrollEl = event.currentTarget.querySelector<HTMLElement>("[data-canvas-scroll-area]");

    if (!scrollEl) return;

    const canScroll = scrollEl.scrollHeight > scrollEl.clientHeight + 2;

    if (!canScroll) return;

    const atTop = scrollEl.scrollTop <= 0 && event.deltaY < 0;

    const atBottom =
      scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1 && event.deltaY > 0;

    if (!atTop && !atBottom) {
      event.stopPropagation();
    }
  }, []);

  return (
    <div
      ref={bindRef}
      data-spatial-node-id={nodeId}
      dir="rtl"
      style={containerStyle}
      className="pointer-events-auto select-none"
    >
      <div
        className={`relative flex size-full flex-col rounded-[14px] border bg-card-bg-solid text-start transition-colors duration-150 ${borderClass}`}
      >
        {isResizing && <SpatialDimensionBadge transform={transform} />}

        {/* Group Header: Floor Drag Handle + 3D Height Handle + Group Title */}
        <div
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.stopPropagation();

            if (!isLocked) {
              onStartDrag(nodeId, event);
            } else {
              onSelect(nodeId);
            }
          }}
          style={isLocked ? undefined : TOUCH_ACTION_NONE_STYLE}
          className={`flex shrink-0 items-center justify-between gap-2 rounded-t-[13px] border-b border-border-color bg-card-hover-bg px-3 py-2 ${
            isLocked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-text-muted"
              aria-hidden="true"
            >
              <GripHorizontal className="size-4" strokeWidth={1.5} />
            </span>

            {!isLocked && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label={`تغییر ارتفاع سه‌بعدی گروه ${groupName}`}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        onStartResize(nodeId, "z", event);
                      }}
                      style={TOUCH_ACTION_NONE_STYLE}
                      className="inline-flex size-6 shrink-0 cursor-ns-resize items-center justify-center rounded-md border border-border-color/75 bg-card-bg-solid text-text-muted transition-colors hover:border-accent3 hover:text-accent3"
                    >
                      <ArrowUpDown className="size-3.5" aria-hidden="true" />
                    </button>
                  }
                />
                <TooltipContent>تغییر ارتفاع سه‌بعدی گروه (بالا/پایین بکشید)</TooltipContent>
              </Tooltip>
            )}

            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onSelect(nodeId);
              }}
              aria-label={`انتخاب گروه ${groupName}`}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-start"
            >
              <div
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-accent4/35 bg-accent4-transparent text-accent4"
              >
                {renderGroupIcon(groupIcon)}
              </div>

              <div className="min-w-0">
                <h2 className="heading-panel truncate font-sans">{groupName}</h2>
                {auxNode ? (
                  <span
                    dir="ltr"
                    className="mt-0.5 inline-flex max-w-full items-center gap-1 font-mono text-nano font-medium tabular-nums text-text-muted"
                  >
                    <span className="truncate">
                      {AUX_CHIP_META[auxNode.chipType].shortLabel} · {auxUsedCount}/
                      {auxNode.pinCapacity}
                    </span>
                  </span>
                ) : (
                  <span className="block text-micro font-normal tabular-nums text-text-muted">
                    {groupSegments.length + groupMacros.length} مورد · {activeCount} فعال
                  </span>
                )}
              </div>
            </button>
          </div>

          {canEditHardware && (
            <div
              className="flex shrink-0 items-center gap-1"
              onPointerDown={stopControlPointerPropagation}
            >
              {auxNode && (
                <button
                  type="button"
                  onClick={() => openAuxNodeModal(auxNode.nodeId)}
                  aria-label={`ویرایش برد کمکی ${auxNode.name}`}
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-card-bg text-text-secondary transition-colors duration-150 hover:border-accent3 hover:text-accent3"
                >
                  <Pencil className="size-3.5 shrink-0" strokeWidth={1.75} />
                </button>
              )}

              <button
                type="button"
                onClick={() => onAddPlaceholder(groupName)}
                aria-label={`افزودن قطعه به ${groupName}`}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-border-color bg-card-bg px-2 text-xs font-medium text-text-primary transition-colors duration-150 hover:bg-accent3 hover:text-accent3-foreground"
              >
                <Plus className="size-3.5 shrink-0" strokeWidth={1.75} />
                {!isCompactContainer && <span>قطعه</span>}
              </button>

              <DeleteButton
                size="xs"
                left
                resetAfter={0}
                onConfirm={() => onDeleteGroup(groupName)}
                label={auxNode ? `حذف برد کمکی ${groupName}` : `حذف گروه ${groupName}`}
              />
            </div>
          )}
        </div>

        {/* Real Group Segment Grid Body */}
        <div
          onPointerDown={stopControlPointerPropagation}
          onWheel={handleScrollAreaWheel}
          className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-b-[13px]"
        >
          <CanvasGroupBody
            groupName={groupName}
            groupSegments={groupSegments}
            subMode="groups"
            compactView={false}
            activeCount={activeCount}
            controllableCount={controllableCount}
            isCompactContainer={isCompactContainer}
            animationsEnabled={animationsEnabled}
            onAddPlaceholder={onAddPlaceholder}
            onRemoveSegment={onRemoveSegment}
            onTogglePin={handleGroupTogglePin}
            onSetPinState={handleGroupSetPinState}
            {...(onUpdateSegmentMode !== undefined ? { onUpdateSegmentMode } : {})}
            {...(onUpdateSegmentAutoOff !== undefined ? { onUpdateSegmentAutoOff } : {})}
            {...(onSetupPlaceholder !== undefined ? { onSetupPlaceholder } : {})}
            {...(workspaceMacros !== undefined ? { workspaceMacros } : {})}
            {...(handleExecuteMacro !== undefined ? { onExecuteMacro: handleExecuteMacro } : {})}
          />
        </div>

        {!isLocked && (
          <SpatialResizeHandles
            nodeId={nodeId}
            ariaLabel={`تغییر اندازه گروه ${groupName}`}
            isSelected={isSelected}
            onStartResize={onStartResize}
          />
        )}
      </div>
    </div>
  );
});
