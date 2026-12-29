import {
  GENERATED_PROTOCOL_BOUNDS,
  GENERATED_PROTOCOL_SENTINELS,
} from "@/features/iot/services/mqtt/protocol.generated";
import { isJsonNumber, isJsonString } from "@/lib/json";
/**
 * Domain utilities, presets, and hardware constraints for ESP32-S3 ADC1 (`analog_input`) segments.
 * Mirrors the firmware contract defined in GpioAdc.h and protocol/binary-protocol.schema.json.
 */

export const ANALOG_INPUT_TYPE = "analog_input" as const;

/** Hardware-enforced ESP32-S3 ADC1 GPIO pins (GPIO 1..10; ADC2 pins conflict with WiFi and are rejected by firmware). */
export const ADC1_ALLOWED_PINS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const ADC1_ALLOWED_PIN_SET: ReadonlySet<number> = new Set(ADC1_ALLOWED_PINS);

/** Input-only ADC1 pins (none in 0..39 on ESP32-S3; retained empty for shared selector compatibility). */
export const ADC_INPUT_ONLY_PINS: ReadonlySet<number> = new Set();

export const MIN_ADC_RESOLUTION = GENERATED_PROTOCOL_BOUNDS.MIN_ADC_RESOLUTION;
export const MAX_ADC_RESOLUTION = GENERATED_PROTOCOL_BOUNDS.MAX_ADC_RESOLUTION;
export const DEFAULT_ADC_RESOLUTION = GENERATED_PROTOCOL_BOUNDS.DEFAULT_ADC_RESOLUTION;

export const MIN_ADC_SAMPLE_INTERVAL_MS = GENERATED_PROTOCOL_BOUNDS.MIN_ADC_SAMPLE_INTERVAL_MS;
export const MAX_ADC_SAMPLE_INTERVAL_MS = GENERATED_PROTOCOL_BOUNDS.MAX_ADC_SAMPLE_INTERVAL_MS;

export const DEFAULT_ADC_SAMPLE_INTERVAL_MS =
  GENERATED_PROTOCOL_BOUNDS.DEFAULT_ADC_SAMPLE_INTERVAL_MS;

export const MIN_ADC_DELTA_THRESHOLD = GENERATED_PROTOCOL_BOUNDS.MIN_ADC_DELTA_THRESHOLD;
export const DEFAULT_ADC_DELTA_THRESHOLD = GENERATED_PROTOCOL_BOUNDS.DEFAULT_ADC_DELTA_THRESHOLD;
const MAX_ANALOG_VALUE_LIMIT = 200000;
export const MAX_INTERPRETED_ANALOG_VALUE = MAX_ANALOG_VALUE_LIMIT;
export const MIN_LDR_CALIBRATION_LUX = 0;
export const MAX_LDR_CALIBRATION_LUX = MAX_ANALOG_VALUE_LIMIT;
export const MAX_LDR_CALIBRATION_POINTS = 32;

const DEFAULT_ADC_HIGH_THRESHOLD = 0;
const DEFAULT_ADC_LOW_THRESHOLD = 0;

/** Standard LM35 linear output scale factor (`10 mV/°C`; 150°C = 1.50V). */
export const LM35_MV_PER_C = 10;
export const LM35_MIN_C = 0;
export const LM35_MAX_C = 150;
export const LM35_MAX_VOLTAGE_V = (LM35_MAX_C * LM35_MV_PER_C) / 1000;
export const DEFAULT_LM35_SAMPLE_INTERVAL_MS = 1000;
export const DEFAULT_LM35_DELTA_C = 0.5;

/**
 * Nominal ESP32 / ESP32-S3 ADC_11db full-scale voltage in millivolts (~3.10V).
 * Shared by both default LM35 temperature math and displayed ADC voltage estimates
 * so 150°C (1.50V) and raw ADC voltage readouts never disagree.
 */
export const ESP32_ADC_FULL_SCALE_MV = 3100;
const ADC_REFERENCE_VOLTAGE = ESP32_ADC_FULL_SCALE_MV / 1000;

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

