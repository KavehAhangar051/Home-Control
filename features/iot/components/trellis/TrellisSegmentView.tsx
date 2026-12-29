"use client";

import { useView, useViewBadge, useViewTitle } from "@danfessler/trellis-react";
import React from "react";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import CardBody from "@/features/iot/components/sortable-segment-card/components/CardBody";
import SegmentActions from "@/features/iot/components/sortable-segment-card/components/SegmentActions";
import { useAutoOffTimer } from "@/features/iot/components/sortable-segment-card/hooks/useAutoOffTimer";
import { useCardHeaderLayout } from "@/features/iot/components/sortable-segment-card/hooks/useCardHeaderLayout";
import { useOptimisticPinState } from "@/features/iot/components/sortable-segment-card/hooks/useOptimisticPinState";
import useSegmentButtonProps from "@/features/iot/components/sortable-segment-card/hooks/useSegmentButtonProps";
import { useSegmentPersonalizationStyle } from "@/features/iot/components/sortable-segment-card/hooks/useSegmentPersonalizationStyle";
import { createSegmentByIdSelector } from "@/features/iot/hooks/store/segmentSelectors";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import type { TrellisSegmentHandlers } from "./TrellisSegmentTile";

export interface TrellisSegmentViewParams {
  segmentId: string;
}

interface TrellisSegmentViewProps extends TrellisSegmentHandlers {
  animationsEnabled: boolean;
}

// SAFETY: React CSSProperties supports CSS custom properties
const CARD_SPACING_STYLE: React.CSSProperties = { "--card-spacing": "0px" } as React.CSSProperties;

function getTrellisViewTitle(
  segment?: ReturnType<typeof useIoTStore.getState>["segments"][number],
) {
  if (!segment) return "قطعه حذف‌شده";

  return segment.type === "placeholder"
    ? `جایگاه خالی (${segment.group || "Test"})`
    : segment.title;
}

function getTrellisSurfaceClass(isPinOn: boolean): string {
  if (!isPinOn) return "border-border-color bg-card-bg shadow-2xs";

  return "border-accent3 bg-card-bg shadow-xs";
}

function TrellisPlaceholderView({
  segmentId,
  isUltraCompact,
  onRemoveSegment,
  onSetupPlaceholder,
}: {
  segmentId: string;
  isUltraCompact: boolean;
  onRemoveSegment: (id: string) => void;
  onSetupPlaceholder?: (id: string) => void;
}) {
  return (
    <div dir="rtl" className="relative size-full select-none p-2">
      <div className="absolute top-3.5 end-3.5 z-20">
        <DeleteButton
          size="xs"
          resetAfter={0}
          onPointerDown={(e) => e.stopPropagation()}
          onConfirm={() => onRemoveSegment(segmentId)}
          label="حذف جایگاه خالی"
        />
      </div>

      <Card className="group/ph-card size-full !gap-0 !overflow-hidden !rounded-xl !border-dashed !border-border-color !bg-card-bg !p-0 !ring-0 !shadow-none transition-colors duration-200 md:hover:!border-accent3">
        <button
          type="button"
          onClick={() => onSetupPlaceholder?.(segmentId)}
          className="flex size-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-0 bg-transparent p-3 text-center"
        >
          <div className="flex size-9 items-center justify-center rounded-xl border border-border-color bg-accent3-transparent text-accent3">
            <Plus className="size-4" strokeWidth={2.5} />
          </div>
          {!isUltraCompact && (
            <span className="font-sans text-xs font-bold text-text-primary">تخصیص قطعه هوشمند</span>
          )}
        </button>
      </Card>
    </div>
  );
}

export default function TrellisSegmentView({
  animationsEnabled,
  onRemoveSegment,
  onTogglePin,
  onSetPinState,
  onUpdateSegmentMode,
  onUpdateSegmentAutoOff,
  onSetupPlaceholder,
}: TrellisSegmentViewProps) {
  const view = useView<TrellisSegmentViewParams>();
  const segmentId = view.params.segmentId;
  const segmentSelector = React.useMemo(() => createSegmentByIdSelector(segmentId), [segmentId]);
  const segment = useIoTStore(segmentSelector);

  const personalizationStyle = useSegmentPersonalizationStyle(
    segmentId,
    segment?.group?.trim() || "Test",
  );

  const isPinOn = useIoTStore((s) => (segment ? Boolean(s.pinsState[segment.pin]) : false));

  const { effectivePinOn, handleTogglePinOptimistic, handleSetPinStateOptimistic } =
    useOptimisticPinState({
      isPinOn,
      onTogglePin,
      onSetPinState,
    });

  useViewTitle(getTrellisViewTitle(segment));
  useViewBadge(segment && effectivePinOn ? true : null);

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
  } = useCardHeaderLayout(segmentId);

  const mode = segment?.mode || "switch";
  const pin = segment?.pin || "";

  const buttonProps = useSegmentButtonProps({
    mode,
    pin,
    isPinOn: effectivePinOn,
    onTogglePin: handleTogglePinOptimistic,
    onSetPinState: handleSetPinStateOptimistic,
  });

  const { countdown } = useAutoOffTimer({
    isPinOn: effectivePinOn,
    autoOff: segment?.auto_off,
    mode,
    pin,
    onSetPinState,
  });

  if (!segment) {
    return (
      <div
        dir="rtl"
        className="flex size-full items-center justify-center p-4 text-center text-xs text-text-muted"
      >
        این قطعه از داشبورد حذف شده است.
      </div>
    );
  }

  const isUltraCompact = view.size.width < 170 || view.size.height < 110;
  const isCompact = view.size.width < 235 || view.size.height < 140;

  if (segment.type === "placeholder") {
    return (
      <TrellisPlaceholderView
        segmentId={segment.id}
        isUltraCompact={isUltraCompact}
        onRemoveSegment={onRemoveSegment}
        {...(onSetupPlaceholder !== undefined ? { onSetupPlaceholder } : {})}
      />
    );
  }

  const activeSurfaceClass = getTrellisSurfaceClass(effectivePinOn);

  const autoOffMenuProps = {
    showAutoOffMenu,
    setShowAutoOffMenu,
    autoOffButtonRef,
    autoOffMenuRef,
  };

  return (
    <div dir="rtl" className="relative flex size-full select-none flex-col p-2">
      <Card
        className={`@container/segment relative flex size-full flex-col justify-between !gap-0 !overflow-visible !p-0 !ring-0 border transition-[border-color,background-color] duration-200 ${activeSurfaceClass}`}
        style={{ ...CARD_SPACING_STYLE, ...personalizationStyle }}
      >
        <div
          className="absolute top-2.5 end-2.5 z-20 flex items-center gap-1"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <SegmentActions
            segment={segment}
            isPinOn={effectivePinOn}
            isUltraCompact={isUltraCompact}
            isCompact={isCompact}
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
        </div>

        <CardBody
          segment={segment}
          isPinOn={effectivePinOn}
          isCompact={isCompact}
          isUltraCompact={isUltraCompact}
          mode={mode}
          buttonProps={buttonProps}
          animationsEnabled={animationsEnabled}
          countdown={countdown}
        />
      </Card>
    </div>
  );
}
