"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { Power } from "@/components/ui/hugeicons-groups/controls";
import { useOptionalDashboardActions } from "@/features/dashboard";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import {
  analogDutyToPercent,
  clampAnalogValue,
  clampPwmResolution,
  getAnalogMaxDuty,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import { formatSegmentPinLabel } from "@/features/iot/utils/auxNodeUtils";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { isLightingOutputSegment } from "@/features/iot/utils/outputDevice";
import { useIsSegmentFlashing } from "@/features/lighting";
import { getSegmentTileDensity } from "../core/segmentTileDensity";
import type { SegmentData } from "../core/types";

const ANALOG_SLIDER_THROTTLE_MS = 100;

const STOP_POINTER_DOWN = (event: React.PointerEvent<HTMLDivElement>) => {
  event.stopPropagation();
};

type AnalogOutputIconProgressStyle = React.CSSProperties & {
  "--analog-output-progress": string;
};

interface AnalogOutputBodyProps {
  segment: SegmentData;
  isPinOn: boolean;
  isCompact?: boolean;
  isUltraCompact?: boolean;
  hasExternalHeader?: boolean;
  countdown?: number | null;
  onTogglePower: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onPowerPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  pending?: boolean;
  compactDisplay?: boolean;
  orientation?: "horizontal" | "vertical";
}

/**
 * Interactive PWM / LEDC dimmer card body for `analog_output` segments.
 * Pairs a fast boolean Power toggle (Opcode `0x01`, restoring `lastNonZeroValue`)
 * with a 100ms-throttled PWM duty slider (Opcode `0x0A` + immediate flush on release).
 */
function AnalogOutputBody({
  segment,
  isPinOn,
  isCompact = false,
  isUltraCompact = false,
  hasExternalHeader = false,
  countdown,
  onTogglePower,
  onPowerPointerDown,
  pending = false,
  compactDisplay = false,
  orientation = "horizontal",
}: AnalogOutputBodyProps) {
  const dashboard = useOptionalDashboardActions();
  const handleSetPinAnalogValue = dashboard?.handleSetPinAnalogValue;
  const showSegmentSettingsMenus = usePreferencesStore((state) => state.showSegmentSettingsMenus);

  const segmentSliderVariant = usePreferencesStore(
    (state) => state.segmentPersonalizations[segment.id]?.sliderVariant,
  );

  const sliderVariantOverride =
    segmentSliderVariant && segmentSliderVariant !== "auto" ? segmentSliderVariant : undefined;

  const isFlashing = useIsSegmentFlashing(segment.id) && isLightingOutputSegment(segment);

  const liveAnalogValue = useIoTStore((s) => s.pinsAnalogValue[segment.pin]);
  const liveLastNonZero = useIoTStore((s) => s.pinsLastNonZeroValue[segment.pin]);
  const liveResolution = useIoTStore((s) => s.pinsPwmResolution[segment.pin]);

  const resolution = clampPwmResolution(liveResolution ?? segment.pwmResolution);
  const maxDuty = getAnalogMaxDuty(resolution);

  const storeDuty =
    liveAnalogValue !== undefined
      ? clampAnalogValue(liveAnalogValue, resolution)
      : isPinOn
        ? clampAnalogValue(liveLastNonZero ?? segment.analogValue ?? maxDuty, resolution)
        : 0;

  const [draftDuty, setDraftDuty] = useState<number | null>(null);
  const lastSentAtRef = useRef(0);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestDraftRef = useRef<number>(storeDuty);

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current !== null) {
        clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    };
  }, []);

  const displayDuty = draftDuty !== null ? draftDuty : storeDuty;
  const effectiveOn = draftDuty !== null ? draftDuty > 0 : isPinOn || storeDuty > 0;
  const percent = analogDutyToPercent(displayDuty, resolution);

  const dispatchThrottledDuty = useCallback(
    (nextDuty: number) => {
      const clamped = clampAnalogValue(nextDuty, resolution);
      latestDraftRef.current = clamped;
      setDraftDuty(clamped);

      if (!handleSetPinAnalogValue || !segment.pin) return;

      const now = Date.now();
      const elapsed = now - lastSentAtRef.current;

      if (elapsed >= ANALOG_SLIDER_THROTTLE_MS) {
        if (pendingTimerRef.current !== null) {
          clearTimeout(pendingTimerRef.current);
          pendingTimerRef.current = null;
        }

        lastSentAtRef.current = now;
        void handleSetPinAnalogValue(segment.pin, clamped, "ui", { persistToCloud: false });
      } else if (pendingTimerRef.current === null) {
        pendingTimerRef.current = setTimeout(() => {
          pendingTimerRef.current = null;
          lastSentAtRef.current = Date.now();
          void handleSetPinAnalogValue(segment.pin, latestDraftRef.current, "ui", {
            persistToCloud: false,
          });
        }, ANALOG_SLIDER_THROTTLE_MS - elapsed);
      }
    },
    [handleSetPinAnalogValue, resolution, segment.pin],
  );

  const commitFinalDuty = useCallback(
    (finalDuty: number) => {
      if (pendingTimerRef.current !== null) {
        clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }

      const clamped = clampAnalogValue(finalDuty, resolution);
      latestDraftRef.current = clamped;
      lastSentAtRef.current = Date.now();
      setDraftDuty(null);

      if (handleSetPinAnalogValue && segment.pin) {
        void handleSetPinAnalogValue(segment.pin, clamped, "ui", { persistToCloud: true });
      }
    },
    [handleSetPinAnalogValue, resolution, segment.pin],
  );

  const handlePowerClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      if (pendingTimerRef.current !== null) {
        clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }

      setDraftDuty(null);
      onTogglePower(e);
    },
    [onTogglePower],
  );

  const formatPercent = useCallback(
    (val: number) => `${analogDutyToPercent(val, resolution)}%`,
    [resolution],
  );

  const formatValueText = useCallback(
    (val: number) => `${analogDutyToPercent(val, resolution)} درصد`,
    [resolution],
  );

  const rulerScale = useMemo(
    () => ({
      min: 0,
      max: 100,
      step: 1,
      majorEvery: 10,
      unit: "%",
      toDisplay: (raw: number) => analogDutyToPercent(raw, resolution),
      fromDisplay: (pct: number) => percentToAnalogDuty(pct, resolution),
    }),
    [resolution],
  );

  const iconProgressStyle = useMemo<AnalogOutputIconProgressStyle>(
    () => ({
      "--analog-output-progress": `${percent}%`,
      backgroundColor:
        "color-mix(in oklab, var(--accent3) var(--analog-output-progress), transparent)",
      borderColor:
        "color-mix(in oklab, var(--border-color) calc(100% - var(--analog-output-progress)), var(--accent3) var(--analog-output-progress))",
      color:
        "color-mix(in oklab, var(--text-primary) calc(100% - var(--analog-output-progress)), var(--accent3-foreground) var(--analog-output-progress))",
    }),
    [percent],
  );

  const SegmentIcon = getSegmentIcon(segment.icon);
  const density = getSegmentTileDensity(isUltraCompact, isCompact, hasExternalHeader);
  const showEmojiIcon = Boolean(segment.icon) && !hasIcon(segment.icon);
  const radiusClass = hasExternalHeader ? "rounded-none rounded-b-[15px]" : "rounded-xl";
  const topRowInsetClass = hasExternalHeader ? "" : "pe-24";

  const surfaceTone = effectiveOn
    ? "bg-accent3-transparent text-text-primary dark:shadow-[inset_0_1px_0_var(--edge-highlight)]"
    : "bg-transparent text-text-primary";

  const statusDotClass = effectiveOn ? "bg-success" : "bg-text-muted opacity-45";

  const autoOffValue = segment.auto_off || 0;

  const showAutoOffBadge =
    showSegmentSettingsMenus &&
    !isUltraCompact &&
    autoOffValue > 0 &&
    (countdown === null || countdown === undefined);

  const verticalTrackRef = useRef<HTMLDivElement | null>(null);
  const verticalDraggingRef = useRef(false);

  const computeVerticalDutyFromClientY = useCallback(
    (clientY: number): number => {
      const track = verticalTrackRef.current;

      if (!track) return displayDuty;

      const rect = track.getBoundingClientRect();

      if (rect.height <= 0) return displayDuty;

      const ratio = 1 - (clientY - rect.top) / rect.height;
      const clampedRatio = ratio < 0 ? 0 : Math.min(ratio, 1);

      return Math.round(clampedRatio * maxDuty);
    },
    [displayDuty, maxDuty],
  );

  const handleVerticalPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();

      if (e.button !== 0) return;

      e.preventDefault();
      verticalDraggingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      dispatchThrottledDuty(computeVerticalDutyFromClientY(e.clientY));
    },
    [computeVerticalDutyFromClientY, dispatchThrottledDuty],
  );

  const handleVerticalPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!verticalDraggingRef.current) return;

      e.stopPropagation();
      dispatchThrottledDuty(computeVerticalDutyFromClientY(e.clientY));
    },
    [computeVerticalDutyFromClientY, dispatchThrottledDuty],
  );

  const handleVerticalPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!verticalDraggingRef.current) return;

      e.stopPropagation();
      verticalDraggingRef.current = false;

      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      commitFinalDuty(computeVerticalDutyFromClientY(e.clientY));
    },
    [commitFinalDuty, computeVerticalDutyFromClientY],
  );

  const handleVerticalKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = Math.max(1, Math.round(maxDuty / 100));
      const largeStep = Math.max(1, Math.round(maxDuty / 10));
      let next: number | null = null;

      if (e.key === "ArrowUp" || e.key === "ArrowRight") next = displayDuty + step;
      else if (e.key === "ArrowDown" || e.key === "ArrowLeft") next = displayDuty - step;
      else if (e.key === "PageUp") next = displayDuty + largeStep;
      else if (e.key === "PageDown") next = displayDuty - largeStep;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = maxDuty;

      if (next === null) return;

      e.preventDefault();
      e.stopPropagation();
      commitFinalDuty(next);
    },
    [commitFinalDuty, displayDuty, maxDuty],
  );

  if (orientation === "vertical") {
    return (
      <div
        data-animate-icon-parent
        data-analog-orientation="vertical"
        className={`flex size-full min-h-0 flex-col items-center justify-between gap-2 px-2 py-2.5 text-center transition-[background-color,border-color,color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${radiusClass} ${surfaceTone}`}
      >
        <div className="flex w-full shrink-0 flex-col items-center gap-0.5">
          <span
            className={`font-mono text-xs font-bold tabular-nums ${
              effectiveOn ? "text-accent3" : "text-text-muted"
            }`}
            dir="ltr"
          >
            {percent}%
          </span>
          {!compactDisplay && (
            <span
              title={segment.title}
              className="w-full truncate font-sans text-micro font-medium text-text-primary"
            >
              {segment.title}
            </span>
          )}
        </div>

        <div
          ref={verticalTrackRef}
          role="slider"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={`تنظیم عمودی شدت ${segment.title}`}
          aria-valuemin={0}
          aria-valuemax={maxDuty}
          aria-valuenow={displayDuty}
          aria-valuetext={formatValueText(displayDuty)}
          data-canvas-slider="true"
          onPointerDown={handleVerticalPointerDown}
          onPointerMove={handleVerticalPointerMove}
          onPointerUp={handleVerticalPointerUp}
          onPointerCancel={handleVerticalPointerUp}
          onKeyDown={handleVerticalKeyDown}
          style={{ touchAction: "none" }}
          className="relative flex w-10 min-h-14 flex-1 cursor-ns-resize items-end justify-center overflow-hidden rounded-xl border border-border-color bg-secondary/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 origin-bottom transition-[transform,opacity] duration-80 ease-[var(--ease-out)] motion-reduce:transition-none"
            style={{
              transform: `scaleY(${Math.max(0, Math.min(1, percent / 100))})`,
              background: effectiveOn
                ? "linear-gradient(to top, var(--accent3), color-mix(in oklab, var(--accent3) 68%, white))"
                : "var(--text-muted)",
              opacity: effectiveOn ? 0.92 : 0.25,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-2 flex flex-col justify-between py-2"
            style={{ top: 0, bottom: 0 }}
          >
            <span className="h-px w-full bg-border-color/60" />
            <span className="h-px w-full bg-border-color/60" />
            <span className="h-px w-full bg-border-color/60" />
          </div>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-1.5 h-1.5 rounded-full bg-card-bg-solid shadow-sm ring-1 ring-border-color/70"
            style={{ bottom: `calc(${percent}% - 3px)` }}
          />
        </div>

        <button
          type="button"
          onPointerDown={onPowerPointerDown}
          aria-busy={pending || undefined}
          data-pin-pending={pending ? "true" : undefined}
          onClick={handlePowerClick}
          aria-pressed={effectiveOn}
          aria-label={effectiveOn ? `خاموش کردن ${segment.title}` : `روشن کردن ${segment.title}`}
          className={`flex size-9 min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg border transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.95] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
            effectiveOn
              ? "border-accent3 bg-accent3 text-accent3-foreground shadow-2xs"
              : "border-border-color bg-secondary text-text-secondary hover:border-accent3/60 hover:text-text-primary"
          }`}
        >
          <Power aria-hidden="true" className="size-3.5" strokeWidth={2.2} />
        </button>
      </div>
    );
  }

  if (compactDisplay) {
    return (
      <div className="flex size-full items-center px-3 pb-2 pt-5" data-canvas-slider="true">
        <DashboardSlider
          defaultVariant="fluid"
          {...(sliderVariantOverride !== undefined ? { variantOverride: sliderVariantOverride } : {})}
          size="compact"
          min={0}
          max={maxDuty}
          step={1}
          value={displayDuty}
          onValueChange={dispatchThrottledDuty}
          onValueCommit={commitFinalDuty}
          label={segment.title}
          format={formatPercent}
          unit="%"
          rulerScale={rulerScale}
          aria-label={`تنظیم شدت ${segment.title}`}
          formatValueText={formatValueText}
        />
      </div>
    );
  }

  return (
    <div
      data-animate-icon-parent
      className={`flex flex-col justify-between size-full text-start transition-[background-color,border-color,color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${radiusClass} ${density.container} ${surfaceTone}`}
    >
      {/* Top Row: Power Toggle Action (Opcode 0x01) + Title + Live Percent */}
      <div
        className={`flex items-center gap-2.5 @sm/segment:gap-3 w-full min-w-0 ${topRowInsetClass}`}
      >
        <button
          type="button"
          onPointerDown={onPowerPointerDown}
          aria-busy={pending || undefined}
          data-pin-pending={pending ? "true" : undefined}
          onClick={handlePowerClick}
          aria-pressed={effectiveOn}
          aria-label={`${segment.title} - ${effectiveOn ? "روشن" : "خاموش"} - ${effectiveOn ? "خاموش کردن" : "روشن کردن"}`}
          className={`min-h-11 min-w-11 flex items-center justify-center rounded-lg border text-text-primary transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.95] cursor-pointer touch-manipulation shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${density.badge} ${effectiveOn ? "dark:shadow-[inset_0_1px_0_var(--edge-highlight)]" : ""}`}
          style={iconProgressStyle}
        >
          {showEmojiIcon ? (
            <span
              aria-hidden="true"
              className="text-sm leading-none flex items-center justify-center size-5"
            >
              {segment.icon}
            </span>
          ) : (
            React.createElement(SegmentIcon, {
              className: density.icon,
              strokeWidth: 1.5,
              "aria-hidden": true,
            })
          )}
        </button>

        <div className="min-w-0 flex-1 text-start">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-w-0 @xs/segment:flex-nowrap">
            <button
              type="button"
              onPointerDown={onPowerPointerDown}
              aria-busy={pending || undefined}
              data-pin-pending={pending ? "true" : undefined}
              onClick={handlePowerClick}
              title={segment.title}
              aria-label={`${segment.title} - ${effectiveOn ? "روشن" : "خاموش"} - ${effectiveOn ? "خاموش کردن" : "روشن کردن"}`}
              className={`min-h-11 min-w-11 max-w-full truncate rounded text-start font-sans font-medium text-text-primary leading-snug cursor-pointer hover:text-accent3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${density.title}`}
            >
              {segment.title}
            </button>
            <span
              className={`shrink-0 font-mono font-semibold tabular-nums ${
                isUltraCompact ? "text-micro" : "text-xs"
              } ${effectiveOn ? "text-accent3" : "text-text-muted"}`}
              dir="ltr"
            >
              {percent}%
            </span>
          </div>

          {!isUltraCompact && (
            <div className="mt-0.5 flex items-center gap-1.5 min-w-0 text-micro text-text-muted">
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full shrink-0 transition-[background-color,transform,opacity] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none ${statusDotClass}`}
              />
              <span className="truncate tabular-nums">
                {countdown !== null && countdown !== undefined
                  ? `${countdown} ثانیه تا خاموشی`
                  : effectiveOn
                    ? "روشن"
                    : "خاموش"}
              </span>
              {showSegmentSettingsMenus && (
                <span
                  className="rounded border border-accent4/30 bg-accent4-transparent px-1 py-0 font-mono text-nano font-medium tabular-nums text-accent4 shrink-0"
                  dir="ltr"
                >
                  {formatSegmentPinLabel(segment, isCompact)}
                </span>
              )}
              {showAutoOffBadge && (
                <span
                  className="rounded border border-accent4/35 bg-accent4-transparent px-1 py-0 font-mono text-nano font-medium tabular-nums text-accent4 shrink-0"
                  dir="ltr"
                >
                  {autoOffValue}s
                </span>
              )}
              {isFlashing && (
                <span className="rounded border border-accent3/40 bg-accent3/15 px-1 py-0 text-nano font-semibold text-accent3 shrink-0">
                  رقص نور
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Tactile PWM Slider (Opcode 0x0A) + Power Keycap */}
      <div
        className={`flex flex-nowrap items-center gap-1.5 @xs/segment:gap-2 w-full min-w-0 ${
          hasExternalHeader || isCompact || isUltraCompact ? "pt-1" : "pt-2"
        }`}
      >
        <div className="min-w-0 flex-1" data-canvas-slider="true" onPointerDown={STOP_POINTER_DOWN}>
          <DashboardSlider
            defaultVariant="fluid"
            {...(sliderVariantOverride !== undefined ? { variantOverride: sliderVariantOverride } : {})}
            size={isUltraCompact ? "ultra" : "compact"}
            matchControlHeight
            min={0}
            max={maxDuty}
            step={1}
            value={displayDuty}
            onValueChange={dispatchThrottledDuty}
            onValueCommit={commitFinalDuty}
            label="شدت"
            format={formatPercent}
            unit="%"
            rulerScale={rulerScale}
            aria-label={`تنظیم شدت ${segment.title}`}
            formatValueText={formatValueText}
          />
        </div>

        <button
          type="button"
          onPointerDown={onPowerPointerDown}
          aria-busy={pending || undefined}
          data-pin-pending={pending ? "true" : undefined}
          onClick={handlePowerClick}
          aria-pressed={effectiveOn}
          aria-label={effectiveOn ? `خاموش کردن ${segment.title}` : `روشن کردن ${segment.title}`}
          className={`flex size-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.95] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
            effectiveOn
              ? "border-accent3 bg-accent3 text-accent3-foreground shadow-2xs"
              : "border-border-color bg-secondary text-text-secondary hover:border-accent3/60 hover:text-text-primary"
          }`}
        >
          <Power
            aria-hidden="true"
            className={isUltraCompact ? "size-3" : "size-3.5"}
            strokeWidth={2.2}
          />
        </button>
      </div>
    </div>
  );
}

export default React.memo(AnalogOutputBody);
