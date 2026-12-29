import { m } from "motion/react";
import React, { useMemo } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Card } from "@/components/ui/card";
import { SPRING_LAYOUT, TRANSITION_ENTER_STANDARD, TRANSITION_EXIT_STANDARD } from "@/lib/ease";
import type { SortableSegmentCardProps } from "../core/types";
import { EMPTY_PERSONALIZATION_STYLE } from "../hooks/segmentPersonalizationStyle";
import { useAutoOffTimer } from "../hooks/useAutoOffTimer";
import { useOptimisticPinState } from "../hooks/useOptimisticPinState";
import useSegmentButtonProps from "../hooks/useSegmentButtonProps";
import { useSegmentPersonalizationStyle } from "../hooks/useSegmentPersonalizationStyle";
import CardBody from "./CardBody";
import CardHeader from "./CardHeader";

interface ActiveCardProps
  extends Omit<SortableSegmentCardProps, "onSetupPlaceholder" | "isLoadingIoT"> {
  isCompact: boolean;
  isUltraCompact: boolean;
  isMobileTwoCol?: boolean;
  densityFactor?: number;
  handleRef?: React.RefCallback<HTMLElement>;
}

const CARD_MOTION_TRANSITION = {
  ...TRANSITION_ENTER_STANDARD,
  layout: SPRING_LAYOUT,
} as const;

const INSTANT_TRANSITION = { duration: 0 } as const;
const INSTANT_EXIT = { opacity: 0, transition: INSTANT_TRANSITION } as const;

const CARD_MOTION_INITIAL = { opacity: 0, y: 10, scale: 0.98 } as const;
const CARD_MOTION_ANIMATE = { opacity: 1, y: 0, scale: 1 } as const;

const CARD_MOTION_EXIT = {
  opacity: 0,
  y: -8,
  scale: 0.98,
  transition: TRANSITION_EXIT_STANDARD,
} as const;

// SAFETY: React CSSProperties supports string-prefixed custom properties
const CARD_SPACING_STYLE: React.CSSProperties = Object.freeze({
  "--card-spacing": "0px",
}) as React.CSSProperties;

function ActiveCard({
  segment,
  isPinOn = false,
  onRemove,
  onTogglePin,
  onSetPinState,
  onUpdateSegmentMode,
  onUpdateSegmentAutoOff,
  groupMaxCols,
  animationsEnabled = true,
  isCompact,
  isUltraCompact,
  isMobileTwoCol,
  densityFactor,
  handleRef,
}: ActiveCardProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const shouldAnimate = animationsEnabled && !dashboardReduced;
  const mode = segment.mode || "switch";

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
      ...(onSetPinState !== undefined ? { onSetPinState } : {}),
    });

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
    ...(onSetPinState !== undefined ? { onSetPinState } : {}),
  });

  const activeSurfaceClass = effectivePinOn
    ? "border-accent3 bg-card-bg dark:shadow-[inset_0_1px_0_var(--edge-highlight)]"
    : "border-border-color bg-card-bg hover:border-accent3/45 dark:shadow-[inset_0_1px_0_var(--edge-highlight-soft)]";

  return (
    <m.div
      layout={shouldAnimate ? "position" : false}
      transition={shouldAnimate ? CARD_MOTION_TRANSITION : INSTANT_TRANSITION}
      initial={shouldAnimate ? CARD_MOTION_INITIAL : false}
      animate={CARD_MOTION_ANIMATE}
      exit={shouldAnimate ? CARD_MOTION_EXIT : INSTANT_EXIT}
      className="relative h-full select-none"
    >
      <Card
        className={`@container/segment group relative flex h-full flex-col justify-between !overflow-visible !gap-0 !rounded-xl !p-0 !ring-0 border transition-[border-color,background-color] duration-150 ease-[var(--ease-out)] ${activeSurfaceClass}`}
        style={cardStyle}
      >
        <CardHeader
          segment={segment}
          isPinOn={effectivePinOn}
          isUltraCompact={isUltraCompact}
          isCompact={isCompact}
          mode={mode}
          onRemove={onRemove}
          {...(onUpdateSegmentMode !== undefined ? { onUpdateSegmentMode } : {})}
          {...(handleRef !== undefined ? { handleRef } : {})}
          countdown={countdown}
          {...(onUpdateSegmentAutoOff !== undefined ? { onUpdateSegmentAutoOff } : {})}
          {...(groupMaxCols !== undefined ? { groupMaxCols } : {})}
        />

        <CardBody
          segment={segment}
          isPinOn={effectivePinOn}
          isCompact={isCompact}
          isUltraCompact={isUltraCompact}
          {...(isMobileTwoCol !== undefined ? { isMobileTwoCol } : {})}
          {...(densityFactor !== undefined ? { densityFactor } : {})}
          mode={mode}
          buttonProps={buttonProps}
          animationsEnabled={shouldAnimate}
          countdown={countdown}
        />
      </Card>
    </m.div>
  );
}

export default React.memo(ActiveCard, (prev, next) => {
  return (
    prev.segment === next.segment &&
    prev.isPinOn === next.isPinOn &&
    prev.isCompact === next.isCompact &&
    prev.isUltraCompact === next.isUltraCompact &&
    prev.isMobileTwoCol === next.isMobileTwoCol &&
    prev.densityFactor === next.densityFactor &&
    prev.parentGroupsCols === next.parentGroupsCols &&
    prev.groupMaxCols === next.groupMaxCols &&
    prev.animationsEnabled === next.animationsEnabled
  );
});
