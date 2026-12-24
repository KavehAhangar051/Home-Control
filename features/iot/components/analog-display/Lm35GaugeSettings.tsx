"use client";

import { ChevronDown, X } from "@/components/ui/dashboard-direct-icons";
import { type ReactNode, useEffect, useId, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  type AnalogInputInterpretationConfig,
  applyLm35GaugeRange,
  computeSmartGaugeTickCount,
  convertLm35GaugeUnit,
  getLm35UnitBounds,
  getLm35VoltageInfo,
  LM35_GAUGE_ARC_PRESETS,
  type Lm35TemperatureUnit,
  normalizeLm35Unit,
  resolveLm35ArcPreset,
} from "@/features/iot/utils/analogInput";

interface Lm35GaugeSettingsProps {
  interpretation: AnalogInputInterpretationConfig;
  adcResolution: number;
  onChange: (next: AnalogInputInterpretationConfig) => void;
  /** Optional calibration or advanced content placed inside «موارد بیشتر». */
  moreOptionsContent?: ReactNode;
  moreOptionsSummary?: string;
}

const SLIDE_MOTION = { direction: "down" as const, offset: 6 };
const TRANSITION_CONFIG = { duration: 0.2, ease: "easeOut" as const };

/**
 * Shared smart LM35 Gauge configuration used by both Add Device and Segment Settings.
 * Automatically derives tick count, clamps unit-specific ranges, converts cutoffs
 * atomically between °C and °F, and surfaces live ESP32 ADC-to-voltage math.
 */