export const RULE_TRIGGER_DOUBLE_CLICK = GENERATED_PROTOCOL_SENTINELS.RULE_TRIGGER_DOUBLE_CLICK;
export const MAX_ANALOG_RANGE_RULES = GENERATED_PROTOCOL_BOUNDS.MAX_ANALOG_RANGE_RULES;
export const MAX_RULE_ACTIONS_PER_SIDE = GENERATED_PROTOCOL_BOUNDS.MAX_RULE_ACTIONS_PER_SIDE;

export const MAX_ANALOG_RANGE_ACTIONS_PER_EDGE =
  GENERATED_PROTOCOL_BOUNDS.MAX_ANALOG_RANGE_ACTIONS_PER_EDGE;

export const MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS =
  GENERATED_PROTOCOL_BOUNDS.MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS;

export const MAX_RULE_CONDITIONS_PER_ACTION =
  GENERATED_PROTOCOL_BOUNDS.MAX_RULE_CONDITIONS_PER_ACTION;

export const MAX_RULE_EVENT_WINDOW_SEC = GENERATED_PROTOCOL_BOUNDS.MAX_RULE_EVENT_WINDOW_SEC;

export const MIN_HOLD_REPEAT_INTERVAL_MS = GENERATED_PROTOCOL_BOUNDS.MIN_HOLD_REPEAT_INTERVAL_MS;

export const MAX_HOLD_REPEAT_INTERVAL_MS = GENERATED_PROTOCOL_BOUNDS.MAX_HOLD_REPEAT_INTERVAL_MS;

export const DEFAULT_HOLD_REPEAT_INTERVAL_MS =
  GENERATED_PROTOCOL_BOUNDS.DEFAULT_HOLD_REPEAT_INTERVAL_MS;

/**
 * Whether a hold time encodes a repeat trigger.
 *
 * The protocol encodes "hold and repeat" as a *negative* hold time within the repeat interval
 * range, which is why the comparisons are negated rather than absolute.
 */
export function isHoldRepeatTrigger(holdTime?: number | null): holdTime is number {
  return (
    holdTime !== undefined &&
    holdTime !== null &&
    Number.isInteger(holdTime) &&
    holdTime <= -MIN_HOLD_REPEAT_INTERVAL_MS &&
    holdTime >= -MAX_HOLD_REPEAT_INTERVAL_MS
  );
}

export function getHoldRepeatIntervalMs(holdTime?: number | null): number {
  return isHoldRepeatTrigger(holdTime) ? Math.abs(holdTime) : DEFAULT_HOLD_REPEAT_INTERVAL_MS;
}

const DEFAULT_ANALOG_HYSTERESIS_12BIT = 30;
const DEFAULT_ANALOG_HYSTERESIS_8BIT = 5;

export type AnalogInputSource = "sensor" | "resistor";

export type AnalogInterpretationModel = "raw" | "lm35" | "ldr";

export type AnalogDisplayMode = "text" | "gauge";

export interface AnalogInputDisplayRange {
  min: number;
  max: number;
  unit: string;
  precision: number;
}

export interface Lm35CalibrationPoint {
  id: string;
  temperatureC: number;
  rawAdc: number;
}

export interface Lm35CalibrationModel {
  /** Temperature in Celsius = slope * raw ADC + offset. */
  slope: number;
  offset: number;
  rmse: number;
  rSquared: number;
  pointCount: number;
}

export interface LdrCalibrationPoint {
  id: string;
  lux: number;
  rawAdc: number;
}

export interface LdrCalibrationModel {
  points: LdrCalibrationPoint[];
  pointCount: number;
  direction: "increasing" | "decreasing";
}

export interface LdrCalibrationConfig {
  points: LdrCalibrationPoint[];
  applied: LdrCalibrationModel | null;
}

export interface AnalogGaugeThreshold {
  id: string;
  value: number;
}

