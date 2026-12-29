/**
 * @file features/iot/utils/analog/analogConfig.ts
 * @description ADC1 segment type guards, pin validation, resolution/threshold
 * clamps, hysteresis defaults and percent/voltage helpers.
 */

import { isJsonNumber } from "@/lib/json";
import {
  ADC1_ALLOWED_PINS,
  ANALOG_INPUT_TYPE,
  DEFAULT_ADC_DELTA_THRESHOLD,
  DEFAULT_ADC_RESOLUTION,
  DEFAULT_ADC_SAMPLE_INTERVAL_MS,
  ESP32_ADC_FULL_SCALE_MV,
  MAX_ADC_RESOLUTION,
  MAX_ADC_SAMPLE_INTERVAL_MS,
  MIN_ADC_DELTA_THRESHOLD,
  MIN_ADC_RESOLUTION,
  MIN_ADC_SAMPLE_INTERVAL_MS,
} from "./analogConstants";
import type { AnalogInputSegmentOptions, NormalizedAnalogInputConfig } from "./analogTypes";

const ADC1_ALLOWED_PIN_SET: ReadonlySet<number> = new Set(ADC1_ALLOWED_PINS);
const DEFAULT_ADC_HIGH_THRESHOLD = 0;
const DEFAULT_ADC_LOW_THRESHOLD = 0;
const ADC_REFERENCE_VOLTAGE = ESP32_ADC_FULL_SCALE_MV / 1000;
const DEFAULT_ANALOG_HYSTERESIS_12BIT = 30;
const DEFAULT_ANALOG_HYSTERESIS_8BIT = 5;

/** Returns true when a segment type string represents an ESP32 ADC1 analog input. */
export function isAnalogInputType(type?: string | null): boolean {
  return type === ANALOG_INPUT_TYPE;
}

/** Returns true when a segment record is an ADC1 analog input. */
export function isAnalogInputSegment(segment?: { type?: string } | null): boolean {
  return Boolean(segment && isAnalogInputType(segment.type));
}

/** Returns true when a segment record is a digital input (`type === "input"`). */
export function isDigitalInputSegment(segment?: { type?: string } | null): boolean {
  return Boolean(segment && segment.type === "input");
}

/** Returns true when a segment type is read-only (digital `input` or analog `analog_input`). */
export function isReadOnlyInputType(type?: string | null): boolean {
  return type === "input" || isAnalogInputType(type);
}

/** Returns true when a segment record is read-only and must not receive write commands. */
export function isReadOnlyInputSegment(segment?: { type?: string } | null): boolean {
  return Boolean(segment && isReadOnlyInputType(segment.type));
}

/** Checks whether a GPIO pin is one of the 10 firmware-allowed ESP32-S3 ADC1 channels (GPIO 1..10). */
export function isValidAdc1Pin(pin: number | string): boolean {
  const num = isJsonNumber(pin) ? pin : Number.parseInt(pin.trim(), 10);

  return Number.isInteger(num) && ADC1_ALLOWED_PIN_SET.has(num);
}

/** Clamps ADC resolution to the hardware-supported 8..12 bit range (default 12). */
export function clampAdcResolution(resolution?: number | null): number {
  if (resolution === undefined || resolution === null) {
    return DEFAULT_ADC_RESOLUTION;
  }

  if (
    resolution >= MIN_ADC_RESOLUTION &&
    resolution <= MAX_ADC_RESOLUTION &&
    (resolution | 0) === resolution
  ) {
    return resolution;
  }

  if (!Number.isFinite(resolution)) {
    return DEFAULT_ADC_RESOLUTION;
  }

  const rounded = Math.round(resolution);

  return rounded < MIN_ADC_RESOLUTION
    ? MIN_ADC_RESOLUTION
    : rounded > MAX_ADC_RESOLUTION
      ? MAX_ADC_RESOLUTION
      : rounded;
}

/** Computes maximum ADC readout `(1 << resolution) - 1` for a given bit resolution. */
export function getAdcMaxValue(resolution?: number | null): number {
  if (resolution === undefined || resolution === null || resolution === 12) {
    return 4095;
  }

  return (1 << clampAdcResolution(resolution)) - 1;
}

/** Clamps a raw ADC reading into `0..maxValue` for the given resolution. */
export function clampAdcValue(value: number, resolution?: number | null): number {
  const maxVal = getAdcMaxValue(resolution);

  if (!Number.isFinite(value)) return 0;

  return Math.min(maxVal, Math.max(0, Math.round(value)));
}

