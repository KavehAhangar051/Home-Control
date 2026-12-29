/**
 * @file features/iot/utils/analog/lm35Gauge.ts
 * @description LM35 temperature unit helpers, gauge arc presets, unit/range
 * conversions and live voltage-to-ADC summary.
 */

import { isJsonString } from "@/lib/json";
import { getAdcMaxValue } from "./analogConfig";
import {
  ESP32_ADC_FULL_SCALE_MV,
  LM35_MAX_C,
  LM35_MAX_VOLTAGE_V,
  LM35_MIN_C,
  LM35_MV_PER_C,
} from "./analogConstants";
import {
  isValidAppliedLm35,
  resolveLm35TwoPointBounds,
} from "./analogInterpretationInternals";
import type { AnalogInputInterpretationConfig } from "./analogTypes";
import { analogInputRawDeltaToDisplayValue } from "./analogValues";

export type Lm35TemperatureUnit = "°C" | "°F";

export interface Lm35GaugeArcPreset {
  id: "standard" | "wide" | "half" | "full";
  label: string;
  startAngle: number;
  endAngle: number;
}

export const LM35_GAUGE_ARC_PRESETS: readonly Lm35GaugeArcPreset[] = [
  { id: "standard", label: "کمان استاندارد (باز پایین)", startAngle: 40, endAngle: 320 },
  { id: "wide", label: "کمان باز (240°)", startAngle: 60, endAngle: 300 },
  { id: "half", label: "نیم‌دایره بالا (180°)", startAngle: 90, endAngle: 270 },
  { id: "full", label: "دایره کامل (360°)", startAngle: 0, endAngle: 360 },
];

export function normalizeLm35Unit(unit?: string | null): Lm35TemperatureUnit {
  const cleaned = isJsonString(unit) ? unit.trim().toUpperCase() : "";

  return cleaned === "°F" || cleaned === "F" || cleaned === "FAHRENHEIT" ? "°F" : "°C";
}

export function celsiusToFahrenheit(celsius: number): number {
  return (celsius * 9) / 5 + 32;
}

export function fahrenheitToCelsius(fahrenheit: number): number {
  return ((fahrenheit - 32) * 5) / 9;
}

export function celsiusToGaugeUnit(celsius: number, unit?: string | null): number {
  return normalizeLm35Unit(unit) === "°F" ? celsiusToFahrenheit(celsius) : celsius;
}

export function gaugeUnitToCelsius(value: number, unit?: string | null): number {
  return normalizeLm35Unit(unit) === "°F" ? fahrenheitToCelsius(value) : value;
}

export function getLm35UnitBounds(unit?: string | null): { min: number; max: number } {
  return normalizeLm35Unit(unit) === "°F"
    ? { min: 32, max: 302 }
    : { min: LM35_MIN_C, max: LM35_MAX_C };
}

/**
 * Picks a clean tick interval count automatically from the gauge span so ticks
 * remain evenly spaced and readable without manual tuning.
 */
export function computeSmartGaugeTickCount(min: number, max: number, unit?: string | null): number {
  const span = Math.max(1, max - min);

  const candidates =
    normalizeLm35Unit(unit) === "°F" ? [1, 2, 5, 10, 20, 25, 50] : [0.5, 1, 2, 5, 10, 20, 25];

  for (let i = 0; i < candidates.length; i++) {
    const count = span / candidates[i]!;

    if (count >= 12 && count <= 40 && Math.abs(count - Math.round(count)) < 1e-6) {
      return Math.round(count);
    }
  }

  for (let i = 0; i < candidates.length; i++) {
    const count = Math.round(span / candidates[i]!);

    if (count >= 10 && count <= 40) return count;
  }

  return Math.min(40, Math.max(10, Math.round(span)));
}

export function resolveLm35ArcPreset(
  startAngle: number,
  endAngle: number,
): Lm35GaugeArcPreset["id"] | "custom" {
  const match = LM35_GAUGE_ARC_PRESETS.find(
    (preset) => preset.startAngle === startAngle && preset.endAngle === endAngle,
  );

  return match ? match.id : "custom";
}

function roundHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

