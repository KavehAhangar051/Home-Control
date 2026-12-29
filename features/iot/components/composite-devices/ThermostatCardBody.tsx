"use client";

import {
  Flame,
  Minus,
  Plus,
  Power,
  RefreshCw,
  Snowflake,
} from "@/components/ui/dashboard-direct-icons";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useOptionalDashboardActions } from "@/features/dashboard";
import { CustomGauge } from "@/features/iot/components/sortable-segment-card/components/custom-gauge";
import type {
  Segment,
  ThermostatCompositeDevice,
  ThermostatMode,
} from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { useLivePinSnapshot, useTrackedPins } from "@/features/iot/hooks/useLivePinSnapshot";
import type { AnalogGaugeTone } from "@/features/iot/utils/analogInput";
import { getAnalogMaxDuty } from "@/features/iot/utils/analogOutput";
import {
  buildThermostatHardwareRule,
  clampThermostatTargetC,
  evaluateThermostatState,
  MAX_THERMOSTAT_TARGET_C,
  MIN_THERMOSTAT_TARGET_C,
} from "@/features/iot/utils/compositeDevices";

const THERMOSTAT_MODES: ReadonlyArray<{ id: ThermostatMode; label: string }> = [
  { id: "auto", label: "خودکار" },
  { id: "heat", label: "گرمایش" },
  { id: "cool", label: "سرمایش" },
  { id: "off", label: "خاموش" },
];

const STOP_POINTER_DOWN = (event: React.PointerEvent<HTMLDivElement>) => {
  event.stopPropagation();
};

interface ThermostatCardBodyProps {
  device: ThermostatCompositeDevice;
  segmentsById: ReadonlyMap<string, Segment>;
  animationsEnabled: boolean;
  compact?: boolean;
}