export interface AnalogGaugeRangeConfig {
  min: number;
  max: number;
  cutoffs: AnalogGaugeThreshold[];
}

export type AnalogGaugeTone = "accent" | "success" | "warning" | "danger" | "neutral";

export interface AnalogInputInterpretationConfig {
  model: AnalogInterpretationModel;
  displayMode: AnalogDisplayMode;
  gaugeTitle: string;
  gaugeUnit: string;
  gaugeDecimals: number;
  gaugeStartAngle: number;
  gaugeEndAngle: number;
  gaugeTickCount: number;
  gaugeRange: AnalogGaugeRangeConfig;
  lm35Calibration: {
    /** Legacy two-point calibration retained for backward compatibility. */
    rawAt0C: number;
    rawAt100C: number;
    points: Lm35CalibrationPoint[];
    applied: Lm35CalibrationModel | null;
  };
  /** Present only for LDR sensors; draft points do not affect readings until applied. */
  ldrCalibration?: LdrCalibrationConfig;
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
    gaugeTitle: "Cabin",
    gaugeUnit: "°C",
    gaugeDecimals: 1,
    gaugeStartAngle: 40,
    gaugeEndAngle: 320,
    gaugeTickCount: 60,
    gaugeRange: {
      min: 0,
      max: 100,
      cutoffs: [
        { id: "threshold-1", value: 18 },
        { id: "threshold-2", value: 28 },
        { id: "threshold-3", value: 35 },
      ],
    },
    lm35Calibration: {
      rawAt0C: 0,
      rawAt100C: Math.max(1, Math.round((maxValue * 1000) / ESP32_ADC_FULL_SCALE_MV)),
      points: [],
      applied: null,
    },
  };
}

function defaultLm35RawAt100C(maxValue: number): number {
  const est = Math.round((maxValue * 1000) / ESP32_ADC_FULL_SCALE_MV);

  return est > 1 ? est : 1;
}

function normalizeLdrPointList(
  values: Array<{ id?: string; lux?: number; rawAdc?: number }> | undefined,
  maxValue: number,
): LdrCalibrationPoint[] {
  if (!Array.isArray(values) || values.length === 0) return [];

  const result: LdrCalibrationPoint[] = [];

  for (let i = 0; i < values.length && result.length < MAX_LDR_CALIBRATION_POINTS; i++) {
    const point = values[i];

    if (
      !point ||
      !isJsonNumber(point.lux) ||
      point.lux < MIN_LDR_CALIBRATION_LUX ||
      point.lux > MAX_LDR_CALIBRATION_LUX ||
      !isJsonNumber(point.rawAdc)
    ) {
      continue;
    }

    const roundedAdc = Math.round(point.rawAdc);
    const clampedAdc = roundedAdc < 0 ? 0 : roundedAdc > maxValue ? maxValue : roundedAdc;

    result.push({
      id: point.id?.trim() || `ldr-point-${result.length + 1}`,
      lux: point.lux,
      rawAdc: clampedAdc,
    });
  }

  return result;
}

function isValidAppliedLm35(
  candidate: Partial<Lm35CalibrationModel> | null | undefined,
): candidate is Lm35CalibrationModel {
  return (
    candidate !== null &&
    candidate !== undefined &&
    isJsonNumber(candidate.slope) &&
    candidate.slope > 0 &&
    isJsonNumber(candidate.offset) &&
    isJsonNumber(candidate.rmse) &&
    candidate.rmse >= 0 &&
    isJsonNumber(candidate.rSquared) &&
    isJsonNumber(candidate.pointCount) &&
    Number.isInteger(candidate.pointCount) &&
    candidate.pointCount >= 2
  );
}

/**
 * Validates that an LDR applied points list is already sorted ascending by rawAdc,
 * strictly monotonic in lux, and within ADC/lux bounds. Returns 1 for increasing lux,
 * -1 for decreasing lux, or 0 if slow-path normalization/sorting is needed.
 */
