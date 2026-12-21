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
  orientation?: "horizontal" | "vertical";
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
  orientation = "horizontal",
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

  if (orientation === "vertical") {
    const activeLabel = segment.stateLabels?.active?.trim() || "روشن";
    const inactiveLabel = segment.stateLabels?.inactive?.trim() || "خاموش";

    return (
      <Toggle
        pressed={isPinOn}
        {...buttonProps}
        data-toggle-orientation="vertical"
        aria-label={ariaLabel}
        className={`switch-toggle group/tile relative flex size-full flex-col items-center justify-between gap-2 px-2 py-3 text-center whitespace-normal font-sans transition-[background-color,border-color,color,scale] duration-100 active:duration-0 ease-[var(--ease-out)] motion-reduce:transition-none motion-safe:active:not-disabled:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer touch-manipulation ${radiusClass} ${surfaceTone}`}
      >
        <div
          aria-hidden="true"
          className={`flex size-10 items-center justify-center rounded-xl transition-colors duration-150 shrink-0 ${badgeTone}`}
        >
          {showEmojiIcon ? (
            <span className="text-base leading-none flex items-center justify-center size-5">
              {segment.icon}
            </span>
          ) : (
            React.createElement(SegmentIcon, { className: "size-5", strokeWidth: 1.6 })
          )}
        </div>

        <span
          title={segment.title}
          className="line-clamp-2 w-full font-sans text-xs font-medium leading-snug text-text-primary"
        >
          {segment.title}
        </span>

        <div className="flex flex-col items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`relative inline-flex h-11 w-6 items-center justify-center rounded-full border transition-colors duration-150 ${
              isPinOn
                ? "border-accent3 bg-accent3/25"
                : "border-border-color bg-secondary"
            }`}
          >
            <span
              className={`size-4 rounded-full shadow-xs transition-transform duration-150 motion-reduce:transition-none ${
                isPinOn
                  ? "translate-y-[-9px] bg-accent3"
                  : "translate-y-[9px] bg-text-muted/65"
              }`}
            />
          </span>
          <span
            className={`text-[10px] font-semibold tabular-nums ${
              isPinOn ? "text-accent3" : "text-text-muted"
            }`}
          >
            {countdown !== null && countdown !== undefined
              ? `${countdown}s`
              : mode === "push"
                ? isPinOn
                  ? "فعال"
                  : "شستی"
                : isPinOn
                  ? activeLabel
                  : inactiveLabel}
          </span>
        </div>
      </Toggle>
    );
  }

  if (compactDisplay) {
    return (
      <Toggle
        pressed={isPinOn}
        {...buttonProps}
        aria-label={ariaLabel}
        className={`switch-toggle flex size-full items-center justify-center rounded-xl px-3 py-5 text-center font-sans text-sm font-semibold text-text-primary transition-[background-color,color,scale] duration-100 active:duration-0 ease-[var(--ease-out)] motion-reduce:transition-none motion-safe:active:not-disabled:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer touch-manipulation ${surfaceTone}`}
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
      className={`switch-toggle group/tile relative flex flex-col items-stretch justify-between size-full text-start whitespace-normal font-sans transition-[background-color,border-color,color,scale] duration-100 active:duration-0 ease-[var(--ease-out)] motion-reduce:transition-none motion-safe:active:not-disabled:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer touch-manipulation ${radiusClass} ${density.container} ${surfaceTone}`}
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
