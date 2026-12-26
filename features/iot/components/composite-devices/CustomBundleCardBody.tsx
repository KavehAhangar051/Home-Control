"use client";

import { Power, RefreshCw } from "@/components/ui/dashboard-direct-icons";
import React, { useCallback } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { useOptionalDashboardActions } from "@/features/dashboard";
import type { CustomBundleCompositeDevice, Segment } from "@/features/iot/hooks/store/types";
import { useLivePinSnapshot, useTrackedPins } from "@/features/iot/hooks/useLivePinSnapshot";
import {
  analogInputRawToDisplayValue,
  getAnalogInputDisplayRange,
  isAnalogInputSegment,
  isDigitalInputSegment,
} from "@/features/iot/utils/analogInput";
import {
  analogDutyToPercent,
  clampPwmResolution,
  getAnalogMaxDuty,
  isAnalogOutputSegment,
} from "@/features/iot/utils/analogOutput";

const STOP_POINTER_DOWN = (event: React.PointerEvent<HTMLDivElement>) => {
  event.stopPropagation();
};

interface CustomBundleCardBodyProps {
  device: CustomBundleCompositeDevice;
  segmentsById: ReadonlyMap<string, Segment>;
  animationsEnabled: boolean;
}

function CustomBundleCardBody({
  device,
  segmentsById,
  animationsEnabled,
}: CustomBundleCardBodyProps) {
  const dashboard = useOptionalDashboardActions();
  const trackedPins = useTrackedPins(
    device.customBundle.memberSegmentIds.map((segmentId) => segmentsById.get(segmentId)?.pin),
  );
  const { pinsState, pinsAnalogValue, pinsPwmResolution } = useLivePinSnapshot(trackedPins);

  const handleToggle = useCallback(
    (pin: string) => {
      if (!dashboard || !pin) return;
      void dashboard.handleTogglePin(pin, "ui");
    },
    [dashboard],
  );

  const handleAnalogChange = useCallback(
    (pin: string, value: number, persistToCloud: boolean) => {
      if (!dashboard || !pin) return;
      void dashboard.handleSetPinAnalogValue(pin, value, "ui", { persistToCloud });
    },
    [dashboard],
  );

  return (
    <div className="flex flex-1 flex-col gap-2 px-3 pb-3 pt-1 text-start">
      {device.customBundle.memberSegmentIds.map((segId) => {
        const seg = segmentsById.get(segId);

        if (!seg) return null;

        if (isAnalogOutputSegment(seg)) {
          const res = clampPwmResolution(pinsPwmResolution[seg.pin] ?? seg.pwmResolution);
          const maxDuty = getAnalogMaxDuty(res);
          const duty = pinsAnalogValue[seg.pin] ?? seg.analogValue ?? 0;
          const isOn = Boolean(pinsState[seg.pin]) || duty > 0;

          return (
            <div
              key={seg.id}
              className="space-y-1.5 rounded-xl border border-border-color bg-bg-main/70 p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="truncate text-xs font-semibold text-text-primary"
                  title={seg.title}
                >
                  {seg.title}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    dir="ltr"
                    className="font-mono text-micro font-semibold tabular-nums text-accent3"
                  >
                    {analogDutyToPercent(duty, res)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggle(seg.pin)}
                    aria-pressed={isOn}
                    aria-label={`${seg.title} - ${isOn ? "خاموش" : "روشن"}`}
                    className={`flex size-7 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                      isOn
                        ? "border-accent3 bg-accent3 text-accent3-foreground"
                        : "border-border-color bg-secondary text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    <Power className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div data-canvas-slider="true" onPointerDown={STOP_POINTER_DOWN}>
                <DashboardSlider
                  defaultVariant="fluid"
                  size="ultra"
                  min={0}
                  max={maxDuty}
                  step={1}
                  value={duty}
                  onValueChange={(val) => handleAnalogChange(seg.pin, val, false)}
                  onValueCommit={(val) => handleAnalogChange(seg.pin, val, true)}
                  label={seg.title}
                  format={(val) => `${analogDutyToPercent(val, res)}%`}
                  unit="%"
                  aria-label={`تنظیم شدت ${seg.title}`}
                />
              </div>
            </div>
          );
        }

        if (isAnalogInputSegment(seg)) {
          const raw = pinsAnalogValue[seg.pin] ?? seg.analogValue ?? 0;

          const displayVal = analogInputRawToDisplayValue(
            raw,
            seg.analogInterpretation,
            seg.adcResolution,
          );

          const range = getAnalogInputDisplayRange(seg.analogInterpretation, seg.adcResolution);

          return (
            <div
              key={seg.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-border-color bg-bg-main/70 px-2.5 py-2"
            >
              <span className="truncate text-xs font-medium text-text-primary" title={seg.title}>
                {seg.title}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <span
                  dir="ltr"
                  className="font-mono text-xs font-semibold tabular-nums text-accent3"
                >
                  {displayVal.toFixed(range.precision)} {range.unit}
                </span>
                <button
                  type="button"
                  onClick={() => void dashboard?.handleReadAnalogInput(seg.pin)}
                  aria-label={`خواندن آنی ${seg.title}`}
                  className="flex size-7 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-secondary text-text-secondary hover:text-text-primary"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        }

        if (isDigitalInputSegment(seg)) {
          const isActive = Boolean(pinsState[seg.pin]);

          const stateText = isActive
            ? seg.stateLabels?.active || "فعال"
            : seg.stateLabels?.inactive || "غیرفعال";

          return (
            <div
              key={seg.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-border-color bg-bg-main/70 px-2.5 py-2"
            >
              <span className="truncate text-xs font-medium text-text-primary" title={seg.title}>
                {seg.title}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  isActive ? "text-success" : "text-text-muted"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`size-1.5 rounded-full ${
                    isActive ? "bg-success" : "bg-text-muted/50"
                  }`}
                />
                <span>{stateText}</span>
              </span>
            </div>
          );
        }

        const isOn = Boolean(pinsState[seg.pin]);

        return (
          <button
            key={seg.id}
            type="button"
            onClick={() => handleToggle(seg.pin)}
            aria-pressed={isOn}
            className={`flex min-h-10 w-full cursor-pointer touch-manipulation items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-start transition-colors duration-150 ${
              isOn
                ? "border-accent3/60 bg-accent3/10 text-text-primary"
                : "border-border-color bg-bg-main/70 text-text-primary hover:border-accent3/40"
            }`}
          >
            <span className="truncate text-xs font-semibold" title={seg.title}>
              {seg.title}
            </span>
            <GrainToggleEffect value={isOn} size="sm" reducedMotion={!animationsEnabled} />
          </button>
        );
      })}
    </div>
  );
}

export default React.memo(CustomBundleCardBody);