function checkFastLdrPointsDirection(
  points: readonly LdrCalibrationPoint[],
  maxValue: number,
): -1 | 0 | 1 {
  const len = points.length;

  if (len < 2 || len > MAX_LDR_CALIBRATION_POINTS) return 0;

  const p0 = points[0];

  if (
    !p0 ||
    !Number.isInteger(p0.rawAdc) ||
    p0.rawAdc < 0 ||
    p0.rawAdc > maxValue ||
    !Number.isFinite(p0.lux) ||
    p0.lux < MIN_LDR_CALIBRATION_LUX ||
    p0.lux > MAX_LDR_CALIBRATION_LUX
  ) {
    return 0;
  }

  let direction: -1 | 0 | 1 = 0;
  let prevRaw = p0.rawAdc;
  let prevLux = p0.lux;

  for (let i = 1; i < len; i++) {
    const p = points[i];

    if (
      !p ||
      !Number.isInteger(p.rawAdc) ||
      p.rawAdc <= prevRaw ||
      p.rawAdc > maxValue ||
      !Number.isFinite(p.lux) ||
      p.lux < MIN_LDR_CALIBRATION_LUX ||
      p.lux > MAX_LDR_CALIBRATION_LUX
    ) {
      return 0;
    }

    const delta = p.lux - prevLux;

    if (delta === 0) return 0;

    if (direction === 0) {
      direction = delta > 0 ? 1 : -1;
    } else if (direction === 1 ? delta <= 0 : delta >= 0) {
      return 0;
    }

    prevRaw = p.rawAdc;
    prevLux = p.lux;
  }

  return direction;
}

function interpolateMonotonicLdr(
  value: number,
  points: readonly LdrCalibrationPoint[],
  inputIsRaw: boolean,
  ascending: boolean,
): number {
  const len = points.length;

  if (inputIsRaw) {
    // points are guaranteed strictly ascending by rawAdc
    if (value <= points[0]!.rawAdc) return points[0]!.lux;

    const last = points[len - 1]!;

    if (value >= last.rawAdc) return last.lux;

    for (let i = 1; i < len; i++) {
      const upper = points[i]!;

      if (value > upper.rawAdc) continue;

      const lower = points[i - 1]!;
      const ratio = (value - lower.rawAdc) / (upper.rawAdc - lower.rawAdc);

      return lower.lux + ratio * (upper.lux - lower.lux);
    }

    return last.lux;
  }

  // input is lux -> output is rawAdc; points are monotonic ascending or descending in lux
  if (ascending) {
    if (value <= points[0]!.lux) return points[0]!.rawAdc;

    const last = points[len - 1]!;

    if (value >= last.lux) return last.rawAdc;

    for (let i = 1; i < len; i++) {
      const upper = points[i]!;

      if (value > upper.lux) continue;

      const lower = points[i - 1]!;
      const ratio = (value - lower.lux) / (upper.lux - lower.lux);

      return lower.rawAdc + ratio * (upper.rawAdc - lower.rawAdc);
    }

    return last.rawAdc;
  }

  // Descending lux: points[len - 1].lux is min, points[0].lux is max
  const last = points[len - 1]!;

  if (value <= last.lux) return last.rawAdc;

  if (value >= points[0]!.lux) return points[0]!.rawAdc;

  for (let i = len - 2; i >= 0; i--) {
    const upper = points[i]!;

    if (value > upper.lux) continue;

    const lower = points[i + 1]!;
    const ratio = (value - lower.lux) / (upper.lux - lower.lux);

    return lower.rawAdc + ratio * (upper.rawAdc - lower.rawAdc);
  }

  return points[0]!.rawAdc;
}