function ThermostatCardBody({
  device,
  segmentsById,
  animationsEnabled,
  compact = false,
}: ThermostatCardBodyProps) {
  const dashboard = useOptionalDashboardActions();
  const dashboardReduced = useDashboardReducedMotion();
  const shouldAnimate = animationsEnabled && !dashboardReduced;

  const sensorSegment = segmentsById.get(device.thermostat.sensorSegmentId);
  const trackedPins = useTrackedPins([
    sensorSegment?.pin,
    ...device.thermostat.outputs.map((binding) => segmentsById.get(binding.segmentId)?.pin),
  ]);
  const { pinsState, pinsAnalogValue } = useLivePinSnapshot(trackedPins, {
    resolution: false,
  });

  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshTimerRef = useRef<number | null>(null);
  const [draftTargetC, setDraftTargetC] = useState<number | null>(null);
  const lastDispatchedSignatureRef = useRef<string>("");

  useEffect(
    () => () => {
      if (refreshTimerRef.current !== null) window.clearTimeout(refreshTimerRef.current);
    },
    [],
  );

  const activeTargetC = draftTargetC ?? device.thermostat.targetTempC;

  const effectiveDevice = useMemo<ThermostatCompositeDevice>(
    () =>
      draftTargetC === null
        ? device
        : {
            ...device,
            thermostat: {
              ...device.thermostat,
              targetTempC: activeTargetC,
            },
          },
    [activeTargetC, device, draftTargetC],
  );

  const evaluation = useMemo(
    () =>
      evaluateThermostatState({
        device: effectiveDevice,
        sensorSegment,
        segmentsById,
        pinsState,
        pinsAnalogValue,
      }),
    [effectiveDevice, pinsAnalogValue, pinsState, segmentsById, sensorSegment],
  );

  const applyThermostatOutputs = useCallback(
    (nextDevice: ThermostatCompositeDevice) => {
      if (!dashboard) return;

      const freshState = useIoTStore.getState();

      const nextEval = evaluateThermostatState({
        device: nextDevice,
        sensorSegment,
        segmentsById,
        pinsState: freshState.pinsState,
        pinsAnalogValue: freshState.pinsAnalogValue,
      });

      for (let i = 0; i < nextEval.commands.length; i++) {
        const cmd = nextEval.commands[i];
        if (!cmd) continue;
        const currentOn = Boolean(freshState.pinsState[cmd.pin]);

        if (currentOn === cmd.desiredOn) continue;

        if (cmd.isAnalogOutput) {
          const targetDuty = cmd.desiredOn ? getAnalogMaxDuty(cmd.pwmResolution) : 0;
          void dashboard.handleSetPinAnalogValue(cmd.pin, targetDuty, "ui", {
            persistToCloud: true,
          });
        } else {
          void dashboard.handleSetPinState(cmd.pin, cmd.desiredOn, "ui");
        }
      }

      if (nextDevice.thermostat.syncHardwareRules && sensorSegment) {
        const compiledRule = buildThermostatHardwareRule({
          device: nextDevice,
          sensorSegment,
          segmentsById,
        });

        dashboard.handleUpdateSegmentRule(sensorSegment.id, compiledRule);
      }
    },
    [dashboard, segmentsById, sensorSegment],
  );

  // Reactively enforce thermostat outputs when live sensor temperature crosses thresholds.
  useEffect(() => {
    if (!dashboard || device.thermostat.mode === "off" || draftTargetC !== null) return;

    const signature = `${device.id}|${evaluation.currentTempC}|${device.thermostat.targetTempC}|${device.thermostat.mode}`;

    if (signature === lastDispatchedSignatureRef.current) return;

    lastDispatchedSignatureRef.current = signature;

    const freshState = useIoTStore.getState();

    for (let i = 0; i < evaluation.commands.length; i++) {
      const cmd = evaluation.commands[i];
      if (!cmd) continue;
      const currentOn = Boolean(freshState.pinsState[cmd.pin]);

      if (currentOn === cmd.desiredOn) continue;

      if (cmd.isAnalogOutput) {
        const targetDuty = cmd.desiredOn ? getAnalogMaxDuty(cmd.pwmResolution) : 0;
        void dashboard.handleSetPinAnalogValue(cmd.pin, targetDuty, "automation", {
          persistToCloud: false,
        });
      } else {
        void dashboard.handleSetPinState(cmd.pin, cmd.desiredOn, "automation");
      }
    }
  }, [
    dashboard,
    device.id,
    device.thermostat.mode,
    device.thermostat.targetTempC,
    draftTargetC,
    evaluation.commands,
    evaluation.currentTempC,
  ]);

  const commitThermostatConfig = useCallback(
    (patch: Partial<ThermostatCompositeDevice["thermostat"]>) => {
      if (!dashboard) return;

      const nextDevice: ThermostatCompositeDevice = {
        ...device,
        thermostat: {
          ...device.thermostat,
          ...patch,
          targetTempC: clampThermostatTargetC(patch.targetTempC ?? device.thermostat.targetTempC),
        },
      };

      const saved = dashboard.handleUpsertCompositeDevice(nextDevice, { silent: true });

      if (saved) {
        applyThermostatOutputs(nextDevice);
      }
    },
    [applyThermostatOutputs, dashboard, device],
  );

  const handleStepTarget = useCallback(
    (delta: number) => {
      const next = clampThermostatTargetC(activeTargetC + delta);
      setDraftTargetC(null);
      commitThermostatConfig({ targetTempC: next });
    },
    [activeTargetC, commitThermostatConfig],
  );

  const handleModeChange = useCallback(
    (mode: ThermostatMode) => {
      if (mode === device.thermostat.mode) return;
      commitThermostatConfig({ mode });
    },
    [commitThermostatConfig, device.thermostat.mode],
  );

  const handleRefreshSensor = useCallback(() => {
    if (!dashboard || !sensorSegment?.pin || isRefreshing) return;
    setIsRefreshing(true);
    dashboard.handleReadAnalogInput(sensorSegment.pin);

    if (refreshTimerRef.current !== null) window.clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      setIsRefreshing(false);
    }, 350);
  }, [dashboard, isRefreshing, sensorSegment?.pin]);

  const gaugeCutoffs = useMemo(() => {
    const low = Math.max(2, Math.min(46, activeTargetC - device.thermostat.hysteresisC));
    const high = Math.max(low + 1, Math.min(48, activeTargetC + device.thermostat.hysteresisC));

    return [
      { id: "cool-zone", value: low },
      { id: "target-zone", value: high },
    ];
  }, [activeTargetC, device.thermostat.hysteresisC]);

  const gaugeTone: AnalogGaugeTone =
    evaluation.status === "heating"
      ? "warning"
      : evaluation.status === "cooling"
        ? "accent"
        : evaluation.status === "off"
          ? "neutral"
          : "success";

  const formatTargetTemp = useCallback((val: number) => `${val.toFixed(1)}°C`, []);

  const formatTargetAria = useCallback(
    (val: number) => `دمای هدف ${val.toFixed(1)} درجه سانتی‌گراد`,
    [],
  );

  const statusToneClass =
    evaluation.status === "heating"
      ? "text-warning"
      : evaluation.status === "cooling"
        ? "text-accent3"
        : evaluation.status === "off"
          ? "text-text-muted"
          : "text-success";

  return (
    <div className="flex flex-1 flex-col gap-3 px-3 pb-3 pt-1 text-start">
      {/* Live Gauge + Status Summary */}
      <div className="flex flex-col items-center gap-2.5 @xs/segment:flex-row @xs/segment:items-center @xs/segment:justify-between @xs/segment:gap-3">
        <div className={`shrink-0 ${compact ? "h-22 w-24" : "h-28 w-28"}`} dir="ltr">
          <CustomGauge
            value={Math.min(50, Math.max(0, evaluation.currentTempC))}
            min={0}
            max={50}
            title="دمای فعلی"
            unit="°C"
            decimals={1}
            startAngle={40}
            endAngle={320}
            tickCount={36}
            cutoffs={gaugeCutoffs}
            activeTone={gaugeTone}
            animationsEnabled={shouldAnimate}
          />
        </div>

        <div className="flex w-full min-w-0 flex-col gap-2 @xs/segment:flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusToneClass}`}
            >
              {evaluation.status === "heating" && (
                <Flame className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              {evaluation.status === "cooling" && (
                <Snowflake className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              {evaluation.status === "off" && (
                <Power className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{evaluation.statusLabel}</span>
            </span>

            {sensorSegment?.pin && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={handleRefreshSensor}
                      aria-label={`به‌روزرسانی دمای ${device.title}`}
                      className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-secondary text-text-secondary transition-colors hover:border-accent3/60 hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.96]"
                    >
                      <RefreshCw
                        className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                        strokeWidth={1.85}
                        aria-hidden="true"
                      />
                    </button>
                  }
                />
                <TooltipContent dir="rtl" className="z-150">
                  خواندن آنی سنسور دما
                </TooltipContent>
              </Tooltip>
            )}
          </div>

          {/* Target Setpoint Stepper */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border-color bg-bg-main/70 p-1.5">
            <button
              type="button"
              onClick={() => handleStepTarget(-0.5)}
              disabled={activeTargetC <= MIN_THERMOSTAT_TARGET_C}
              aria-label="کاهش دمای هدف"
              className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-card-bg-solid text-text-primary transition-[background-color,border-color,transform] duration-150 hover:border-accent3/60 [-webkit-tap-highlight-color:transparent] active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-40 sm:size-9"
            >
              <Minus className="size-4" aria-hidden="true" />
            </button>

            <div className="min-w-0 text-center">
              <span className="block text-nano font-medium text-text-muted">دمای هدف</span>
              <span
                dir="ltr"
                className="font-mono text-base font-bold tabular-nums text-text-primary"
              >
                {activeTargetC.toFixed(1)}°C
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleStepTarget(0.5)}
              disabled={activeTargetC >= MAX_THERMOSTAT_TARGET_C}
              aria-label="افزایش دمای هدف"
              className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-card-bg-solid text-text-primary transition-[background-color,border-color,transform] duration-150 hover:border-accent3/60 [-webkit-tap-highlight-color:transparent] active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-40 sm:size-9"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Smooth Target Temperature Slider */}
      <div data-canvas-slider="true" onPointerDown={STOP_POINTER_DOWN}>
        <DashboardSlider
          defaultVariant="fluid"
          size="compact"
          min={MIN_THERMOSTAT_TARGET_C}
          max={MAX_THERMOSTAT_TARGET_C}
          step={0.5}
          value={activeTargetC}
          onValueChange={(val) => setDraftTargetC(clampThermostatTargetC(val))}
          onValueCommit={(val) => {
            setDraftTargetC(null);
            commitThermostatConfig({ targetTempC: clampThermostatTargetC(val) });
          }}
          label="تنظیم دما"
          format={formatTargetTemp}
          unit="°C"
          aria-label={`تنظیم دمای هدف ${device.title}`}
          formatValueText={formatTargetAria}
        />
      </div>

      {/* Operating Mode Strip */}
      <fieldset
        aria-label="حالت عملکرد ترموستات"
        className="m-0 grid grid-cols-2 gap-1 rounded-xl border border-border-color bg-bg-main/70 p-1 @xs/segment:grid-cols-4"
      >
        {THERMOSTAT_MODES.map((item) => {
          const isActive = device.thermostat.mode === item.id;

          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => handleModeChange(item.id)}
              className={`min-h-8 cursor-pointer touch-manipulation rounded-lg px-1.5 text-micro font-semibold transition-[background-color,color,transform] duration-150 [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                isActive
                  ? "bg-accent3 text-accent3-foreground shadow-2xs"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </fieldset>

      {/* Bound Outputs Quick Status & Manual Override */}
      {device.thermostat.outputs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {device.thermostat.outputs.map((binding) => {
            const targetSeg = segmentsById.get(binding.segmentId);

            if (!targetSeg) return null;

            const isOn = Boolean(pinsState[targetSeg.pin]);

            return (
              <button
                key={binding.segmentId}
                type="button"
                aria-pressed={isOn}
                onClick={() => {
                  if (!dashboard || !targetSeg.pin) return;
                  void dashboard.handleTogglePin(targetSeg.pin, "ui");
                }}
                className={`inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-0.5 text-micro font-medium transition-colors duration-150 ${
                  isOn
                    ? "border-accent3/60 bg-accent3/15 text-text-primary"
                    : "border-border-color bg-bg-main/60 text-text-secondary hover:border-accent3/40 hover:text-text-primary"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`size-1.5 rounded-full ${isOn ? "bg-success" : "bg-text-muted/50"}`}
                />
                <span className="truncate max-w-28" title={targetSeg.title}>
                  {targetSeg.title}
                </span>
                <span className="text-nano text-text-muted">
                  ({binding.role === "heating" ? "گرمایش" : "سرمایش"})
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default React.memo(ThermostatCardBody);
