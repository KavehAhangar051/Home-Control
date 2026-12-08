import { isJsonNumber, isJsonString } from "@/lib/json";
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
const MAX_ANALOG_VALUE_LIMIT = 200000;
export const MAX_INTERPRETED_ANALOG_VALUE = MAX_ANALOG_VALUE_LIMIT;
export const MIN_LDR_CALIBRATION_LUX = 0;
export const MAX_LDR_CALIBRATION_LUX = MAX_ANALOG_VALUE_LIMIT;
export const MAX_LDR_CALIBRATION_POINTS = 32;

const DEFAULT_ADC_HIGH_THRESHOLD = 0;
const DEFAULT_ADC_LOW_THRESHOLD = 0;

const ADC_REFERENCE_VOLTAGE = 3.3;

export const RULE_TRIGGER_DOUBLE_CLICK = -1 as const;
export const MAX_ANALOG_RANGE_RULES = 6;
export const MAX_RULE_ACTIONS_PER_SIDE = 12;
export const MAX_ANALOG_RANGE_ACTIONS_PER_EDGE = 6;
export const MAX_RULE_CONDITIONS_PER_ACTION = 4;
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
      rawAt100C: Math.max(1, Math.round((maxValue * 1000) / 3100)),
      points: [],
      applied: null,
    },
  };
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

  const points = Array.isArray(raw?.lm35Calibration?.points)
    ? raw.lm35Calibration.points
        .filter(
          (point): point is { id?: string; temperatureC: number; rawAdc: number } =>
            typeof point?.temperatureC === "number" &&
            Number.isFinite(point.temperatureC) &&
            typeof point?.rawAdc === "number" &&
            Number.isFinite(point.rawAdc) &&
            point.temperatureC >= 0 &&
            point.temperatureC <= 150,
        )
        .slice(0, 32)
        .map((point, index) => ({
          id: point.id?.trim() || `legacy-point-${index + 1}`,
          temperatureC: Number(point.temperatureC),
          rawAdc: clampAdcValue(Number(point.rawAdc), resolution),
        }))
    : [];

  const normalizeLdrPoints = (
    values?: Array<{ id?: string; lux?: number; rawAdc?: number }>,
  ): LdrCalibrationPoint[] =>
    Array.isArray(values)
      ? values
          .filter(
            (point): point is { id?: string; lux: number; rawAdc: number } =>
              isJsonNumber(point?.lux) &&
              point.lux >= MIN_LDR_CALIBRATION_LUX &&
              point.lux <= MAX_LDR_CALIBRATION_LUX &&
              isJsonNumber(point?.rawAdc),
          )
          .slice(0, MAX_LDR_CALIBRATION_POINTS)
          .map((point, index) => ({
            id: point.id?.trim() || `ldr-point-${index + 1}`,
            lux: point.lux,
            rawAdc: clampAdcValue(point.rawAdc, resolution),
          }))
      : [];

  const ldrPoints = normalizeLdrPoints(raw?.ldrCalibration?.points);

  const ldrApplied = fitLdrCalibration(
    normalizeLdrPoints(raw?.ldrCalibration?.applied?.points),
    resolution,
  );

  const rawGaugeMin = raw?.gaugeRange?.min;
  const rawGaugeMax = raw?.gaugeRange?.max;
  const rawGaugeCutoffs = raw?.gaugeRange?.cutoffs;

  const gaugeMin = Number.isFinite(rawGaugeMin)
    ? Math.min(149, Math.max(0, Number(rawGaugeMin)))
    : defaults.gaugeRange.min;

  const gaugeMax = Number.isFinite(rawGaugeMax)
    ? Math.min(150, Math.max(gaugeMin + 1, Number(rawGaugeMax)))
    : Math.max(gaugeMin + 1, defaults.gaugeRange.max);

  const gaugeCutoffs = Array.isArray(rawGaugeCutoffs)
    ? rawGaugeCutoffs
        .map((cutoff, index) => ({
          id: cutoff.id?.trim() || `threshold-${index + 1}`,
          value: cutoff.value,
        }))
        .filter(
          (cutoff): cutoff is AnalogGaugeThreshold =>
            isJsonNumber(cutoff.value) && cutoff.value > gaugeMin && cutoff.value < gaugeMax,
        )
        .sort((left, right) => left.value - right.value)
        .filter((cutoff, index, values) => index === 0 || cutoff.value !== values[index - 1].value)
        .slice(0, 4)
    : defaults.gaugeRange.cutoffs;

  const candidate = raw?.lm35Calibration?.applied;

  const applied =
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
      ? {
          slope: candidate.slope,
          offset: candidate.offset,
          rmse: candidate.rmse,
          rSquared: Math.min(1, Math.max(0, candidate.rSquared)),
          pointCount: candidate.pointCount,
        }
      : null;

  const gaugeTitle = isJsonString(raw?.gaugeTitle) ? raw.gaugeTitle.trim().slice(0, 32) : "";

  const gaugeUnit = isJsonString(raw?.gaugeUnit) ? raw.gaugeUnit.trim().slice(0, 10) : "";

  const gaugeStartAngle = isJsonNumber(raw?.gaugeStartAngle)
    ? Math.min(360, Math.max(-360, raw.gaugeStartAngle))
    : defaults.gaugeStartAngle;

  const gaugeEndAngle = isJsonNumber(raw?.gaugeEndAngle)
    ? Math.min(360, Math.max(-360, raw.gaugeEndAngle))
    : defaults.gaugeEndAngle;

  const gaugeDecimals = isJsonNumber(raw?.gaugeDecimals)
    ? Math.min(2, Math.max(0, Math.round(raw.gaugeDecimals)))
    : defaults.gaugeDecimals;

  const gaugeTickCount = isJsonNumber(raw?.gaugeTickCount)
    ? Math.min(120, Math.max(0, Math.round(raw.gaugeTickCount)))
    : defaults.gaugeTickCount;

  const normalized: AnalogInputInterpretationConfig = {
    model:
      source !== "sensor"
        ? "raw"
        : raw?.model === "lm35"
          ? "lm35"
          : raw?.model === "ldr"
            ? "ldr"
            : "raw",
    displayMode: raw?.displayMode === "gauge" ? "gauge" : "text",
    gaugeTitle: gaugeTitle || defaults.gaugeTitle,
    gaugeUnit: gaugeUnit || defaults.gaugeUnit,
    gaugeDecimals,
    gaugeStartAngle,
    gaugeEndAngle,
    gaugeTickCount,
    gaugeRange: { min: gaugeMin, max: gaugeMax, cutoffs: gaugeCutoffs },
    lm35Calibration: {
      rawAt0C: calibrationIsValid ? rawAt0C : defaults.lm35Calibration.rawAt0C,
      rawAt100C: calibrationIsValid ? rawAt100C : defaults.lm35Calibration.rawAt100C,
      points,
      applied,
    },
  };

  if (raw?.model === "ldr" || raw?.ldrCalibration) {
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

  const valid = points.filter(
    (point) =>
      Number.isFinite(point.temperatureC) &&
      Number.isFinite(point.rawAdc) &&
      point.temperatureC >= 0 &&
      point.temperatureC <= 150 &&
      point.rawAdc >= 0 &&
      point.rawAdc <= maxValue,
  );

  if (valid.length < 2) return null;

  const meanRaw = valid.reduce((sum, point) => sum + point.rawAdc, 0) / valid.length;
  const meanTemperature = valid.reduce((sum, point) => sum + point.temperatureC, 0) / valid.length;
  const variance = valid.reduce((sum, point) => sum + (point.rawAdc - meanRaw) ** 2, 0);

  if (variance <= 0) return null;

  const covariance = valid.reduce(
    (sum, point) => sum + (point.rawAdc - meanRaw) * (point.temperatureC - meanTemperature),
    0,
  );

  const slope = covariance / variance;

  if (!Number.isFinite(slope) || slope <= 0) return null;
  const offset = meanTemperature - slope * meanRaw;

  const residualSum = valid.reduce(
    (sum, point) => sum + (point.temperatureC - (slope * point.rawAdc + offset)) ** 2,
    0,
  );

  const totalSum = valid.reduce(
    (sum, point) => sum + (point.temperatureC - meanTemperature) ** 2,
    0,
  );

  const rmse = Math.sqrt(residualSum / valid.length);

  const rSquared =
    totalSum <= 0 ? (residualSum <= 1e-9 ? 1 : 0) : Math.max(0, 1 - residualSum / totalSum);

  return { slope, offset, rmse, rSquared, pointCount: valid.length };
}