export function normalizeAnalogInputInterpretation(
  raw?: {
    model?: AnalogInterpretationModel;
    displayMode?: AnalogDisplayMode;
    gaugeTitle?: string;
    gaugeUnit?: string;
    gaugeDecimals?: number;
    gaugeStartAngle?: number;
    gaugeEndAngle?: number;
    gaugeTickCount?: number;
    gaugeRange?: {
      min?: number;
      max?: number;
      cutoffs?: Array<{ id?: string; value?: number }>;
    };
    lm35Calibration?: {
      rawAt0C?: number;
      rawAt100C?: number;
      points?: Array<{ id?: string; temperatureC?: number; rawAdc?: number }>;
      applied?: Partial<Lm35CalibrationModel> | null;
    };
    ldrCalibration?: {
      points?: Array<{ id?: string; lux?: number; rawAdc?: number }>;
      applied?: { points?: Array<{ id?: string; lux?: number; rawAdc?: number }> } | null;
    };
  } | null,
  source: AnalogInputSource = "sensor",
  resolution?: number | null,
): AnalogInputInterpretationConfig {
  if (!raw) {
    return getDefaultAnalogInputInterpretation(resolution);
  }

  const maxValue = getAdcMaxValue(resolution);
  const defaultRawAt100C = defaultLm35RawAt100C(maxValue);
  const rawLm35 = raw.lm35Calibration;
  const rawZero = rawLm35?.rawAt0C;
  const rawHundred = rawLm35?.rawAt100C;

  const rawAt0C = Number.isFinite(rawZero)
    ? Math.min(maxValue, Math.max(0, Math.round(Number(rawZero))))
    : 0;

  const rawAt100C = Number.isFinite(rawHundred)
    ? Math.min(maxValue, Math.max(0, Math.round(Number(rawHundred))))
    : defaultRawAt100C;

  const calibrationIsValid = rawAt100C > rawAt0C;

  const points: Lm35CalibrationPoint[] = [];
  const rawPoints = rawLm35?.points;

  if (Array.isArray(rawPoints) && rawPoints.length > 0) {
    for (let i = 0; i < rawPoints.length && points.length < 32; i++) {
      const point = rawPoints[i];

      if (
        !point ||
        !isJsonNumber(point.temperatureC) ||
        !isJsonNumber(point.rawAdc) ||
        point.temperatureC < 0 ||
        point.temperatureC > 150
      ) {
        continue;
      }

      const roundedAdc = Math.round(point.rawAdc);
      const clampedAdc = roundedAdc < 0 ? 0 : roundedAdc > maxValue ? maxValue : roundedAdc;

      points.push({
        id: point.id?.trim() || `legacy-point-${points.length + 1}`,
        temperatureC: point.temperatureC,
        rawAdc: clampedAdc,
      });
    }
  }

  const resolvedModel: AnalogInterpretationModel =
    source !== "sensor"
      ? "raw"
      : raw.model === "lm35"
        ? "lm35"
        : raw.model === "ldr"
          ? "ldr"
          : "raw";

  const rawGaugeUnit = isJsonString(raw.gaugeUnit) ? raw.gaugeUnit.trim().slice(0, 10) : "";
  const gaugeUnit =
    resolvedModel === "lm35" ? normalizeLm35Unit(rawGaugeUnit) : rawGaugeUnit || "°C";
  const rangeBounds =
    resolvedModel === "lm35" ? getLm35UnitBounds(gaugeUnit) : { min: 0, max: LM35_MAX_C };
  const defaultMax = resolvedModel === "lm35" && gaugeUnit === "°F" ? 212 : 100;

  const rawGaugeRange = raw.gaugeRange;
  const rawGaugeMin = rawGaugeRange?.min;
  const rawGaugeMax = rawGaugeRange?.max;
  const rawGaugeCutoffs = rawGaugeRange?.cutoffs;

  const gaugeMin = Number.isFinite(rawGaugeMin)
    ? Math.min(rangeBounds.max - 1, Math.max(rangeBounds.min, Number(rawGaugeMin)))
    : rangeBounds.min;

  const gaugeMax = Number.isFinite(rawGaugeMax)
    ? Math.min(rangeBounds.max, Math.max(gaugeMin + 1, Number(rawGaugeMax)))
    : Math.max(gaugeMin + 1, defaultMax);

  let gaugeCutoffs: AnalogGaugeThreshold[];

  if (Array.isArray(rawGaugeCutoffs)) {
    const validCutoffs: AnalogGaugeThreshold[] = [];

    for (let i = 0; i < rawGaugeCutoffs.length; i++) {
      const cutoff = rawGaugeCutoffs[i];

      if (
        cutoff &&
        isJsonNumber(cutoff.value) &&
        cutoff.value > gaugeMin &&
        cutoff.value < gaugeMax
      ) {
        validCutoffs.push({
          id: cutoff.id?.trim() || `threshold-${i + 1}`,
          value: cutoff.value,
        });
      }
    }

    if (validCutoffs.length > 1) {
      validCutoffs.sort((left, right) => left.value - right.value);
    }

    gaugeCutoffs = [];

    for (let i = 0; i < validCutoffs.length && gaugeCutoffs.length < 4; i++) {
      const cutoff = validCutoffs[i]!;
      if (i === 0 || cutoff.value !== validCutoffs[i - 1]!.value) {
        gaugeCutoffs.push(cutoff);
      }
    }
  } else {
    gaugeCutoffs = [
      { id: "threshold-1", value: 18 },
      { id: "threshold-2", value: 28 },
      { id: "threshold-3", value: 35 },
    ].filter((cutoff) => cutoff.value > gaugeMin && cutoff.value < gaugeMax);
  }

  const candidate = rawLm35?.applied;

  const applied = isValidAppliedLm35(candidate)
    ? {
        slope: candidate.slope,
        offset: candidate.offset,
        rmse: candidate.rmse,
        rSquared: Math.min(1, Math.max(0, candidate.rSquared)),
        pointCount: candidate.pointCount,
      }
    : null;

  const gaugeTitle = isJsonString(raw.gaugeTitle) ? raw.gaugeTitle.trim().slice(0, 32) : "";

  const gaugeStartAngle = isJsonNumber(raw.gaugeStartAngle)
    ? Math.min(360, Math.max(-360, raw.gaugeStartAngle))
    : 40;

  const gaugeEndAngle = isJsonNumber(raw.gaugeEndAngle)
    ? Math.min(360, Math.max(-360, raw.gaugeEndAngle))
    : 320;

  const gaugeDecimals = isJsonNumber(raw.gaugeDecimals)
    ? Math.min(2, Math.max(0, Math.round(raw.gaugeDecimals)))
    : 1;

  const gaugeTickCount = isJsonNumber(raw.gaugeTickCount)
    ? Math.min(120, Math.max(0, Math.round(raw.gaugeTickCount)))
    : resolvedModel === "lm35"
      ? computeSmartGaugeTickCount(gaugeMin, gaugeMax, gaugeUnit)
      : 60;

  const displayMode: AnalogDisplayMode =
    raw.displayMode === "gauge"
      ? "gauge"
      : raw.displayMode === "text"
        ? "text"
        : resolvedModel === "lm35"
          ? "gauge"
          : "text";

  const normalized: AnalogInputInterpretationConfig = {
    model: resolvedModel,
    displayMode,
    gaugeTitle: gaugeTitle || "Cabin",
    gaugeUnit,
    gaugeDecimals,
    gaugeStartAngle,
    gaugeEndAngle,
    gaugeTickCount,
    gaugeRange: { min: gaugeMin, max: gaugeMax, cutoffs: gaugeCutoffs },
    lm35Calibration: {
      rawAt0C: calibrationIsValid ? rawAt0C : 0,
      rawAt100C: calibrationIsValid ? rawAt100C : defaultRawAt100C,
      points,
      applied,
    },
  };

  if (raw.model === "ldr" || raw.ldrCalibration) {
    const ldrPoints = normalizeLdrPointList(raw.ldrCalibration?.points, maxValue);
    const rawAppliedPoints = raw.ldrCalibration?.applied?.points;

    const ldrApplied =
      Array.isArray(rawAppliedPoints) && rawAppliedPoints.length >= 2
        ? fitLdrCalibration(normalizeLdrPointList(rawAppliedPoints, maxValue), resolution)
        : null;

    normalized.ldrCalibration = { points: ldrPoints, applied: ldrApplied };
  }

  return normalized;
}