/** Converts an LM35 gauge config atomically between °C and °F without touching calibration. */
export function convertLm35GaugeUnit(
  config: AnalogInputInterpretationConfig,
  nextUnit: Lm35TemperatureUnit,
): AnalogInputInterpretationConfig {
  const fromUnit = normalizeLm35Unit(config.gaugeUnit);

  if (fromUnit === nextUnit) {
    return { ...config, gaugeUnit: nextUnit };
  }

  const bounds = getLm35UnitBounds(nextUnit);

  const convert = (value: number) =>
    fromUnit === "°C" ? celsiusToFahrenheit(value) : fahrenheitToCelsius(value);

  const min = Math.min(
    bounds.max - 1,
    Math.max(bounds.min, Math.round(convert(config.gaugeRange.min))),
  );

  const max = Math.min(bounds.max, Math.max(min + 1, Math.round(convert(config.gaugeRange.max))));

  const cutoffs = config.gaugeRange.cutoffs
    .map((cutoff) => ({
      ...cutoff,
      value: Math.min(max - 0.5, Math.max(min + 0.5, roundHalf(convert(cutoff.value)))),
    }))
    .filter((cutoff) => cutoff.value > min && cutoff.value < max)
    .sort((left, right) => left.value - right.value)
    .filter((cutoff, index, list) => index === 0 || cutoff.value !== list[index - 1]!.value);

  return {
    ...config,
    gaugeUnit: nextUnit,
    gaugeTickCount: computeSmartGaugeTickCount(min, max, nextUnit),
    gaugeRange: { min, max, cutoffs },
  };
}

/** Updates LM35 gauge min/max and dynamically recomputes tick count and valid cutoffs. */
export function applyLm35GaugeRange(
  config: AnalogInputInterpretationConfig,
  nextMin: number,
  nextMax: number,
): AnalogInputInterpretationConfig {
  const unit = normalizeLm35Unit(config.gaugeUnit);
  const bounds = getLm35UnitBounds(unit);
  const min = Math.min(bounds.max - 1, Math.max(bounds.min, nextMin));
  const max = Math.min(bounds.max, Math.max(min + 1, nextMax));

  const cutoffs = config.gaugeRange.cutoffs
    .filter((cutoff) => Number.isFinite(cutoff.value) && cutoff.value > min && cutoff.value < max)
    .sort((left, right) => left.value - right.value);

  return {
    ...config,
    gaugeTickCount: computeSmartGaugeTickCount(min, max, unit),
    gaugeRange: { min, max, cutoffs },
  };
}

/** Returns live LM35 voltage-to-ADC summary derived from active calibration and resolution. */
export function getLm35VoltageInfo(
  interpretation: AnalogInputInterpretationConfig,
  resolution?: number | null,
) {
  const maxValue = getAdcMaxValue(resolution);
  const degreesPerCount = analogInputRawDeltaToDisplayValue(1, interpretation, resolution);
  const countsPerC = degreesPerCount > 0 ? 1 / degreesPerCount : 0;
  const applied = interpretation.lm35Calibration?.applied;
  const isCalibrated = isValidAppliedLm35(applied);
  const bounds = resolveLm35TwoPointBounds(interpretation, maxValue);

  const rawAt0C = isCalibrated ? Math.round(-applied.offset / applied.slope) : bounds.rawAt0C;
  const rawAt100C = isCalibrated
    ? Math.round((100 - applied.offset) / applied.slope)
    : bounds.rawAt100C;
  const rawAt150C = isCalibrated
    ? Math.round((LM35_MAX_C - applied.offset) / applied.slope)
    : Math.round(rawAt0C + (rawAt100C - rawAt0C) * 1.5);
  const adcFullScaleMv = isCalibrated
    ? Math.round(maxValue * applied.slope * LM35_MV_PER_C)
    : ESP32_ADC_FULL_SCALE_MV;

  return {
    mvPerC: LM35_MV_PER_C,
    maxTempC: LM35_MAX_C,
    maxVoltageV: LM35_MAX_VOLTAGE_V,
    adcFullScaleMv,
    rawAt0C: Math.min(maxValue, Math.max(0, rawAt0C)),
    rawAt100C: Math.min(maxValue, Math.max(0, rawAt100C)),
    rawAt150C: Math.min(maxValue, Math.max(0, rawAt150C)),
    degreesPerCount,
    countsPerC,
    isCalibrated,
  };
}
