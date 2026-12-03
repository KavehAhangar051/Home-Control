"use client";

import { useState } from "react";
import { useOptionalDashboard } from "@/features/dashboard/context/DashboardContext";
import {
  clampAdcDeltaThreshold,
  clampAdcResolution,
  clampAdcSampleInterval,
  getAdcMaxValue,
  MAX_ADC_RESOLUTION,
  MIN_ADC_RESOLUTION,
  MIN_ADC_SAMPLE_INTERVAL_MS,
  MAX_ADC_SAMPLE_INTERVAL_MS,
  MIN_ADC_DELTA_THRESHOLD,
  normalizeAnalogInputConfig,
} from "@/features/iot/utils/analogInput";
import type { SegmentData } from "../core/types";

interface AnalogInputConfigEditorProps {
  segment: SegmentData;
  onApplied?: () => void;
}

/**
 * Settings-menu editor for analog inputs.
 * Keeps interpretation metadata in the dashboard and sends only ADC settings to the device.
 */
export default function AnalogInputConfigEditor({
  segment,
  onApplied,
}: AnalogInputConfigEditorProps) {
  const dashboard = useOptionalDashboard();
  const initial = normalizeAnalogInputConfig({
    adcResolution: segment.adcResolution,
    adcSampleIntervalMs: segment.adcSampleIntervalMs,
    adcDeltaThreshold: segment.adcDeltaThreshold,
    // Preserve legacy device-side thresholds without exposing them as user conditions.
    adcHighThreshold: segment.adcHighThreshold,
    adcLowThreshold: segment.adcLowThreshold,
  });

  const [source, setSource] = useState<"sensor" | "resistor">(
    segment.analogInputSource === "resistor" ? "resistor" : "sensor",
  );
  const [resolution, setResolution] = useState(initial.adcResolution);
  const [sampleIntervalMs, setSampleIntervalMs] = useState(initial.adcSampleIntervalMs);
  const [deltaThreshold, setDeltaThreshold] = useState(initial.adcDeltaThreshold);

  const maxValue = getAdcMaxValue(resolution);

  const handleResolutionChange = (value: number) => {
    const nextResolution = clampAdcResolution(value);
    setResolution(nextResolution);
    setDeltaThreshold((current) => clampAdcDeltaThreshold(current, nextResolution));
  };

  const handleSave = () => {
    if (!dashboard?.handleUpdateAnalogInputConfig) return;

    const normalized = normalizeAnalogInputConfig({
      adcResolution: resolution,
      adcSampleIntervalMs: clampAdcSampleInterval(sampleIntervalMs),
      adcDeltaThreshold: clampAdcDeltaThreshold(deltaThreshold, resolution),
      // Keep existing legacy thresholds intact; they are no longer configurable here.
      adcHighThreshold: segment.adcHighThreshold,
      adcLowThreshold: segment.adcLowThreshold,
    });

    dashboard.handleUpdateAnalogInputConfig(segment.id, {
      source,
      ...normalized,
    });
    onApplied?.();
  };

  return (
    <div className="flex flex-col gap-2.5 text-right" dir="rtl">
      <div className="space-y-1.5">
        <label htmlFor={`analog-source-${segment.id}`} className="text-[11px] font-semibold text-text-secondary">
          چه چیزی به این ورودی متصل است؟
        </label>
        <select
          id={`analog-source-${segment.id}`}
          value={source}
          onChange={(event) => setSource(event.target.value as "sensor" | "resistor")}
          className="h-8 w-full rounded-lg border border-border-color bg-secondary px-2 text-xs text-text-primary outline-none focus:border-accent3"
        >
          <option value="sensor">سنسور آنالوگ</option>
          <option value="resistor">مقاومت معمولی</option>
        </select>
        <p className="text-[10px] leading-4 text-text-muted">
          این انتخاب فقط تفسیر مقدار در داشبورد را مشخص می‌کند و روی رفتار ESP32 اثری ندارد.
        </p>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-xl border border-border-color bg-secondary px-2.5 py-1.5">
        <span className="text-[11px] text-text-secondary">دقت ADC</span>
        <div className="flex items-center gap-1" dir="ltr">
          {([8, 9, 10, 11, 12] as const).map((bits) => (
            <button
              key={bits}
              type="button"
              onClick={() => handleResolutionChange(bits)}
              aria-pressed={resolution === bits}
              className={`h-6 min-w-7 rounded-md px-1.5 font-mono text-[10px] font-semibold transition-colors cursor-pointer ${
                resolution === bits
                  ? "bg-accent3 text-accent3-foreground"
                  : "bg-card-bg-solid text-text-muted hover:text-text-primary"
              }`}
            >
              {bits}b
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-[10px] text-text-muted">فاصله نمونه‌برداری (ms)</span>
          <input
            type="number"
            dir="ltr"
            min={MIN_ADC_SAMPLE_INTERVAL_MS}
            max={MAX_ADC_SAMPLE_INTERVAL_MS}
            value={sampleIntervalMs}
            onChange={(event) => setSampleIntervalMs(Number(event.target.value))}
            onBlur={() => setSampleIntervalMs((value) => clampAdcSampleInterval(value))}
            className="h-7.5 w-full rounded-lg border border-border-color bg-secondary px-2 font-mono text-xs tabular-nums text-text-primary outline-none focus:border-accent3"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px] text-text-muted">حداقل تغییر (Delta)</span>
          <input
            type="number"
            dir="ltr"
            min={MIN_ADC_DELTA_THRESHOLD}
            max={maxValue}
            value={deltaThreshold}
            onChange={(event) => setDeltaThreshold(Number(event.target.value))}
            onBlur={() => setDeltaThreshold((value) => clampAdcDeltaThreshold(value, resolution))}
            className="h-7.5 w-full rounded-lg border border-border-color bg-secondary px-2 font-mono text-xs tabular-nums text-text-primary outline-none focus:border-accent3"
          />
        </label>
      </div>

      <p className="text-[10px] leading-4 text-text-muted">
        تغییرات ADC روی دستگاه اعمال می‌شود؛ نوع اتصال فقط در داشبورد ذخیره می‌شود.
      </p>

      <button
        type="button"
        disabled={resolution < MIN_ADC_RESOLUTION || resolution > MAX_ADC_RESOLUTION}
        onClick={handleSave}
        className="h-8 w-full rounded-xl bg-accent3 px-3 text-xs font-semibold text-accent3-foreground transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
      >
        ذخیره تنظیمات
      </button>
    </div>
  );
}