/** Fits Celsius = slope * ADC + offset using ordinary least squares. */
export function fitLm35Calibration(
  points: readonly Lm35CalibrationPoint[],
  resolution?: number | null,
): Lm35CalibrationModel | null {
  const maxValue = getAdcMaxValue(resolution);
  const validRaw: number[] = [];
  const validTemp: number[] = [];
  let sumRaw = 0;
  let sumTemp = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p) continue;

    if (
      Number.isFinite(p.temperatureC) &&
      Number.isFinite(p.rawAdc) &&
      p.temperatureC >= 0 &&
      p.temperatureC <= 150 &&
      p.rawAdc >= 0 &&
      p.rawAdc <= maxValue
    ) {
      validRaw.push(p.rawAdc);
      validTemp.push(p.temperatureC);
      sumRaw += p.rawAdc;
      sumTemp += p.temperatureC;
    }
  }

  const count = validRaw.length;

  if (count < 2) return null;

  const meanRaw = sumRaw / count;
  const meanTemperature = sumTemp / count;
  let variance = 0;
  let covariance = 0;
  let totalSum = 0;

  for (let i = 0; i < count; i++) {
    const dr = validRaw[i]! - meanRaw;
    const dt = validTemp[i]! - meanTemperature;
    variance += dr * dr;
    covariance += dr * dt;
    totalSum += dt * dt;
  }

  if (variance <= 0) return null;

  const slope = covariance / variance;

  if (!Number.isFinite(slope) || slope <= 0) return null;
  const offset = meanTemperature - slope * meanRaw;

  let residualSum = 0;

  for (let i = 0; i < count; i++) {
    const err = validTemp[i]! - (slope * validRaw[i]! + offset);
    residualSum += err * err;
  }

  const rmse = Math.sqrt(residualSum / count);

  const rSquared =
    totalSum <= 0 ? (residualSum <= 1e-9 ? 1 : 0) : Math.max(0, 1 - residualSum / totalSum);

  return { slope, offset, rmse, rSquared, pointCount: count };
}