export default function Lm35GaugeSettings({
  interpretation,
  adcResolution,
  onChange,
  moreOptionsContent,
  moreOptionsSummary,
}: Lm35GaugeSettingsProps) {
  const baseId = useId();
  const reduceMotion = useDashboardReducedMotion();
  const [showMore, setShowMore] = useState(false);

  const unit: Lm35TemperatureUnit = normalizeLm35Unit(interpretation.gaugeUnit);
  const bounds = getLm35UnitBounds(unit);
  const { min, max, cutoffs } = interpretation.gaugeRange;
  const [minDraft, setMinDraft] = useState(String(min));
  const [maxDraft, setMaxDraft] = useState(String(max));
  const [editingBound, setEditingBound] = useState<"min" | "max" | null>(null);

  useEffect(() => {
    if (editingBound !== "min") setMinDraft(String(min));

    if (editingBound !== "max") setMaxDraft(String(max));
  }, [editingBound, max, min]);

  const arcPreset = resolveLm35ArcPreset(
    interpretation.gaugeStartAngle,
    interpretation.gaugeEndAngle,
  );

  const autoTickCount = computeSmartGaugeTickCount(min, max, unit);
  const voltageInfo = getLm35VoltageInfo(interpretation, adcResolution);

  const displayDegreesPerCount =
    unit === "°F" ? voltageInfo.degreesPerCount * 1.8 : voltageInfo.degreesPerCount;

  const handleUnitChange = (rawUnit: string) => {
    const nextUnit: Lm35TemperatureUnit = rawUnit === "°F" ? "°F" : "°C";
    setEditingBound(null);
    onChange(convertLm35GaugeUnit(interpretation, nextUnit));
  };

  const handleMinChange = (raw: string) => {
    setMinDraft(raw);
    const parsed = Number(raw);

    if (raw.trim() === "" || !Number.isFinite(parsed)) return;

    if (parsed < bounds.min || parsed >= max) return;

    onChange(applyLm35GaugeRange(interpretation, parsed, max));
  };

  const handleMaxChange = (raw: string) => {
    setMaxDraft(raw);
    const parsed = Number(raw);

    if (raw.trim() === "" || !Number.isFinite(parsed)) return;

    if (parsed <= min || parsed > bounds.max) return;

    onChange(applyLm35GaugeRange(interpretation, min, parsed));
  };

  const handleMinBlur = () => {
    setEditingBound(null);
    const parsed = Number(minDraft);

    if (Number.isFinite(parsed)) {
      const next = applyLm35GaugeRange(interpretation, parsed, max);
      onChange(next);
      setMinDraft(String(next.gaugeRange.min));

      return;
    }

    setMinDraft(String(min));
  };

  const handleMaxBlur = () => {
    setEditingBound(null);
    const parsed = Number(maxDraft);

    if (Number.isFinite(parsed)) {
      const next = applyLm35GaugeRange(interpretation, min, parsed);
      onChange(next);
      setMaxDraft(String(next.gaugeRange.max));

      return;
    }

    setMaxDraft(String(max));
  };

  const handleArcPresetChange = (presetId: string) => {
    const preset = LM35_GAUGE_ARC_PRESETS.find((item) => item.id === presetId);

    if (!preset) return;
    onChange({
      ...interpretation,
      gaugeStartAngle: preset.startAngle,
      gaugeEndAngle: preset.endAngle,
    });
  };

  const handleAddCutoff = () => {
    if (cutoffs.length >= 4) return;
    const previous = cutoffs.length ? Math.max(...cutoffs.map((item) => item.value)) : min;
    const step = Math.max(1, Math.round((max - min) / 4));
    const next = Math.min(max - 1, previous + step);

    if (next <= previous || next >= max) return;
    onChange({
      ...interpretation,
      gaugeRange: {
        ...interpretation.gaugeRange,
        cutoffs: [...cutoffs, { id: crypto.randomUUID(), value: next }],
      },
    });
  };

  const effectiveSummary =
    moreOptionsSummary ?? `کمان، اعشار${moreOptionsContent ? "، کالیبراسیون" : ""}`;

  return (
    <div className="space-y-3 rounded-xl border border-border-color bg-bg-primary p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-text-primary">مقیاس و آستانه‌های دما</span>
        <span className="font-mono text-xs tabular-nums text-text-secondary" dir="ltr">
          {min}–{max} {unit}
        </span>
      </div>

      {/* Primary minimal controls: title + strict °C/°F unit select */}
      <div className="grid grid-cols-1 gap-3 @min-[420px]:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${baseId}-title`} className="text-xs text-text-secondary">
            عنوان داخل Gauge
          </Label>
          <Input
            id={`${baseId}-title`}
            value={interpretation.gaugeTitle}
            maxLength={32}
            onChange={(event) => onChange({ ...interpretation, gaugeTitle: event.target.value })}
            placeholder="مثلاً اتاق"
            className="h-10 bg-card-bg-solid text-base sm:h-9 sm:text-sm"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${baseId}-unit`} className="text-xs text-text-secondary">
            واحد نمایش
          </Label>
          <Select
            id={`${baseId}-unit`}
            value={unit}
            onChange={(event) => handleUnitChange(event.target.value)}
            className="h-10 bg-card-bg-solid font-sans text-base sm:h-9 sm:text-sm"
          >
            <option value="°C" className="bg-card-bg-solid">
              سانتی‌گراد (°C)
            </option>
            <option value="°F" className="bg-card-bg-solid">
              فارنهایت (°F)
            </option>
          </Select>
        </div>
      </div>

      {/* Dynamic min/max scale: drives tick count and valid cutoffs automatically */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={`${baseId}-min`} className="text-xs text-text-secondary">
            حداقل مقیاس ({unit})
          </Label>
          <Input
            id={`${baseId}-min`}
            type="number"
            dir="ltr"
            min={bounds.min}
            max={max - 1}
            step={1}
            value={minDraft}
            onFocus={() => setEditingBound("min")}
            onBlur={handleMinBlur}
            onChange={(event) => handleMinChange(event.target.value)}
            className="h-10 w-full bg-card-bg-solid font-mono text-base tabular-nums sm:h-9 sm:text-sm"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={`${baseId}-max`} className="text-xs text-text-secondary">
            حداکثر مقیاس ({unit})
          </Label>
          <Input
            id={`${baseId}-max`}
            type="number"
            dir="ltr"
            min={min + 1}
            max={bounds.max}
            step={1}
            value={maxDraft}
            onFocus={() => setEditingBound("max")}
            onBlur={handleMaxBlur}
            onChange={(event) => handleMaxChange(event.target.value)}
            className="h-10 w-full bg-card-bg-solid font-mono text-base tabular-nums sm:h-9 sm:text-sm"
          />
        </div>
      </div>

      {/* Transparent LM35 / ESP32 ADC math summary */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-secondary/70 px-2.5 py-2 text-micro leading-5 text-text-secondary">
        <span>
          LM35:{" "}
          <bdi dir="ltr" className="font-mono tabular-nums text-text-primary">
            {voltageInfo.mvPerC}mV/°C
          </bdi>
          {" · "}
          حداکثر{" "}
          <bdi dir="ltr" className="font-mono tabular-nums text-text-primary">
            {voltageInfo.maxTempC}°C = {voltageInfo.maxVoltageV.toFixed(2)}V
          </bdi>
          {" ("}ADC ≈{" "}
          <bdi dir="ltr" className="font-mono tabular-nums text-text-primary">
            {voltageInfo.rawAt150C}
          </bdi>
          {")"}
        </span>
        <span className="font-mono tabular-nums" dir="ltr">
          {adcResolution}-bit · ~{(voltageInfo.adcFullScaleMv / 1000).toFixed(2)}V · 1 ADC ≈{" "}
          {displayDegreesPerCount.toFixed(2)}
          {unit}
          {voltageInfo.isCalibrated ? " (کالیبره)" : ""}
        </span>
      </div>

      {/* Threshold cutoffs */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-text-secondary">
            مرز تقسیم‌بندی بازه‌ها ({unit})
          </span>
          <span className="font-mono text-xs tabular-nums text-text-secondary" dir="ltr">
            {cutoffs.length}/4
          </span>
        </div>
        {cutoffs.length > 0 ? (
          <div className="grid grid-cols-2 gap-2">
            {cutoffs.map((cutoff, index) => (
              <label key={cutoff.id} className="flex min-w-0 items-center gap-1">
                <span className="shrink-0 font-mono text-xs tabular-nums text-text-secondary">
                  {index + 1}.
                </span>
                <Input
                  type="number"
                  dir="ltr"
                  min={min + 0.5}
                  max={max - 0.5}
                  step="0.5"
                  value={cutoff.value}
                  aria-label={`آستانه دمایی ${index + 1}`}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);

                    if (!Number.isFinite(nextValue)) return;
                    onChange({
                      ...interpretation,
                      gaugeRange: {
                        ...interpretation.gaugeRange,
                        cutoffs: cutoffs.map((item) =>
                          item.id === cutoff.id ? { ...item, value: nextValue } : item,
                        ),
                      },
                    });
                  }}
                  className="h-9 min-w-0 w-full bg-card-bg-solid font-mono text-base tabular-nums sm:h-8 sm:text-xs"
                />
                <button
                  type="button"
                  aria-label={`حذف آستانه ${index + 1}`}
                  onClick={() =>
                    onChange({
                      ...interpretation,
                      gaugeRange: {
                        ...interpretation.gaugeRange,
                        cutoffs: cutoffs.filter((item) => item.id !== cutoff.id),
                      },
                    })
                  }
                  className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-secondary hover:bg-card-bg-solid hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 sm:size-7"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </label>
            ))}
          </div>
        ) : (
          <p className="text-xs text-text-secondary">همه دماها در یک بازه نمایش داده می‌شوند.</p>
        )}
        <button
          type="button"
          disabled={cutoffs.length >= 4}
          onClick={handleAddCutoff}
          className="min-h-9 w-full cursor-pointer rounded-lg border border-border-color text-xs font-semibold text-text-secondary transition-colors hover:bg-card-bg-solid hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-8"
        >
          افزودن آستانه
        </button>
      </div>

      {/* Collapsible "More options" (arc preset, decimals, auto ticks, optional calibration) */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowMore((prev) => !prev)}
          aria-expanded={showMore}
          aria-controls={`${baseId}-more`}
          className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border-color bg-secondary/50 px-3 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-accent3/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <span>موارد بیشتر</span>
          <span className="flex items-center gap-2">
            <span className="text-micro font-normal text-text-secondary">{effectiveSummary}</span>
            <ChevronDown
              className={`size-4 text-text-secondary transition-transform duration-200 motion-reduce:transition-none ${
                showMore ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        <AutoHeight id={`${baseId}-more`} className="py-0.5">
          {showMore && (
            <Effect
              key="lm35-more-options"
              fade
              slide={SLIDE_MOTION}
              transition={reduceMotion ? { duration: 0 } : TRANSITION_CONFIG}
            >
              <div className="space-y-3 pt-3">
                <div className="grid grid-cols-1 gap-2.5 @min-[420px]:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor={`${baseId}-arc`} className="text-xs text-text-secondary">
                      فرم کمان گیج
                    </Label>
                    <Select
                      id={`${baseId}-arc`}
                      value={arcPreset}
                      onChange={(event) => handleArcPresetChange(event.target.value)}
                      className="h-9 bg-card-bg-solid font-sans text-xs"
                    >
                      {LM35_GAUGE_ARC_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id} className="bg-card-bg-solid">
                          {preset.label}
                        </option>
                      ))}
                      {arcPreset === "custom" && (
                        <option value="custom" className="bg-card-bg-solid">
                          سفارشی ({interpretation.gaugeStartAngle}° تا{" "}
                          {interpretation.gaugeEndAngle}°)
                        </option>
                      )}
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`${baseId}-decimals`} className="text-xs text-text-secondary">
                      رقم اعشار
                    </Label>
                    <Select
                      id={`${baseId}-decimals`}
                      value={interpretation.gaugeDecimals}
                      onChange={(event) =>
                        onChange({
                          ...interpretation,
                          gaugeDecimals: Number.parseInt(event.target.value, 10),
                        })
                      }
                      className="h-9 bg-card-bg-solid font-sans text-xs"
                    >
                      <option value={0} className="bg-card-bg-solid">
                        بدون اعشار (25)
                      </option>
                      <option value={1} className="bg-card-bg-solid">
                        1 رقم اعشار (25.4)
                      </option>
                      <option value={2} className="bg-card-bg-solid">
                        2 رقم اعشار (25.42)
                      </option>
                    </Select>
                  </div>
                </div>

                <p className="rounded-lg bg-secondary/60 px-2.5 py-1.5 text-micro leading-5 text-text-secondary">
                  تعداد درجه‌بندی (خطوط ریز دور گیج) به‌صورت خودکار از روی بازه{" "}
                  <bdi dir="ltr" className="font-mono tabular-nums text-text-primary">
                    {min}–{max} {unit}
                  </bdi>{" "}
                  برابر{" "}
                  <bdi dir="ltr" className="font-mono tabular-nums text-text-primary">
                    {autoTickCount}
                  </bdi>{" "}
                  بازه محاسبه می‌شود.
                </p>

                {moreOptionsContent}
              </div>
            </Effect>
          )}
        </AutoHeight>
      </div>
    </div>
  );
}
