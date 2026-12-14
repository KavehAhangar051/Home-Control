"use client";

import { useReducedMotion } from "motion/react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useOptionalDashboardActions } from "@/features/dashboard";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import type { AnalogGaugeTone } from "@/features/iot/utils/analogInput";
import {
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  normalizeAdcThresholds,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { getSegmentTileDensity } from "../core/segmentTileDensity";
import type { SegmentData } from "../core/types";
import { CompactAnalogGauge } from "./custom-gauge";
import TemperatureGauge from "./TemperatureGauge";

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

function AnalogInputBody({
  segment,
  isPinOn,
  isCompact = false,
  isUltraCompact = false,
  hasExternalHeader = false,
  compactDisplay = false,
  animationsEnabled = true,
}: AnalogInputBodyProps) {
  const dashboard = useOptionalDashboardActions();
  const dashboardReduced = useDashboardReducedMotion();
  const systemReduced = useReducedMotion();
  const shouldAnimate = animationsEnabled && !dashboardReduced && systemReduced !== true;
  const handleReadAnalogInput = dashboard?.handleReadAnalogInput;
  const showSegmentSettingsMenus = usePreferencesStore((state) => state.showSegmentSettingsMenus);
  const liveAnalogValue = useIoTStore((s) => s.pinsAnalogValue[segment.pin]);
  const liveResolution = useIoTStore((s) => s.pinsPwmResolution[segment.pin]);

  const resolution = clampAdcResolution(liveResolution ?? segment.adcResolution);
  const maxVal = getAdcMaxValue(resolution);
  const rawValue = clampAdcValue(liveAnalogValue ?? segment.analogValue ?? 0, resolution);

  const interpretation = useMemo(
    () =>
      normalizeAnalogInputInterpretation(
        segment.analogInterpretation,
        segment.analogInputSource ?? "sensor",
        resolution,
      ),
    [segment.analogInterpretation, segment.analogInputSource, resolution],
  );

  const displayRange = useMemo(
    () => getAnalogInputDisplayRange(interpretation, resolution),
    [interpretation, resolution],
  );

  const displayValue = analogInputRawToDisplayValue(rawValue, interpretation, resolution);
  const rangeSpan = displayRange.max - displayRange.min || 1;

  const displayPercent = Math.min(
    100,
    Math.max(0, ((displayValue - displayRange.min) / rangeSpan) * 100),
  );

  const displayText =
    displayRange.precision > 0
      ? displayValue.toFixed(displayRange.precision)
      : String(Math.round(displayValue));

  const { adcHighThreshold, adcLowThreshold } = normalizeAdcThresholds(
    segment.adcHighThreshold,
    segment.adcLowThreshold,
    resolution,
  );

  const hasThreshold = adcHighThreshold > 0;
  const highPct = hasThreshold ? Math.min(100, Math.max(0, (adcHighThreshold / maxVal) * 100)) : 0;

  const lowPct = hasThreshold
    ? Math.min(highPct, Math.max(0, (adcLowThreshold / maxVal) * 100))
    : 0;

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
  const isAlertHigh = hasThreshold && isPinOn;

  const gaugeIcon = useMemo(
    () =>
      showEmojiIcon ? (
        <span className="text-sm leading-none">{segment.icon}</span>
      ) : (
        React.createElement(SegmentIcon, { className: "size-4", strokeWidth: 1.5 })
      ),
    [SegmentIcon, segment.icon, showEmojiIcon],
  );

  const meterFillStyle = useMemo(
    () => ({ transform: `scaleX(${displayPercent / 100})` }),
    [displayPercent],
  );

  const thresholdBandStyle = useMemo(
    () => ({ left: `${lowPct}%`, width: `${highPct - lowPct}%` }),
    [lowPct, highPct],
  );

  const surfaceTone = isAlertHigh
    ? "bg-accent3-transparent text-text-primary dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
    : "bg-transparent text-text-primary";

  const badgeTone = isAlertHigh
    ? "bg-accent3 text-accent3-foreground dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]"
    : "bg-secondary text-text-secondary border border-border-color";

  if (compactDisplay) {
    return (
      <div
        role="status"
        aria-label={`${segment.title}: ${displayText} ${displayRange.unit}`}
        className="flex size-full items-center justify-center gap-2 rounded-xl px-3 pb-2 pt-5 text-text-primary"
      >
        <span className="block min-w-0 truncate text-sm font-semibold" title={segment.title}>
          {segment.title}
        </span>
        <span className="shrink-0 font-mono text-base font-bold tabular-nums" dir="ltr">
          {displayText}
          <span className="ms-1 text-xs font-medium text-text-secondary">{displayRange.unit}</span>
        </span>
      </div>
    );
  }

  if (interpretation.model === "lm35" && interpretation.displayMode === "gauge") {
    const activeRange = segment.rule?.analogRanges?.find((range) => {
      const min = Math.min(range.minValue, range.maxValue);
      const max = Math.max(range.minValue, range.maxValue);

      return range.enabled !== false && rawValue >= min && rawValue <= max;
    });

    const activeTone: AnalogGaugeTone | undefined =
      activeRange?.gaugeTone ?? (activeRange ? "success" : undefined);

    return (
      <TemperatureGauge
        title={segment.title}
        value={displayValue}
        gaugeTitle={interpretation.gaugeTitle}
        gaugeUnit={interpretation.gaugeUnit}
        gaugeDecimals={interpretation.gaugeDecimals}
        gaugeRange={interpretation.gaugeRange}
        gaugeStartAngle={interpretation.gaugeStartAngle}
        gaugeEndAngle={interpretation.gaugeEndAngle}
        gaugeTickCount={interpretation.gaugeTickCount}
        activeTone={activeTone}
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
      className={`flex flex-col justify-between size-full text-start transition-[background-color,border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${radiusClass} ${density.container} ${surfaceTone}`}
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
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-w-0 @xs/segment:flex-nowrap">
            <span
              className={`min-w-0 truncate font-sans font-medium text-text-primary leading-snug ${density.title}`}
            >
              {segment.title}
            </span>
            {interpretation.displayMode === "gauge" ? (
              <div className="flex shrink-0 items-center gap-1.5" dir="ltr">
                <div className={isUltraCompact ? "h-7 w-12 shrink-0" : "h-9 w-16 shrink-0"}>
                  <CompactAnalogGauge
                    value={displayValue}
                    min={displayRange.min}
                    max={displayRange.max}
                    ariaLabel={`${displayText} ${displayRange.unit}`}
                    isAlertHigh={isAlertHigh}
                    animationsEnabled={shouldAnimate}
                  />
                </div>
                <span
                  className={`font-mono font-bold tabular-nums ${isUltraCompact ? "text-[10px]" : "text-xs"}`}
                >
                  {displayText}{" "}
                  <span className="text-[9px] font-medium text-text-muted">
                    {displayRange.unit}
                  </span>
                </span>
              </div>
            ) : (
              <div className="flex items-baseline gap-1 shrink-0 font-mono tabular-nums" dir="ltr">
                <span
                  className={`font-semibold ${isUltraCompact ? "text-[11px]" : "text-sm"} ${isAlertHigh ? "text-accent3" : "text-text-primary"}`}
                >
                  {displayText}
                </span>
                <span className="text-[10px] font-medium text-text-muted">{displayRange.unit}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div
        className={`flex items-center gap-2 w-full ${hasExternalHeader || isCompact || isUltraCompact ? "pt-1.5" : "pt-2.5"}`}
        onPointerDown={STOP_POINTER_DOWN}
      >
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          <meter
            className="sr-only"
            min={displayRange.min}
            max={displayRange.max}
            value={displayValue}
            aria-label={`مقدار تفسیرشده ${segment.title}`}
            aria-valuetext={`${displayText} ${displayRange.unit}`}
          />
          {interpretation.displayMode === "text" && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <div
                    dir="ltr"
                    aria-hidden="true"
                    className={`relative w-full overflow-hidden rounded-md border border-border-color bg-secondary ${isUltraCompact ? "h-2.5" : "h-3"}`}
                  >
                    <div
                      className={`h-full w-full origin-left transition-[transform,background-color] duration-200 ease-out ${isAlertHigh ? "bg-accent3" : "bg-accent3/75"}`}
                      style={meterFillStyle}
                    />
                    {showSegmentSettingsMenus && hasThreshold && highPct > lowPct && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 bg-warning/25 border-x border-warning/70"
                        style={thresholdBandStyle}
                      />
                    )}
                  </div>
                }
              />
              {showSegmentSettingsMenus ? (
                <TooltipContent>{`مقدار: ${displayText} ${displayRange.unit}`}</TooltipContent>
              ) : null}
            </Tooltip>
          )}
        </div>

        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={handleInstantRead}
                aria-label={`خواندن آنی ${segment.title}`}
                className={`flex shrink-0 items-center justify-center rounded-lg border border-border-color bg-secondary text-text-secondary transition-[background-color,border-color,color,transform] duration-150 hover:border-accent3/60 hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer touch-manipulation size-11 min-h-11 min-w-11`}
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