/**
 * Validates a monotonic ADC-to-lux curve captured with a reference lux meter.
 * Either voltage-divider orientation is supported without assuming a resistor
 * value or a particular ESP32 ADC transfer curve.
 */
export function fitLdrCalibration(
  points: readonly LdrCalibrationPoint[],
  resolution?: number | null,
): LdrCalibrationModel | null {
  const maxValue = getAdcMaxValue(resolution);
  const valid: LdrCalibrationPoint[] = [];
  let isSorted = true;
  let prevRaw = -1;

  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (!point) continue;

    if (
      Number.isInteger(point.rawAdc) &&
      point.rawAdc >= 0 &&
      point.rawAdc <= maxValue &&
      Number.isFinite(point.lux) &&
      point.lux >= MIN_LDR_CALIBRATION_LUX &&
      point.lux <= MAX_LDR_CALIBRATION_LUX
    ) {
      if (point.rawAdc < prevRaw) isSorted = false;
      prevRaw = point.rawAdc;
      valid.push({ id: point.id, lux: point.lux, rawAdc: point.rawAdc });
    }
  }

  if (valid.length < 2) return null;

  if (!isSorted) {
    valid.sort((left, right) => left.rawAdc - right.rawAdc);
  }

  const firstDelta = valid[1]!.lux - valid[0]!.lux;

  if (firstDelta === 0) return null;
  const direction = firstDelta > 0 ? "increasing" : "decreasing";

  for (let index = 1; index < valid.length; index++) {
    if (valid[index]!.rawAdc <= valid[index - 1]!.rawAdc) return null;
    const delta = valid[index]!.lux - valid[index - 1]!.lux;

    if (direction === "increasing" ? delta <= 0 : delta >= 0) return null;
  }

  return { points: valid, pointCount: valid.length, direction };
}