/** Calculates per-point residuals and flags measurements outside the fit's expected error band. */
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

  const valid = points
    .flatMap((point) =>
      Number.isInteger(point.rawAdc) &&
      point.rawAdc >= 0 &&
      point.rawAdc <= maxValue &&
      Number.isFinite(point.lux) &&
      point.lux >= MIN_LDR_CALIBRATION_LUX &&
      point.lux <= MAX_LDR_CALIBRATION_LUX
        ? [{ ...point }]
        : [],
    )
    .sort((left, right) => left.rawAdc - right.rawAdc);

  if (valid.length < 2) return null;
  const firstDelta = valid[1].lux - valid[0].lux;

  if (firstDelta === 0) return null;
  const direction = firstDelta > 0 ? "increasing" : "decreasing";

  for (let index = 1; index < valid.length; index++) {
    if (valid[index].rawAdc <= valid[index - 1].rawAdc) return null;
    const delta = valid[index].lux - valid[index - 1].lux;

    if (direction === "increasing" ? delta <= 0 : delta >= 0) return null;
  }

  return { points: valid, pointCount: valid.length, direction };
}

function interpolateLdrCalibration(
  value: number,
  points: readonly LdrCalibrationPoint[],
  input: "rawAdc" | "lux",
  output: "rawAdc" | "lux",
): number {
  const ordered = [...points].sort((left, right) => left[input] - right[input]);

  if (value <= ordered[0][input]) return ordered[0][output];

  if (value >= ordered[ordered.length - 1][input]) return ordered[ordered.length - 1][output];

  for (let index = 1; index < ordered.length; index++) {
    const lower = ordered[index - 1];
    const upper = ordered[index];

    if (value > upper[input]) continue;
    const ratio = (value - lower[input]) / (upper[input] - lower[input]);

    return lower[output] + ratio * (upper[output] - lower[output]);
  }

  return ordered[ordered.length - 1][output];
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

export function analogInputRawToDisplayValue(
  rawValue: number,
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): number {
  const config = normalizeAnalogInputInterpretation(interpretation, "sensor", resolution);
  const raw = clampAdcValue(rawValue, resolution);

  if (config.model === "ldr") {
    const applied = config.ldrCalibration?.applied;

    return applied ? interpolateLdrCalibration(raw, applied.points, "rawAdc", "lux") : raw;
  }

  if (config.model !== "lm35") return raw;
  const applied = config.lm35Calibration.applied;

  if (applied) {
    return Math.min(150, Math.max(0, applied.slope * raw + applied.offset));
  }

  const { rawAt0C, rawAt100C } = config.lm35Calibration;

  return Math.min(150, Math.max(0, ((raw - rawAt0C) * 100) / (rawAt100C - rawAt0C)));
}

export function analogInputDisplayToRawValue(
  displayValue: number,
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): number {
  const config = normalizeAnalogInputInterpretation(interpretation, "sensor", resolution);

  if (config.model === "ldr") {
    const applied = config.ldrCalibration?.applied;

    return applied && Number.isFinite(displayValue)
      ? clampAdcValue(
          interpolateLdrCalibration(displayValue, applied.points, "lux", "rawAdc"),
          resolution,
        )
      : clampAdcValue(displayValue, resolution);
  }

  if (config.model !== "lm35") return clampAdcValue(displayValue, resolution);
  const temperature = Number.isFinite(displayValue) ? Math.min(150, Math.max(0, displayValue)) : 0;
  const applied = config.lm35Calibration.applied;

  if (applied) {
    return clampAdcValue((temperature - applied.offset) / applied.slope, resolution);
  }

  const { rawAt0C, rawAt100C } = config.lm35Calibration;

  return clampAdcValue(rawAt0C + (temperature / 100) * (rawAt100C - rawAt0C), resolution);
}

export function getAnalogInputDisplayRange(
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): AnalogInputDisplayRange {
  const config = normalizeAnalogInputInterpretation(interpretation, "sensor", resolution);

  if (config.model === "lm35") return { min: 0, max: 150, unit: "°C", precision: 1 };

  if (config.model === "ldr" && config.ldrCalibration?.applied) {
    const luxValues = config.ldrCalibration.applied.points.map((point) => point.lux);

    return { min: Math.min(...luxValues), max: Math.max(...luxValues), unit: "lx", precision: 0 };
  }

  return { min: 0, max: getAdcMaxValue(resolution), unit: "ADC", precision: 0 };
}

/** Converts an LM35 ADC delta to Celsius; other sensor models retain raw ADC units. */
export function analogInputRawDeltaToDisplayValue(
  rawDelta: number,
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): number {
  const config = normalizeAnalogInputInterpretation(interpretation, "sensor", resolution);
  const delta = Number.isFinite(rawDelta) ? Math.max(0, rawDelta) : 0;

  if (config.model !== "lm35") return delta;

  const degreesPerCount =
    config.lm35Calibration.applied?.slope ??
    100 / Math.max(1, config.lm35Calibration.rawAt100C - config.lm35Calibration.rawAt0C);

  return delta * degreesPerCount;
}

/** Converts a user-entered Celsius delta into the raw ADC threshold used by ESP32. */
export function analogInputDisplayDeltaToRawValue(
  displayDelta: number,
  interpretation?: AnalogInputInterpretationConfig | null,
  resolution?: number | null,
): number {
  const config = normalizeAnalogInputInterpretation(interpretation, "sensor", resolution);

  if (config.model !== "lm35") return clampAdcDeltaThreshold(displayDelta, resolution);

  const degreesPerCount =
    config.lm35Calibration.applied?.slope ??
    100 / Math.max(1, config.lm35Calibration.rawAt100C - config.lm35Calibration.rawAt0C);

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
