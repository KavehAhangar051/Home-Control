"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useOptionalDashboardActions } from "@/features/dashboard";
import { AnalogCardGaugePanel } from "@/features/iot/components/analog-display/AnalogCardGaugePanel";
import { AnalogMeter } from "@/features/iot/components/analog-display/AnalogMeter";
import { resolveAnalogDisplay } from "@/features/iot/components/analog-display/resolveAnalogDisplay";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { getSegmentTileDensity } from "../core/segmentTileDensity";
import type { SegmentData } from "../core/types";

const STOP_POINTER_DOWN = (event: React.PointerEvent<HTMLDivElement>) => {
  event.stopPropagation();
};

interface AnalogInputBodyProps {
  segment: SegmentData;
  isPinOn: boolean;
  isCompact?: boolean;
  isUltraCompact?: boolean;
  hasExternalHeader?: boolean;
  compactDisplay?: boolean;
  animationsEnabled?: boolean;
}

/**
 * Dashboard card surface for analog inputs. Reading, unit, decimals, range,
 * zones, and the choice between a text readout and a dial all come from one
 * shared display model, so the card matches the analytics views exactly.
 */
function AnalogInputBody({
  segment,
  // Analog inputs are read-only: the card never toggles the pin, but CardBody
  // keeps passing it so every body shares one prop contract.
  isPinOn: _isPinOn,
  isCompact = false,
  isUltraCompact = false,
  hasExternalHeader = false,
  compactDisplay = false,
  animationsEnabled = true,
}: AnalogInputBodyProps) {
  const dashboard = useOptionalDashboardActions();
  const dashboardReduced = useDashboardReducedMotion();
  const shouldAnimate = animationsEnabled && !dashboardReduced;
  const handleReadAnalogInput = dashboard?.handleReadAnalogInput;
  const liveAnalogValue = useIoTStore((s) => s.pinsAnalogValue[segment.pin]);
  const liveResolution = useIoTStore((s) => s.pinsPwmResolution[segment.pin]);

  const display = useMemo(
    () => resolveAnalogDisplay(segment, liveResolution),
    [liveResolution, segment],
  );

  const rawAdc = (() => {
    if (liveAnalogValue !== undefined && Number.isFinite(liveAnalogValue)) return liveAnalogValue;
    if (Number.isFinite(segment.analogValue)) return Number(segment.analogValue);

    return null;
  })();

  const displayValue = display.toDisplay(rawAdc);
  const hasReading = displayValue !== null;
  const displayText = display.format(displayValue);

  const isAlertHigh =
    displayValue !== null &&
    display.profile.highThreshold !== null &&
    displayValue >= display.profile.highThreshold;

  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current !== null) clearTimeout(refreshTimerRef.current);
    };
  }, []);

  const handleInstantRead = useCallback(() => {
    if (!segment.pin || !handleReadAnalogInput) return;
    handleReadAnalogInput(segment.pin);
    setIsRefreshing(true);

    if (refreshTimerRef.current !== null) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      setIsRefreshing(false);
    }, 450);
  }, [handleReadAnalogInput, segment.pin]);

  const SegmentIcon = getSegmentIcon(segment.icon);
  const density = getSegmentTileDensity(isUltraCompact, isCompact, hasExternalHeader);
  const showEmojiIcon = Boolean(segment.icon) && !hasIcon(segment.icon);
  const radiusClass = hasExternalHeader ? "rounded-none rounded-b-[15px]" : "rounded-xl";
  const topRowInsetClass = hasExternalHeader ? "" : "pe-24";

  const gaugeIcon = useMemo(
    () =>
      showEmojiIcon ? (
        <span className="text-sm leading-none">{segment.icon}</span>
      ) : (
        React.createElement(SegmentIcon, { className: "size-4", strokeWidth: 1.5 })
      ),
    [SegmentIcon, segment.icon, showEmojiIcon],
  );

  const surfaceTone = isAlertHigh
    ? "bg-accent3-transparent text-text-primary dark:shadow-[inset_0_1px_0_var(--edge-highlight)]"
    : "bg-transparent text-text-primary";

  const badgeTone = isAlertHigh
    ? "bg-accent3 text-accent3-foreground dark:shadow-[inset_0_1px_0_var(--edge-highlight-strong)]"
    : "bg-secondary text-text-secondary border border-border-color";

  if (compactDisplay) {
    return (
      <div
        role="status"
        aria-label={`${segment.title}: ${displayText} ${display.unit}`}
        className="flex size-full items-center justify-center gap-2 rounded-xl px-3 pb-2 pt-5 text-text-primary"
      >
        <span className="block min-w-0 truncate text-sm font-semibold" title={segment.title}>
          {segment.title}
        </span>
        <span className="shrink-0 font-mono text-base font-bold tabular-nums" dir="ltr">
          {displayText}
          <span className="ms-1 text-xs font-medium text-text-secondary">{display.unit}</span>
        </span>
      </div>
    );
  }

  if (display.displayMode === "gauge") {
    return (
      <AnalogCardGaugePanel
        display={display}
        value={displayValue}
        title={segment.title}
        icon={gaugeIcon}
        isAlertHigh={isAlertHigh}
        isRefreshing={isRefreshing}
        isCompact={isCompact}
        isUltraCompact={isUltraCompact}
        animationsEnabled={animationsEnabled}
        onRefresh={handleInstantRead}
      />
    );
  }

  return (
    <div
      data-animate-icon-parent
      className={`flex size-full flex-col justify-between text-start transition-[background-color,border-color,color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${radiusClass} ${density.container} ${surfaceTone}`}
    >
      <div
        className={`flex w-full min-w-0 items-center gap-2.5 @sm/segment:gap-3 ${topRowInsetClass}`}
      >
        <div
          aria-hidden="true"
          className={`flex shrink-0 items-center justify-center rounded-lg transition-colors duration-150 ${density.badge} ${badgeTone}`}
        >
          {showEmojiIcon ? (
            <span className="flex size-5 items-center justify-center text-sm leading-none">
              {segment.icon}
            </span>
          ) : (
            React.createElement(SegmentIcon, { className: density.icon, strokeWidth: 1.5 })
          )}
        </div>

        <div className="min-w-0 flex-1 text-start">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 @xs/segment:flex-nowrap">
            <span
              className={`min-w-0 truncate font-sans font-medium leading-snug text-text-primary ${density.title}`}
            >
              {segment.title}
            </span>
            <div className="flex shrink-0 items-baseline gap-1 font-mono tabular-nums" dir="ltr">
              <span
                className={`font-semibold ${isUltraCompact ? "text-micro" : "text-sm"} ${
                  isAlertHigh
                    ? "text-accent3"
                    : hasReading
                      ? "text-text-primary"
                      : "text-text-muted"
                }`}
              >
                {displayText}
              </span>
              <span className="text-nano font-medium text-text-muted">{display.unit}</span>
            </div>
          </div>
        </div>
      </div>

      <div
        className={`flex w-full items-center gap-2 ${hasExternalHeader || isCompact || isUltraCompact ? "pt-1.5" : "pt-2.5"}`}
        onPointerDown={STOP_POINTER_DOWN}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <meter
            className="sr-only"
            min={display.min}
            max={display.max}
            value={displayValue ?? display.min}
            aria-label={`مقدار تفسیرشده ${segment.title}`}
            aria-valuetext={`${displayText} ${display.unit}`}
          />
          <Tooltip>
            <TooltipTrigger
              render={
                <div dir="ltr" className="w-full">
                  <AnalogMeter
                    display={display}
                    value={displayValue}
                    thickness={isUltraCompact ? 8 : 10}
                    animationsEnabled={shouldAnimate}
                    className="w-full"
                  />
                </div>
              }
            />
            <TooltipContent>
              {`${displayText} ${display.unit} · ${display.spanText}`}
            </TooltipContent>
          </Tooltip>
        </div>

        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={handleInstantRead}
                aria-label={`خواندن آنی ${segment.title}`}
                className={`flex shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-lg border border-border-color bg-secondary p-0 text-text-secondary transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:border-accent3/60 hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 size-11 min-h-11 min-w-11`}
              >
                <RefreshCw
                  className={`${isUltraCompact ? "size-3" : "size-3.5"} ${isRefreshing ? "animate-spin text-accent3" : ""}`}
                  strokeWidth={2}
                />
              </button>
            }
          />
          <TooltipContent>خواندن آنی مقدار سنسور (0x0D)</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}

export default React.memo(AnalogInputBody);