/** Clamps ADC sampling interval to `50..60000` ms (default `500`). */
export function clampAdcSampleInterval(intervalMs?: number | null): number {
  if (intervalMs === undefined || intervalMs === null || !Number.isFinite(intervalMs)) {
    return DEFAULT_ADC_SAMPLE_INTERVAL_MS;
  }

  return Math.min(
    MAX_ADC_SAMPLE_INTERVAL_MS,
    Math.max(MIN_ADC_SAMPLE_INTERVAL_MS, Math.round(intervalMs)),
  );
}

/** Clamps ADC delta threshold into `1..maxValue` (default `40`). */
export function clampAdcDeltaThreshold(delta?: number | null, resolution?: number | null): number {
  const maxVal = getAdcMaxValue(resolution);

  if (delta === undefined || delta === null || !Number.isFinite(delta)) {
    return Math.min(maxVal, DEFAULT_ADC_DELTA_THRESHOLD);
  }

  return Math.min(maxVal, Math.max(MIN_ADC_DELTA_THRESHOLD, Math.round(delta)));
}

/**
 * Enforces the Schmitt-Trigger threshold invariant:
 * `0 <= adcLowThreshold <= adcHighThreshold <= maxValue`, and when `adcHighThreshold === 0`,
 * `adcLowThreshold` is forced to `0` (comparator & rule engine disabled).
 */
export function normalizeAdcThresholds(
  highThreshold?: number | null,
  lowThreshold?: number | null,
  resolution?: number | null,
) {
  const maxVal = getAdcMaxValue(resolution);

  const rawHigh =
    highThreshold === undefined || highThreshold === null || !Number.isFinite(highThreshold)
      ? DEFAULT_ADC_HIGH_THRESHOLD
      : Math.round(highThreshold);

  const adcHighThreshold = Math.min(maxVal, Math.max(0, rawHigh));

  if (adcHighThreshold === 0) {
    return { adcHighThreshold: 0, adcLowThreshold: 0 };
  }

  const rawLow =
    lowThreshold === undefined || lowThreshold === null || !Number.isFinite(lowThreshold)
      ? DEFAULT_ADC_LOW_THRESHOLD
      : Math.round(lowThreshold);

  const adcLowThreshold = Math.min(adcHighThreshold, Math.max(0, rawLow));

  return { adcHighThreshold, adcLowThreshold };
}

/** Normalizes all ADC1 configuration fields into valid firmware ranges. */
export function normalizeAnalogInputConfig(
  options?: AnalogInputSegmentOptions | null,
): NormalizedAnalogInputConfig {
  const adcResolution = clampAdcResolution(options?.adcResolution);
  const adcSampleIntervalMs = clampAdcSampleInterval(options?.adcSampleIntervalMs);
  const adcDeltaThreshold = clampAdcDeltaThreshold(options?.adcDeltaThreshold, adcResolution);

  const { adcHighThreshold, adcLowThreshold } = normalizeAdcThresholds(
    options?.adcHighThreshold,
    options?.adcLowThreshold,
    adcResolution,
  );

  return {
    adcResolution,
    adcSampleIntervalMs,
    adcDeltaThreshold,
    adcHighThreshold,
    adcLowThreshold,
  };
}

/** Converts a raw ADC value to a whole percentage `0..100`. */
export function adcValueToPercent(value: number, resolution?: number | null): number {
  const maxVal = getAdcMaxValue(resolution);
  const clamped = clampAdcValue(value, resolution);

  return Math.round((clamped / maxVal) * 100);
}

/** Converts a percentage `0..100` to a raw ADC value `0..maxValue` for the given resolution. */
export function percentToAdcValue(percent: number, resolution?: number | null): number {
  const maxVal = getAdcMaxValue(resolution);
  const clampedPct = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;

  return Math.round((clampedPct / 100) * maxVal);
}

/** Converts a raw ADC value to an approximate voltage string `0.00..3.10` (~3.1V ESP32 ADC_11db). */
export function adcValueToVoltage(value: number, resolution?: number | null): string {
  const maxVal = getAdcMaxValue(resolution);
  const clamped = clampAdcValue(value, resolution);

  return ((clamped / maxVal) * ADC_REFERENCE_VOLTAGE).toFixed(2);
}

/** Computes maximum valid hysteresis `floor(maxAdcValue / 2)` for a given resolution. */
export function getMaxAnalogHysteresis(resolution?: number | null): number {
  return Math.floor(getAdcMaxValue(resolution) / 2);
}

/** Returns resolution-aware suggested default hysteresis (`5` for 8-bit, `30` for 12-bit). */
export function getSuggestedAnalogHysteresis(resolution?: number | null): number {
  const res = clampAdcResolution(resolution);

  if (res <= 8) return DEFAULT_ANALOG_HYSTERESIS_8BIT;

  if (res <= 10) return 15;

  return DEFAULT_ANALOG_HYSTERESIS_12BIT;
}
