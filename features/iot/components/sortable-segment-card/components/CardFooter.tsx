import { memo } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { formatSegmentPinLabel } from "@/features/iot/utils/auxNodeUtils";
import { isLightingOutputSegment } from "@/features/iot/utils/outputDevice";
import { useIsSegmentFlashing } from "@/features/lighting";
import type { SegmentData } from "../core/types";

interface CardFooterProps {
  segment: SegmentData;
  isPinOn: boolean;
  mode: "switch" | "push";
  countdown?: number | null;
  animationsEnabled?: boolean;
  isCompact?: boolean;
  isUltraCompact?: boolean;
  hasExternalHeader?: boolean;
}

function getStatusText(
  segment: SegmentData,
  isPinOn: boolean,
  mode: "switch" | "push",
  countdown?: number | null,
): string {
  if (countdown !== null && countdown !== undefined) {
    return `${countdown} ثانیه تا خاموشی`;
  }

  if (mode === "push") {
    return "شستی لحظه‌ای";
  }

  return isPinOn
    ? segment.stateLabels?.active?.trim() || "روشن"
    : segment.stateLabels?.inactive?.trim() || "خاموش";
}

function getStatusDotClass(
  isPinOn: boolean,
  mode: "switch" | "push",
  animationsEnabled: boolean,
): string {
  if (!isPinOn) return "bg-text-muted opacity-45";

  return mode === "push" ? `bg-accent3${animationsEnabled ? " animate-ping" : ""}` : "bg-success";
}

function PushModeBadge({ isPinOn, isSmallTrack }: { isPinOn: boolean; isSmallTrack: boolean }) {
  const sizeClass = isSmallTrack ? "h-5 px-2 text-[11px]" : "h-6 px-2.5 text-xs";

  const toneClass = isPinOn
    ? "bg-accent3 text-accent3-foreground border-accent3"
    : "bg-secondary text-text-secondary border-border-color";

  return (
    <span
      className={`inline-flex items-center justify-center rounded-md font-sans font-medium shrink-0 border transition-colors duration-150 ${sizeClass} ${toneClass}`}
    >
      {isPinOn ? "فعال" : "شستی"}
    </span>
  );
}

function SwitchModeTrack({
  isPinOn,
  isSmallTrack,
  animationsEnabled,
}: {
  isPinOn: boolean;
  isSmallTrack: boolean;
  animationsEnabled: boolean;
}) {
  return (
    <GrainToggleEffect
      value={isPinOn}
      size={isSmallTrack ? "xs" : "sm"}
      onColor="var(--accent3)"
      offColor="var(--input)"
      reducedMotion={!animationsEnabled}
    />
  );
}

/**
 * Renders the bottom status and tactile switch/push indicator row inside the
 * full-card Smart Home button tile.
 */
function CardFooter({
  segment,
  isPinOn,
  mode,
  countdown,
  animationsEnabled = true,
  isCompact = false,
  isUltraCompact = false,
  hasExternalHeader = false,
}: CardFooterProps) {
  const dashboardMotionDisabled = useDashboardReducedMotion();
  const shouldAnimate = animationsEnabled && !dashboardMotionDisabled;
  const autoOffValue = segment.auto_off || 0;
  const isSmallTrack = isCompact || isUltraCompact;
  const showSegmentSettingsMenus = usePreferencesStore((state) => state.showSegmentSettingsMenus);
  const statusText = getStatusText(segment, isPinOn, mode, countdown);
  const dotClass = getStatusDotClass(isPinOn, mode, shouldAnimate);
  const isFlashing = useIsSegmentFlashing(segment.id) && isLightingOutputSegment(segment);

  const showAutoOffBadge =
    showSegmentSettingsMenus &&
    !isUltraCompact &&
    autoOffValue > 0 &&
    (countdown === null || countdown === undefined);

  const hasMetaBadges =
    (!isUltraCompact && showSegmentSettingsMenus) ||
    showAutoOffBadge ||
    (!isUltraCompact && isFlashing);

  return (
    <div
      className={`flex w-full min-w-0 items-center justify-between gap-2 ${
        hasExternalHeader || isSmallTrack ? "pt-1" : "pt-2"
      }`}
    >
      {/* RTL Right: Minimal Live Status + Signature GPIO Keycap Metadata */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 text-start">
        <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
          <span
            className={`size-2 rounded-full shrink-0 transition-[background-color,transform,opacity] duration-200 ${dotClass}`}
          />
          <span
            aria-live={countdown !== null && countdown !== undefined ? "polite" : undefined}
            aria-atomic="true"
            className={`font-sans font-medium tabular-nums min-w-0 break-words @xs/segment:truncate ${
              isUltraCompact ? "text-[11px]" : "text-xs"
            } ${isPinOn ? "text-text-primary" : "text-text-muted"}`}
          >
            {statusText}
          </span>
        </span>
        {hasMetaBadges && (
          <span className="inline-flex flex-wrap items-center gap-1 @max-xs/segment:basis-full">
            {!isUltraCompact && showSegmentSettingsMenus && (
              <span
                className="rounded border border-accent4/30 bg-accent4-transparent px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-accent4 shrink-0"
                dir="ltr"
              >
                {formatSegmentPinLabel(segment, isCompact)}
              </span>
            )}
            {showAutoOffBadge && (
              <span
                className="rounded border border-accent4/35 bg-accent4-transparent px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-accent4 shrink-0"
                dir="ltr"
              >
                {autoOffValue}s
              </span>
            )}
            {!isUltraCompact && isFlashing && (
              <span className="rounded border border-accent3/40 bg-accent3/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent3 shrink-0">
                رقص نور
              </span>
            )}
          </span>
        )}
      </div>

      {/* RTL Left: Clear Visual Switch Track or Push Keycap Indicator */}
      <span className="shrink-0">
        {mode === "push" ? (
          <PushModeBadge isPinOn={isPinOn} isSmallTrack={isSmallTrack} />
        ) : (
          <SwitchModeTrack
            isPinOn={isPinOn}
            isSmallTrack={isSmallTrack}
            animationsEnabled={shouldAnimate}
          />
        )}
      </span>
    </div>
  );
}

export default memo(CardFooter);
