import React, { type ComponentPropsWithoutRef } from "react";
import { isAnalogInputSegment } from "@/features/iot/utils/analogInput";
import { isAnalogOutputSegment } from "@/features/iot/utils/analogOutput";
import { formatSegmentPinLabel } from "@/features/iot/utils/auxNodeUtils";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { getSegmentTileDensity } from "../core/segmentTileDensity";
import type { SegmentData } from "../core/types";
import AnalogInputBody from "./AnalogInputBody";
import AnalogOutputBody from "./AnalogOutputBody";
import PinToggle from "./PinToggle";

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

interface CardBodyProps {
  segment: SegmentData;
  isPinOn: boolean;
  isCompact: boolean;
  isUltraCompact: boolean;
  hasExternalHeader?: boolean;
  isMobileTwoCol?: boolean;
  densityFactor?: number;
  mode: "switch" | "push";
  buttonProps: PinToggleButtonProps;
  animationsEnabled?: boolean;
  countdown?: number | null;
  compactDisplay?: boolean;
  orientation?: "horizontal" | "vertical";
}

function InputSegmentBody({
  segment,
  isPinOn,
  isCompact = false,
  isUltraCompact = false,
  hasExternalHeader = false,
  compactDisplay = false,
}: {
  segment: SegmentData;
  isPinOn: boolean;
  isCompact?: boolean;
  isUltraCompact?: boolean;
  hasExternalHeader?: boolean;
  compactDisplay?: boolean;
}) {
  const SegmentIcon = getSegmentIcon(segment.icon);
  const density = getSegmentTileDensity(isUltraCompact, isCompact, hasExternalHeader);
  const isSmallTrack = isCompact || isUltraCompact;
  const showSegmentSettingsMenus = usePreferencesStore((state) => state.showSegmentSettingsMenus);

  const customInputStatusText = (
    isPinOn ? segment.stateLabels?.active : segment.stateLabels?.inactive
  )?.trim();

  const inputStatusText = customInputStatusText || (isPinOn ? "فعال" : "غیرفعال");

  const surfaceTone = isPinOn
    ? "bg-accent3-transparent text-text-primary dark:shadow-[inset_0_1px_0_var(--edge-highlight)]"
    : "bg-transparent text-text-primary";

  const badgeTone = isPinOn
    ? "bg-accent3 text-accent3-foreground dark:shadow-[inset_0_1px_0_var(--edge-highlight-strong)]"
    : "bg-secondary text-text-secondary border border-border-color";

  const inputBadgeSize = isSmallTrack ? "h-5 px-2 text-micro" : "h-6 px-2.5 text-xs";

  const inputBadgeTone = isPinOn
    ? "bg-accent3 text-accent3-foreground border-accent3"
    : "bg-secondary text-text-secondary border-border-color";

  const showEmojiIcon = Boolean(segment.icon) && !hasIcon(segment.icon);
  const radiusClass = hasExternalHeader ? "rounded-none rounded-b-[15px]" : "rounded-xl";
  const topRowInsetClass = hasExternalHeader ? "" : "pe-24";

  if (compactDisplay) {
    return (
      <div
        role="status"
        aria-label={`${segment.title}: ${inputStatusText}`}
        className={`flex size-full items-center justify-center gap-2 rounded-xl px-3 py-5 text-center text-text-primary ${surfaceTone}`}
      >
        <span className="block min-w-0 truncate text-sm font-semibold" title={segment.title}>
          {segment.title}
        </span>
        <span className="shrink-0 rounded-md border border-border-color/70 bg-secondary/70 px-2 py-1 text-xs font-medium">
          {inputStatusText}
        </span>
      </div>
    );
  }

  return (
    <div
      data-animate-icon-parent
      className={`flex flex-col justify-between size-full text-start transition-[background-color,border-color,color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${radiusClass} ${density.container} ${surfaceTone}`}
    >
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
            className={`block font-sans font-medium text-text-primary truncate leading-snug ${density.title}`}
          >
            {segment.title}
          </span>
        </div>
      </div>

      <div
        className={`flex items-center justify-between w-full gap-2 ${
          hasExternalHeader || isSmallTrack ? "pt-1" : "pt-2"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 text-start">
          <span
            className={`size-2 rounded-full shrink-0 transition-colors duration-150 ${
              isPinOn ? "bg-success" : "bg-text-muted opacity-45"
            }`}
          />
          <span
            className={`font-sans font-medium tabular-nums truncate ${
              isUltraCompact ? "text-micro" : "text-xs"
            } ${isPinOn ? "text-text-primary" : "text-text-muted"}`}
          >
            {inputStatusText}
          </span>
          {!isUltraCompact && showSegmentSettingsMenus && (
            <span
              className="rounded border border-accent4/30 bg-accent4-transparent px-1.5 py-0.5 font-mono text-micro font-medium tabular-nums text-accent4 shrink-0"
              dir="ltr"
            >
              {formatSegmentPinLabel(segment, isCompact)}
            </span>
          )}
        </div>

        <span
          className={`inline-flex items-center justify-center rounded-md font-sans font-medium shrink-0 border transition-colors duration-150 ${inputBadgeSize} ${inputBadgeTone}`}
        >
          ورودی
        </span>
      </div>
    </div>
  );
}

function CardBody({
  segment,
  isPinOn,
  isCompact,
  isUltraCompact,
  hasExternalHeader = false,
  mode,
  buttonProps,
  animationsEnabled = true,
  countdown,
  compactDisplay = false,
  orientation = "horizontal",
}: CardBodyProps) {
  const handleAnalogPowerToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (buttonProps.onClick) {
      buttonProps.onClick(e);
    }
  };

  return (
    <div className="size-full min-h-0 flex-1 flex items-stretch">
      {segment.type === "input" ? (
        <InputSegmentBody
          segment={segment}
          isPinOn={isPinOn}
          isCompact={isCompact}
          isUltraCompact={isUltraCompact}
          hasExternalHeader={hasExternalHeader}
          compactDisplay={compactDisplay}
        />
      ) : isAnalogInputSegment(segment) ? (
        <AnalogInputBody
          segment={segment}
          isPinOn={isPinOn}
          isCompact={isCompact}
          isUltraCompact={isUltraCompact}
          hasExternalHeader={hasExternalHeader}
          compactDisplay={compactDisplay}
          animationsEnabled={animationsEnabled}
        />
      ) : isAnalogOutputSegment(segment) ? (
        <AnalogOutputBody
          segment={segment}
          isPinOn={isPinOn}
          isCompact={isCompact}
          isUltraCompact={isUltraCompact}
          hasExternalHeader={hasExternalHeader}
          {...(countdown !== undefined ? { countdown } : {})}
          onTogglePower={handleAnalogPowerToggle}
          {...(buttonProps.onPointerDown !== undefined
            ? { onPowerPointerDown: buttonProps.onPointerDown }
            : {})}
          pending={"data-pin-pending" in buttonProps && buttonProps["data-pin-pending"] === "true"}
          compactDisplay={compactDisplay}
          orientation={orientation}
        />
      ) : (
        <PinToggle
          segment={segment}
          isPinOn={isPinOn}
          mode={mode}
          buttonProps={buttonProps}
          animationsEnabled={animationsEnabled}
          isCompact={isCompact}
          isUltraCompact={isUltraCompact}
          hasExternalHeader={hasExternalHeader}
          {...(countdown !== undefined ? { countdown } : {})}
          compactDisplay={compactDisplay}
          orientation={orientation}
        />
      )}
    </div>
  );
}

export default React.memo(CardBody);
