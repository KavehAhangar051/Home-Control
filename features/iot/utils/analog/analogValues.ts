/**
 * @file features/iot/utils/analog/analogValues.ts
 * @description Conversion between raw ADC values and displayed values
 * (temperature, lux, gauge range and delta thresholds).
 */

import { clampAdcDeltaThreshold, getAdcMaxValue } from "./analogConfig";
import {
  interpolateMonotonicLdr,
  isValidAppliedLm35,
  resolveLdrAppliedForEval,
  resolveLm35TwoPointBounds,
} from "./analogInterpretationInternals";
import type { AnalogInputDisplayRange, AnalogInputInterpretationConfig } from "./analogTypes";

export function analogInputRawToDisplayValue(
  rawValue: number,
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): number {
  const maxValue = getAdcMaxValue(resolution);

  const raw = !Number.isFinite(rawValue)
    ? 0
    : Math.min(maxValue, Math.max(0, Math.round(rawValue)));

  if (!interpretation) return raw;

  const model = interpretation.model;

  if (model === "ldr") {
    const resolved = resolveLdrAppliedForEval(interpretation, maxValue, resolution);

    return resolved ? interpolateMonotonicLdr(raw, resolved.points, true, resolved.ascending) : raw;
  }

  if (model !== "lm35") return raw;

  const applied = interpretation.lm35Calibration?.applied;

  if (isValidAppliedLm35(applied)) {
    const v = applied.slope * raw + applied.offset;

    return v < 0 ? 0 : v > 150 ? 150 : v;
  }

  const { rawAt0C, rawAt100C } = resolveLm35TwoPointBounds(interpretation, maxValue);
  const v = ((raw - rawAt0C) * 100) / (rawAt100C - rawAt0C);

  return v < 0 ? 0 : v > 150 ? 150 : v;
}

export function analogInputDisplayToRawValue(
  displayValue: number,
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): number {
  const maxValue = getAdcMaxValue(resolution);

  const clampRaw = (v: number): number =>
    !Number.isFinite(v) ? 0 : Math.min(maxValue, Math.max(0, Math.round(v)));

  if (!interpretation) return clampRaw(displayValue);

  const model = interpretation.model;

  if (model === "ldr") {
    if (!Number.isFinite(displayValue)) return 0;

    const resolved = resolveLdrAppliedForEval(interpretation, maxValue, resolution);

    return resolved
      ? clampRaw(interpolateMonotonicLdr(displayValue, resolved.points, false, resolved.ascending))
      : clampRaw(displayValue);
  }

  if (model !== "lm35") return clampRaw(displayValue);

  const temperature = Number.isFinite(displayValue)
    ? displayValue < 0
      ? 0
      : displayValue > 150
        ? 150
        : displayValue
    : 0;

  const applied = interpretation.lm35Calibration?.applied;

  if (isValidAppliedLm35(applied)) {
    return clampRaw((temperature - applied.offset) / applied.slope);
  }

  const { rawAt0C, rawAt100C } = resolveLm35TwoPointBounds(interpretation, maxValue);

  return clampRaw(rawAt0C + temperature * 0.01 * (rawAt100C - rawAt0C));
}

export function getAnalogInputDisplayRange(
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): AnalogInputDisplayRange {
  if (interpretation?.model === "lm35") {
    return { min: 0, max: 150, unit: "°C", precision: 1 };
  }

  const maxValue = getAdcMaxValue(resolution);

  if (interpretation?.model === "ldr") {
    const resolved = resolveLdrAppliedForEval(interpretation, maxValue, resolution);

    if (resolved) {
      const pts = resolved.points;
      const firstLux = pts[0]!.lux;
      const lastLux = pts[pts.length - 1]!.lux;

      return {
        min: resolved.ascending ? firstLux : lastLux,
        max: resolved.ascending ? lastLux : firstLux,
        unit: "lx",
        precision: 0,
      };
    }
  }

  return { min: 0, max: maxValue, unit: "ADC", precision: 0 };
}

/** Converts an LM35 ADC delta to Celsius; other sensor models retain raw ADC units. */
export function analogInputRawDeltaToDisplayValue(
  rawDelta: number,
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): number {
  const delta = Number.isFinite(rawDelta) ? (rawDelta > 0 ? rawDelta : 0) : 0;

  if (interpretation?.model !== "lm35") return delta;

  const applied = interpretation.lm35Calibration?.applied;

  if (isValidAppliedLm35(applied)) {
    return delta * applied.slope;
  }

  const { rawAt0C, rawAt100C } = resolveLm35TwoPointBounds(
    interpretation,
    getAdcMaxValue(resolution),
  );

  return delta * (100 / Math.max(1, rawAt100C - rawAt0C));
}

/** Converts a user-entered Celsius delta into the raw ADC threshold used by ESP32. */
export function analogInputDisplayDeltaToRawValue(
  displayDelta: number,
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): number {
  if (interpretation?.model !== "lm35") return clampAdcDeltaThreshold(displayDelta, resolution);

  const applied = interpretation.lm35Calibration?.applied;

  if (isValidAppliedLm35(applied)) {
    return clampAdcDeltaThreshold(displayDelta / applied.slope, resolution);
  }

  const { rawAt0C, rawAt100C } = resolveLm35TwoPointBounds(
    interpretation,
    getAdcMaxValue(resolution),
  );

  const degreesPerCount = 100 / Math.max(1, rawAt100C - rawAt0C);

  return clampAdcDeltaThreshold(displayDelta / degreesPerCount, resolution);
}
