import React, { type ComponentPropsWithoutRef } from "react";
import { Toggle } from "@/components/ui/toggle";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { getSegmentTileDensity } from "../core/segmentTileDensity";
import type { SegmentData } from "../core/types";
import CardFooter from "./CardFooter";

type PinToggleButtonProps = Pick<
  ComponentPropsWithoutRef<"button">,
  | "onClick"
  | "onPointerDown"
  | "onPointerUp"
  | "onPointerLeave"
  | "onPointerCancel"
  | "onLostPointerCapture"
  | "aria-busy"
> & { "data-pin-pending"?: string };

interface PinToggleProps {
  segment: SegmentData;
  isPinOn: boolean;
  buttonProps: PinToggleButtonProps;
  animationsEnabled?: boolean;
  isCompact?: boolean;
  isUltraCompact?: boolean;
  hasExternalHeader?: boolean;
  mode?: "switch" | "push";
  countdown?: number | null;
  compactDisplay?: boolean;
}

function getPinToggleAriaLabel(
  segment: SegmentData,
  isPinOn: boolean,
  mode: "switch" | "push",
): string {
  const activeLabel = segment.stateLabels?.active?.trim() || "روشن";
  const inactiveLabel = segment.stateLabels?.inactive?.trim() || "خاموش";

  if (mode === "push") {
    return `${segment.title} - ${isPinOn ? "شستی فعال" : "فشار لحظه‌ای شستی"}`;
  }

  return `${segment.title} - وضعیت ${isPinOn ? activeLabel : inactiveLabel} - تغییر به ${isPinOn ? inactiveLabel : activeLabel}`;
}

/**
 * Full-card tactile Smart Home button built on ReUI's Toggle primitive.
 * Turns the entire segment tile into an easy-to-press touch button for wall panels,
 * tablets, and mobile phones while presenting minimal device identity and live status.
 */
function PinToggle({
  segment,
  isPinOn,
  buttonProps,
  animationsEnabled = true,
  isCompact = false,
  isUltraCompact = false,
  hasExternalHeader = false,
  mode = "switch",
  countdown,
  compactDisplay = false,
}: PinToggleProps) {
  const SegmentIcon = getSegmentIcon(segment.icon);
  const density = getSegmentTileDensity(isUltraCompact, isCompact, hasExternalHeader);
  const ariaLabel = getPinToggleAriaLabel(segment, isPinOn, mode);

  const surfaceTone = isPinOn
    ? "bg-accent3-transparent hover:bg-accent3-transparent aria-pressed:bg-accent3-transparent data-[state=on]:bg-accent3-transparent text-text-primary dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
    : "bg-transparent hover:bg-card-hover-bg aria-pressed:bg-transparent data-[state=on]:bg-transparent text-text-primary";

  const badgeTone = isPinOn
    ? "bg-accent3 text-accent3-foreground dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]"
    : "bg-secondary text-text-secondary border border-border-color";

  const showEmojiIcon = Boolean(segment.icon) && !hasIcon(segment.icon);
  const radiusClass = hasExternalHeader ? "rounded-none rounded-b-[15px]" : "rounded-xl";
  const topRowInsetClass = hasExternalHeader ? "" : "pe-24";

  if (compactDisplay) {
    return (
      <Toggle
        pressed={isPinOn}
        {...buttonProps}
        aria-label={ariaLabel}
        className={`switch-toggle flex size-full items-center justify-center rounded-xl px-3 py-5 text-center font-sans text-sm font-semibold text-text-primary transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer touch-manipulation ${surfaceTone}`}
      >
        <span className="min-w-0 truncate" title={segment.title}>
          {segment.title}
        </span>
      </Toggle>
    );
  }

  return (
    <Toggle
      pressed={isPinOn}
      {...buttonProps}
      aria-label={ariaLabel}
      className={`switch-toggle group/tile relative flex flex-col items-stretch justify-between size-full text-start whitespace-normal font-sans transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer touch-manipulation ${radiusClass} ${density.container} ${surfaceTone}`}
    >
      {/* Top Row: Device Icon Badge & Title */}
      <div
        className={`flex items-center gap-2.5 @sm/segment:gap-3 w-full min-w-0 ${topRowInsetClass}`}
      >
        <div
          aria-hidden="true"
          className={`flex items-center justify-center rounded-lg transition-colors duration-150 shrink-0 ${density.badge} ${badgeTone}`}
        >
          {showEmojiIcon ? (
            <span className="text-sm leading-none flex items-center justify-center size-5">
              {segment.icon}
            </span>
          ) : (
            React.createElement(SegmentIcon, { className: density.icon, strokeWidth: 1.5 })
          )}
        </div>

        <div className="min-w-0 flex-1 text-start">
          <span
            title={segment.title}
            className={`block font-sans font-medium text-text-primary truncate leading-snug ${density.title}`}
          >
            {segment.title}
          </span>
        </div>
      </div>

      {/* Bottom Row: Minimal Status, Pin, Timer & Visual Switch/Push Indicator */}
      <CardFooter
        segment={segment}
        isPinOn={isPinOn}
        mode={mode}
        countdown={countdown}
        animationsEnabled={animationsEnabled}
        isCompact={isCompact}
        isUltraCompact={isUltraCompact}
        hasExternalHeader={hasExternalHeader}
      />
    </Toggle>
  );
}

export default React.memo(PinToggle);
