import { isJsonNumber } from "@/lib/json";
/**
 * Domain utilities, presets, and hardware constraints for ESP32 ADC1 (`analog_input`) segments.
 * Mirrors the firmware contract defined in ANALOG_INPUT_SPEC.md.
 */

export const ANALOG_INPUT_TYPE = "analog_input" as const;

/** Hardware-enforced ADC1 GPIO pins (ADC2 pins conflict with WiFi and are rejected by firmware). */
export const ADC1_ALLOWED_PINS: readonly number[] = [32, 33, 34, 35, 36, 39];

const ADC1_ALLOWED_PIN_SET: ReadonlySet<number> = new Set(ADC1_ALLOWED_PINS);

/** Input-only ADC1 pins without internal pull-up/down resistors (ideal for analog sensors). */
export const ADC_INPUT_ONLY_PINS: ReadonlySet<number> = new Set([34, 35, 36, 39]);

export const MIN_ADC_RESOLUTION = 8;
export const MAX_ADC_RESOLUTION = 12;
export const DEFAULT_ADC_RESOLUTION = 12;

export const MIN_ADC_SAMPLE_INTERVAL_MS = 50;
export const MAX_ADC_SAMPLE_INTERVAL_MS = 60000;
export const DEFAULT_ADC_SAMPLE_INTERVAL_MS = 500;

export const MIN_ADC_DELTA_THRESHOLD = 1;
export const DEFAULT_ADC_DELTA_THRESHOLD = 40;

const DEFAULT_ADC_HIGH_THRESHOLD = 0;
const DEFAULT_ADC_LOW_THRESHOLD = 0;

const ADC_REFERENCE_VOLTAGE = 3.3;

export const RULE_TRIGGER_DOUBLE_CLICK = -1 as const;
export const RULE_ANALOG_VALUE_UNSET = -1 as const;
export const MAX_ANALOG_RANGE_RULES = 6;
export const MAX_RULE_ACTIONS_PER_SIDE = 6;
export const MAX_RULE_CONDITIONS_PER_ACTION = 4;
const DEFAULT_ANALOG_HYSTERESIS_12BIT = 30;
const DEFAULT_ANALOG_HYSTERESIS_8BIT = 5;
export const DIGITAL_HOLD_TIME_VALUES = [0, -1, 3, 5, 10] as const;

export type AnalogInputSource = "sensor" | "resistor";
export type AnalogInterpretationModel = "raw" | "lm35";
export type AnalogDisplayMode = "text" | "gauge";

export interface AnalogInputInterpretationConfig {
  model: AnalogInterpretationModel;
  displayMode: AnalogDisplayMode;
  lm35Calibration: { rawAt0C: number; rawAt100C: number };
}

export interface AnalogInputSegmentOptions {
  source?: AnalogInputSource;
  interpretation?: AnalogInputInterpretationConfig;
  adcResolution?: number;
  adcSampleIntervalMs?: number;
  adcDeltaThreshold?: number;
  adcHighThreshold?: number;
  adcLowThreshold?: number;
}

export interface NormalizedAnalogInputConfig {
  adcResolution: number;
  adcSampleIntervalMs: number;
  adcDeltaThreshold: number;
  adcHighThreshold: number;
  adcLowThreshold: number;
}

/**
 * LM35 outputs 10mV/°C. This starting point estimates the ADC count for 100°C
 * from the ESP32 original-chip ADC_11db range (~3100mV); calibrate on the target board.
 */
export function getDefaultAnalogInputInterpretation(
  resolution?: number | null,
): AnalogInputInterpretationConfig {
  const maxValue = getAdcMaxValue(resolution);
  return {
    model: "raw",
    displayMode: "text",
    lm35Calibration: { rawAt0C: 0, rawAt100C: Math.max(1, Math.round((maxValue * 1000) / 3100)) },
  };
}

