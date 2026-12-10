"use client";

import { useState } from "react";
import { Plus, RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import {
  type AnalogRangeAction,
  type AnalogRangeRule,
  type Segment,
  useIoTStore,
  defaultDeviceSyncGateway,
  adcValueToPercent,
  adcValueToVoltage,
  analogInputDisplayToRawValue,
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  getMaxAnalogHysteresis,
  getSuggestedAnalogHysteresis,
  normalizeAnalogInputInterpretation,
  isReadOnlyInputSegment,
  MAX_ANALOG_RANGE_RULES,
  normalizeAnalogRangeRuleActions,
  clampPwmResolution,
  isAnalogOutputSegment,
  percentToAnalogDuty,
} from "@/features/iot";
import { AnalogRangeRuleCard } from "./AnalogRangeRuleCard";

interface AnalogRangeRuleEditorProps {
  segment: Segment;
  ranges: AnalogRangeRule[];
  onUpdate: (nextRanges: AnalogRangeRule[]) => void;
}

export function AnalogRangeRuleEditor({ segment, ranges, onUpdate }: AnalogRangeRuleEditorProps) {
  const segments = useIoTStore((state) => state.segments);
  const showToast = useIoTStore((state) => state.showToast);
  const liveAnalogValue = useIoTStore((state) => state.pinsAnalogValue[segment.pin]);
  const liveResolution = useIoTStore((state) => state.pinsPwmResolution[segment.pin]);

  const [isRefreshing, setIsRefreshing] = useState(false);

  const [rowKeys, setRowKeys] = useState<string[]>(() =>
    ranges.map((_, pos) => `range-${pos}-${Math.random().toString(36).slice(2, 8)}`),
  );

  const normalizedRanges = ranges.map(normalizeAnalogRangeRuleActions);

  const keyedRanges = normalizedRanges.map((range, pos) => ({
    range,
    pos,
    rowKey: rowKeys[pos] ?? `range-${range.minValue}-${range.maxValue}-${pos}`,
  }));

  const resolution = clampAdcResolution(liveResolution ?? segment.adcResolution);
  const maxAdcValue = getAdcMaxValue(resolution);
  const liveValue = clampAdcValue(liveAnalogValue ?? segment.analogValue ?? 0, resolution);
  const livePercent = adcValueToPercent(liveValue, resolution);
  const liveVoltage = adcValueToVoltage(liveValue, resolution);

  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    resolution,
  );

  const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
  const toDisplay = (raw: number) => analogInputRawToDisplayValue(raw, interpretation, resolution);

  const toRaw = (display: number) =>
    analogInputDisplayToRawValue(display, interpretation, resolution);

  const displayDirection = toDisplay(maxAdcValue) >= toDisplay(0) ? 1 : -1;

  const ldrCalibrationPoints =
    interpretation.model === "ldr" ? (interpretation.ldrCalibration?.applied?.points ?? []) : [];

  const ldrRawMin =
    ldrCalibrationPoints.length > 0
      ? Math.min(...ldrCalibrationPoints.map((point) => point.rawAdc))
      : 0;

  const ldrRawMax =
    ldrCalibrationPoints.length > 0
      ? Math.max(...ldrCalibrationPoints.map((point) => point.rawAdc))
      : maxAdcValue;

  const rawCalibrationOrigin = displayDirection > 0 ? 0 : maxAdcValue;
  const ldrCalibrationOrigin = displayDirection > 0 ? ldrRawMin : ldrRawMax;

  const calibrationOrigin =
    interpretation.model === "lm35"
      ? interpretation.lm35Calibration.rawAt0C
      : interpretation.model === "ldr" && ldrCalibrationPoints.length > 1
        ? ldrCalibrationOrigin
        : rawCalibrationOrigin;

  const calibrationRawSpan =
    interpretation.model === "ldr" && ldrCalibrationPoints.length > 1
      ? Math.max(1, ldrRawMax - ldrRawMin)
      : maxAdcValue;

  const maxRawHysteresis = Math.min(getMaxAnalogHysteresis(resolution), calibrationRawSpan);

  const maxHysteresisDisplay = Math.abs(
    toDisplay(clampAdcValue(calibrationOrigin + displayDirection * maxRawHysteresis, resolution)) -
      toDisplay(calibrationOrigin),
  );

  const displayLiveValue = toDisplay(liveValue);

  const displayPercent = Math.min(
    100,
    Math.max(
      0,
      ((displayLiveValue - displayRange.min) / (displayRange.max - displayRange.min)) * 100,
    ),
  );

  const displayRanges = normalizedRanges.map((range) => {
    const rawStartDisplay = toDisplay(range.minValue);
    const rawEndDisplay = toDisplay(range.maxValue);
    const displayMin = Math.min(rawStartDisplay, rawEndDisplay);
    const displayMax = Math.max(rawStartDisplay, rawEndDisplay);
    const rawAtDisplayMin = rawStartDisplay <= rawEndDisplay ? range.minValue : range.maxValue;

    const displayHysteresis = Math.abs(
      toDisplay(clampAdcValue(rawAtDisplayMin + displayDirection * range.hysteresis, resolution)) -
        displayMin,
    );

    return { ...range, minValue: displayMin, maxValue: displayMax, hysteresis: displayHysteresis };
  });

  const outputSegments = segments.filter(
    (s) =>
      s.type !== "placeholder" &&
      !isReadOnlyInputSegment(s) &&
      s.pin.trim().length > 0 &&
      s.pin.trim() !== segment.pin.trim(),
  );

  const isMaxReached = ranges.length >= MAX_ANALOG_RANGE_RULES;

  const handleRefreshSensor = () => {
    defaultDeviceSyncGateway.readAnalogInput(segment.pin);
    setIsRefreshing(true);
    setTimeout(() => setIsRefreshing(false), 450);
  };

  const handleAddRange = () => {
    if (isMaxReached) {
      showToast(`حداکثر ${MAX_ANALOG_RANGE_RULES} بازه شرط مجاز است.`, "error");

      return;
    }

    const defaultTarget = outputSegments[0];
    const defaultPin = defaultTarget?.pin.trim() ?? "";
    const isAnalogTarget = isAnalogOutputSegment(defaultTarget);

    const defaultPwmDuty = isAnalogTarget
      ? percentToAnalogDuty(50, clampPwmResolution(defaultTarget?.pwmResolution))
      : null;

    const defaultAction: AnalogRangeAction | null = defaultTarget
      ? {
          targetPin: defaultPin,
          actionState: true,
          targetValue: defaultPwmDuty,
          actionType: 0,
          delay: 0,
        }
      : null;

    // Suggest an unused upper portion if earlier ranges already exist
    const lastMax =
      displayRanges.length > 0
        ? Math.max(...displayRanges.map((range) => Math.max(range.minValue, range.maxValue)))
        : 0;

    const suggestedMin =
      lastMax > 0 && lastMax < displayRange.max * 0.9
        ? lastMax + displayRange.max * 0.1
        : displayRange.min;

    const suggestedMax =
      suggestedMin > displayRange.min ? displayRange.max : Math.round(displayRange.max * 0.5);

    const rawSuggestedHysteresis = Math.min(
      getSuggestedAnalogHysteresis(resolution),
      maxRawHysteresis,
    );

    const suggestedRawStart = toRaw(suggestedMin);

    const displayHysteresis = Math.abs(
      toDisplay(
        clampAdcValue(suggestedRawStart + displayDirection * rawSuggestedHysteresis, resolution),
      ) - suggestedMin,
    );

    const suggestedRawEnd = toRaw(suggestedMax);
    const rawMin = Math.min(suggestedRawStart, suggestedRawEnd);
    const rawMax = Math.max(suggestedRawStart, suggestedRawEnd);

    const newRange: AnalogRangeRule = {
      minValue: rawMin,
      maxValue: rawMax,
      hysteresis: Math.abs(toRaw(suggestedMin + displayHysteresis) - suggestedRawStart),
      onEnterActions: defaultAction ? [defaultAction] : [],
      onExitActions: [],
      enabled: true,
    };

    setRowKeys((prev) => [
      ...prev.slice(0, ranges.length),
      `range-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ]);
    onUpdate([...normalizedRanges, newRange]);
  };

  const handleUpdateRange = (index: number, updates: Partial<AnalogRangeRule>) => {
    const next = normalizedRanges.map((range, i) => {
      if (i !== index) return range;
      const merged = { ...displayRanges[i], ...updates };
      const convertedMin = toRaw(merged.minValue);
      const convertedMax = toRaw(merged.maxValue);
      const rawMin = Math.min(convertedMin, convertedMax);
      const rawMax = Math.max(convertedMin, convertedMax);
      const rawHysteresis = Math.abs(toRaw(merged.minValue + merged.hysteresis) - convertedMin);

      return {
        ...range,
        ...updates,
        minValue: rawMin,
        maxValue: rawMax,
        hysteresis: rawHysteresis,
      };
    });

    onUpdate(next);
  };

  const handleRemoveRange = (index: number) => {
    setRowKeys((prev) => prev.filter((_, i) => i !== index));
    onUpdate(normalizedRanges.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Live Sensor Status Bar */}
      <div className="space-y-2.5 rounded-2xl border border-border-color bg-card-bg-solid p-3 sm:space-y-3 sm:p-5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="min-w-0 space-y-1.5 sm:space-y-2">
            <span className="text-[11px] font-semibold text-text-secondary sm:text-xs">
              وضعیت زنده سنسور
            </span>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 sm:gap-x-3">
              <span
                dir="ltr"
                className="font-mono text-xl font-bold tabular-nums tracking-tight text-text-primary sm:text-2xl"
              >
                {displayRange.precision > 0
                  ? displayLiveValue.toFixed(displayRange.precision)
                  : Math.round(displayLiveValue)}{" "}
                <span className="text-xs font-semibold text-text-secondary sm:text-sm">
                  {displayRange.unit}
                </span>
              </span>
              <span
                dir="ltr"
                className="font-mono text-[11px] tabular-nums text-text-muted sm:text-xs"
              >
                ADC {liveValue}/{maxAdcValue} · {livePercent}%
              </span>
              <span
                dir="ltr"
                className="font-mono text-[11px] tabular-nums text-text-muted sm:text-xs"
              >
                ~{liveVoltage}V
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRefreshSensor}
            aria-label={`به‌روزرسانی آنی سنسور ${segment.title}`}
            className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-color bg-card-bg-solid px-3 py-2 text-xs font-medium text-text-secondary transition-colors hover:border-accent3/60 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 sm:w-auto sm:gap-2 sm:text-sm"
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-3 ${isRefreshing ? "animate-spin text-accent3" : ""}`}
            />
            خواندن آنی
          </button>
        </div>

        <meter
          className="sr-only"
          min={displayRange.min}
          max={displayRange.max}
          value={displayLiveValue}
          aria-label={`مقدار تفسیرشده سنسور ${segment.title}`}
        />

        <div
          dir="ltr"
          aria-hidden="true"
          className="relative h-3 w-full overflow-hidden rounded-md border border-border-color bg-card-bg-solid"
        >
          {keyedRanges.map(({ pos, rowKey }) => {
            const r = displayRanges[pos];

            if (r.enabled === false) return null;
            const lo = Math.min(r.minValue, r.maxValue);
            const hi = Math.max(r.minValue, r.maxValue);
            const isActive = displayLiveValue >= lo && displayLiveValue <= hi;

            const leftPct = Math.min(
              100,
              Math.max(0, ((lo - displayRange.min) / (displayRange.max - displayRange.min)) * 100),
            );

            const widthPct = Math.max(
              1.5,
              Math.min(100 - leftPct, ((hi - lo) / (displayRange.max - displayRange.min)) * 100),
            );

            return (
              <div
                key={`band-${rowKey}`}
                className={`absolute inset-y-0 border-x ${
                  isActive ? "bg-success/30 border-success" : "bg-accent3/15 border-accent3/50"
                }`}
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
              />
            );
          })}
          <span
            className="absolute inset-y-[-2px] z-20 w-0.5 -translate-x-1/2 rounded-full bg-text-primary shadow-[0_0_0_1px_var(--bg-main)]"
            style={{ left: `${displayPercent}%` }}
          />
        </div>
      </div>

      {/* Range List Header + Add Button */}
      <div className="flex flex-col gap-2 rounded-xl border border-border-color/70 bg-bg-primary/45 px-2.5 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-3 sm:py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
          <h4 className="text-xs font-bold text-text-primary sm:text-sm">بازه‌های شرط آنالوگ</h4>
          <span
            dir="ltr"
            className="rounded-md border border-border-color bg-bg-primary px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-text-secondary sm:px-2 sm:text-xs"
          >
            {ranges.length} / {MAX_ANALOG_RANGE_RULES}
          </span>
        </div>

        <button
          type="button"
          onClick={handleAddRange}
          disabled={isMaxReached}
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-accent3 px-3 py-2 text-xs font-bold text-accent3 transition-colors hover:bg-accent3 hover:text-accent3-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:gap-2 sm:px-4 sm:text-sm"
        >
          <Plus aria-hidden="true" className="size-3.5" /> افزودن بازه جدید
        </button>
      </div>

      {isMaxReached && (
        <p className="text-[11px] text-amber-700 sm:text-xs dark:text-amber-300">
          حداکثر ۶ بازه شرط هم‌زمان برای هر سنسور آنالوگ پشتیبانی می‌شود.
        </p>
      )}

      {/* Ranges List or Empty State */}
      {ranges.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-color bg-bg-primary/50 px-3 py-4 text-center sm:p-5">
          <p className="text-[11px] text-text-muted sm:text-xs">
            بازه‌ای برای این سنسور تعریف نشده است.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 sm:space-y-3">
          {keyedRanges.map(({ pos, rowKey }) => (
            <AnalogRangeRuleCard
              key={rowKey}
              rule={displayRanges[pos]}
              index={pos}
              inputPin={segment.pin}
              maxAdcValue={displayRange.max}
              liveValue={displayLiveValue}
              valueUnit={displayRange.unit}
              valuePrecision={displayRange.precision}
              maxHysteresis={maxHysteresisDisplay}
              outputSegments={outputSegments}
              onUpdate={(updates) => handleUpdateRange(pos, updates)}
              onRemove={() => handleRemoveRange(pos)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