export function getLm35CalibrationResiduals(
  points: readonly Lm35CalibrationPoint[],
  model: Lm35CalibrationModel,
): Array<{ index: number; errorC: number; isOutlier: boolean }> {
  const threshold = Math.max(1, model.rmse * 2);

  return points.map((point, index) => {
    const errorC = point.temperatureC - (model.slope * point.rawAdc + model.offset);

    return { index, errorC, isOutlier: Math.abs(errorC) > threshold };
  });
}

export function rescaleAnalogInputInterpretation(
  interpretation: AnalogInputInterpretationConfig,
  source: AnalogInputSource,
  fromResolution: number,
  toResolution: number,
): AnalogInputInterpretationConfig {
  const fromMax = getAdcMaxValue(fromResolution);
  const toMax = getAdcMaxValue(toResolution);

  const rescaled: AnalogInputInterpretationConfig = {
    ...interpretation,
    lm35Calibration: {
      ...interpretation.lm35Calibration,
      rawAt0C: Math.round((interpretation.lm35Calibration.rawAt0C / fromMax) * toMax),
      rawAt100C: Math.round((interpretation.lm35Calibration.rawAt100C / fromMax) * toMax),
      points: interpretation.lm35Calibration.points.map((point) => ({
        ...point,
        rawAdc: Math.round((point.rawAdc / fromMax) * toMax),
      })),
      applied: interpretation.lm35Calibration.applied
        ? {
            ...interpretation.lm35Calibration.applied,
            slope: interpretation.lm35Calibration.applied.slope * (fromMax / toMax),
          }
        : null,
    },
  };

  if (interpretation.ldrCalibration) {
    rescaled.ldrCalibration = {
      points: interpretation.ldrCalibration.points.map((point) => ({
        ...point,
        rawAdc: Math.round((point.rawAdc / fromMax) * toMax),
      })),
      applied: interpretation.ldrCalibration.applied
        ? {
            ...interpretation.ldrCalibration.applied,
            points: interpretation.ldrCalibration.applied.points.map((point) => ({
              ...point,
              rawAdc: Math.round((point.rawAdc / fromMax) * toMax),
            })),
          }
        : null,
    };
  }

  return normalizeAnalogInputInterpretation(rescaled, source, toResolution);
}

function resolveLm35TwoPointBounds(
  interpretation: AnalogInputInterpretationConfig,
  maxValue: number,
): { rawAt0C: number; rawAt100C: number } {
  const rawZero = interpretation.lm35Calibration?.rawAt0C;
  const rawHundred = interpretation.lm35Calibration?.rawAt100C;
  const def100 = defaultLm35RawAt100C(maxValue);

  const rawAt0C = Number.isFinite(rawZero)
    ? Math.min(maxValue, Math.max(0, Math.round(Number(rawZero))))
    : 0;

  const rawAt100C = Number.isFinite(rawHundred)
    ? Math.min(maxValue, Math.max(0, Math.round(Number(rawHundred))))
    : def100;

  return rawAt100C > rawAt0C ? { rawAt0C, rawAt100C } : { rawAt0C: 0, rawAt100C: def100 };
}

function resolveLdrAppliedForEval(
  interpretation: AnalogInputInterpretationConfig,
  maxValue: number,
  resolution?: number | null,
): { points: readonly LdrCalibrationPoint[]; ascending: boolean } | null {
  const rawAppliedPoints = interpretation.ldrCalibration?.applied?.points;

  if (!Array.isArray(rawAppliedPoints) || rawAppliedPoints.length < 2) {
    return null;
  }

  const fastDir = checkFastLdrPointsDirection(rawAppliedPoints, maxValue);

  if (fastDir !== 0) {
    return { points: rawAppliedPoints, ascending: fastDir === 1 };
  }

  const fitted = fitLdrCalibration(normalizeLdrPointList(rawAppliedPoints, maxValue), resolution);

  if (!fitted) return null;

  return { points: fitted.points, ascending: fitted.direction === "increasing" };
}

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