export function normalizeAnalogInputInterpretation(
  raw?: {
    model?: AnalogInterpretationModel;
    displayMode?: AnalogDisplayMode;
    lm35Calibration?: { rawAt0C?: number; rawAt100C?: number };
  } | null,
  source: AnalogInputSource = "sensor",
  resolution?: number | null,
): AnalogInputInterpretationConfig {
  const defaults = getDefaultAnalogInputInterpretation(resolution);
  const maxValue = getAdcMaxValue(resolution);
  const rawZero = raw?.lm35Calibration?.rawAt0C;
  const rawHundred = raw?.lm35Calibration?.rawAt100C;
  const rawAt0C = Number.isFinite(rawZero)
    ? Math.min(maxValue, Math.max(0, Math.round(Number(rawZero))))
    : defaults.lm35Calibration.rawAt0C;
  const rawAt100C = Number.isFinite(rawHundred)
    ? Math.min(maxValue, Math.max(0, Math.round(Number(rawHundred))))
    : defaults.lm35Calibration.rawAt100C;
  const calibrationIsValid = rawAt100C > rawAt0C;

  return {
    model: source === "sensor" && raw?.model === "lm35" ? "lm35" : "raw",
    displayMode: raw?.displayMode === "gauge" ? "gauge" : "text",
    lm35Calibration: calibrationIsValid ? { rawAt0C, rawAt100C } : defaults.lm35Calibration,
  };
}

export function rescaleAnalogInputInterpretation(
  interpretation: AnalogInputInterpretationConfig,
  source: AnalogInputSource,
  fromResolution: number,
  toResolution: number,
): AnalogInputInterpretationConfig {
  const fromMax = getAdcMaxValue(fromResolution);
  const toMax = getAdcMaxValue(toResolution);
  return normalizeAnalogInputInterpretation(
    {
      ...interpretation,
      lm35Calibration: {
        rawAt0C: Math.round((interpretation.lm35Calibration.rawAt0C / fromMax) * toMax),
        rawAt100C: Math.round((interpretation.lm35Calibration.rawAt100C / fromMax) * toMax),
      },
    },
    source,
    toResolution,
  );
}

export function analogInputRawToDisplayValue(
  rawValue: number,
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): number {
  const config = normalizeAnalogInputInterpretation(interpretation, "sensor", resolution);
  const raw = clampAdcValue(rawValue, resolution);
  if (config.model !== "lm35") return raw;
  const { rawAt0C, rawAt100C } = config.lm35Calibration;
  return Math.min(150, Math.max(0, ((raw - rawAt0C) * 100) / (rawAt100C - rawAt0C)));
}

export function analogInputDisplayToRawValue(
  displayValue: number,
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): number {
  const config = normalizeAnalogInputInterpretation(interpretation, "sensor", resolution);
  if (config.model !== "lm35") return clampAdcValue(displayValue, resolution);
  const temperature = Number.isFinite(displayValue) ? Math.min(150, Math.max(0, displayValue)) : 0;
  const { rawAt0C, rawAt100C } = config.lm35Calibration;
  return clampAdcValue(rawAt0C + (temperature / 100) * (rawAt100C - rawAt0C), resolution);
}

export function getAnalogInputDisplayRange(
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): { min: number; max: number; unit: string; precision: number } {
  const config = normalizeAnalogInputInterpretation(interpretation, "sensor", resolution);
  return config.model === "lm35"
    ? { min: 0, max: 150, unit: "°C", precision: 1 }
    : { min: 0, max: getAdcMaxValue(resolution), unit: "ADC", precision: 0 };
}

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

/** Checks whether a GPIO pin is one of the 6 firmware-allowed ESP32 ADC1 channels. */
export function isValidAdc1Pin(pin: number | string): boolean {
  const num = isJsonNumber(pin) ? pin : Number.parseInt(pin.trim(), 10);

  return Number.isInteger(num) && ADC1_ALLOWED_PIN_SET.has(num);
}

/** Clamps ADC resolution to the hardware-supported 8..12 bit range (default 12). */
export function clampAdcResolution(resolution?: number | null): number {
  if (resolution === undefined || resolution === null || !Number.isFinite(resolution)) {
    return DEFAULT_ADC_RESOLUTION;
  }

  return Math.min(MAX_ADC_RESOLUTION, Math.max(MIN_ADC_RESOLUTION, Math.round(resolution)));
}

/** Computes maximum ADC readout `(1 << resolution) - 1` for a given bit resolution. */
export function getAdcMaxValue(resolution?: number | null): number {
  const res = clampAdcResolution(resolution);

  return (1 << res) - 1;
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

/** Converts a raw ADC value to an approximate voltage string `0.00..3.30` (3.3V reference). */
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
