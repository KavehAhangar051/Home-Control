import type { Segment } from "@/features/iot/hooks/store/types";
import {
  analogInputRawToDisplayValue,
  clampAdcResolution,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import { isJsonNumber } from "@/lib/json";
import type { SensorHistoryPoint } from "./sensorAnalytics";

export type SensorCategory = "analog" | "digital";

export type SensorKind =
  | "lm35"
  | "ldr"
  | "analog_raw"
  | "resistor"
  | "pir"
  | "digital_sensor"
  | "digital_switch";

export interface SensorProfile {
  category: SensorCategory;
  kind: SensorKind;
  kindLabel: string;
  unit: string;
  min: number;
  max: number;
  decimals: number;
  resolution: number;
  maxAdc: number;
  activeLabel: string;
  inactiveLabel: string;
  isCalibratedLdr: boolean;
}

export interface DigitalAnalyticsSummary {
  totalSamples: number;
  activationCount: number;
  transitionCount: number;
  activeDurationMs: number;
  dutyCyclePercent: number;
  lastActivationAt: number | null;
  lastTransitionAt: number | null;
  latestState: boolean | null;
}

export interface EventBucket {
  startAt: number;
  endAt: number;
  count: number;
}

export interface AnalogBucket {
  startAt: number;
  endAt: number;
  average: number;
  count: number;
}

export interface SensorPalette {
  light: string;
  dark: string;
}

/**
 * Okabe-Ito-inspired colorblind-friendly series palette keyed by sensor kind.
 * Paired with non-color cues (icons, labels, dash patterns, and EvilCharts hatch fills).
 */
export function getSensorPalette(kind: SensorKind): SensorPalette {
  switch (kind) {
    case "lm35":
      return { light: "#d55e00", dark: "#fb923c" };
    case "ldr":
      return { light: "#b45309", dark: "#fbbf24" };
    case "resistor":
      return { light: "#6d28d9", dark: "#a78bfa" };
    case "pir":
    case "digital_sensor":
    case "digital_switch":
      return { light: "#007a5a", dark: "#34d399" };
    default:
      return { light: "#0072b2", dark: "#38bdf8" };
  }
}

/** Aggregates analog readings into uniform time buckets for EvilCharts bar comparison view. */
export function buildAnalogAverageBuckets(
  points: readonly SensorHistoryPoint[],
  windowStart: number,
  windowSeconds: number,
  bucketCount = 12,
): AnalogBucket[] {
  const safeBuckets = Math.max(4, Math.min(18, Math.round(bucketCount)));
  const spanMs = Math.max(1000, windowSeconds * 1000);
  const bucketMs = spanMs / safeBuckets;
  const sums = new Float64Array(safeBuckets);
  const counts = new Uint32Array(safeBuckets);

  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    if (!Number.isFinite(point.at) || !Number.isFinite(point.value)) continue;
    if (point.at < windowStart || point.at > windowStart + spanMs) continue;

    const idx = Math.min(safeBuckets - 1, Math.floor((point.at - windowStart) / bucketMs));
    if (idx < 0) continue;

    sums[idx] += point.value;
    counts[idx] += 1;
  }

  return Array.from({ length: safeBuckets }, (_, idx) => ({
    startAt: windowStart + idx * bucketMs,
    endAt: windowStart + (idx + 1) * bucketMs,
    average: counts[idx] > 0 ? Math.round((sums[idx] / counts[idx]) * 100) / 100 : 0,
    count: counts[idx],
  }));
}

/** Counts disconnected recording gaps longer than `gapMs` so figures disclose missing windows. */
export function countTimelineGaps(
  points: readonly SensorHistoryPoint[],
  gapMs = 5 * 60 * 1000,
): number {
  let gaps = 0;

  for (let i = 1; i < points.length; i += 1) {
    if (points[i].at - points[i - 1].at > gapMs) gaps += 1;
  }

  return gaps;
}

const VALUE_FORMATTERS: readonly Intl.NumberFormat[] = [
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 3 }),
];

/** Returns true for non-virtual analog or digital input segments eligible for analytics. */
export function isAnalyzableSensor(segment: Segment): boolean {
  return !segment.isVirtual && (segment.type === "analog_input" || segment.type === "input");
}

/** Formats a numeric reading using Persian digits and clamped decimal precision. */
export function formatSensorNumber(value: number, decimals = 1): string {
  const index = Math.min(3, Math.max(0, Math.round(decimals)));
  return VALUE_FORMATTERS[index].format(value);
}

/**
 * Resolves a segment's semantic analytics profile from its type, source, model,
 * calibration state, and custom state labels so gauges, charts, and KPIs match the hardware.
 */
export function resolveSensorProfile(segment: Segment, liveResolution?: number): SensorProfile {
  const resolution = clampAdcResolution(liveResolution ?? segment.adcResolution);
  const maxAdc = getAdcMaxValue(resolution);

  if (segment.type === "input") {
    const isSensor = segment.digitalInputSource === "sensor";
    const isPir = isSensor && segment.digitalSensorModel === "pir";
    const kind: SensorKind = isPir ? "pir" : isSensor ? "digital_sensor" : "digital_switch";
    const defaultActive = isPir ? "تشخیص حرکت" : isSensor ? "فعال" : "روشن / فشرده";
    const defaultInactive = isPir ? "آرام" : isSensor ? "غیرفعال" : "خاموش / رها";

    return {
      category: "digital",
      kind,
      kindLabel: isPir ? "حسگر حرکتی PIR" : isSensor ? "سنسور دیجیتال" : "کلید ورودی",
      unit: "",
      min: 0,
      max: 1,
      decimals: 0,
      resolution,
      maxAdc,
      activeLabel: segment.stateLabels?.active?.trim() || defaultActive,
      inactiveLabel: segment.stateLabels?.inactive?.trim() || defaultInactive,
      isCalibratedLdr: false,
    };
  }

  const source = segment.analogInputSource ?? "sensor";
  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    source,
    resolution,
  );
  const displayRange = getAnalogInputDisplayRange(interpretation, resolution);

  if (source === "resistor") {
    return {
      category: "analog",
      kind: "resistor",
      kindLabel: "مقاومت / پتانسیومتر",
      unit: "%",
      min: 0,
      max: 100,
      decimals: 0,
      resolution,
      maxAdc,
      activeLabel: "فعال",
      inactiveLabel: "غیرفعال",
      isCalibratedLdr: false,
    };
  }

  if (interpretation.model === "lm35") {
    const range = interpretation.gaugeRange;
    const min = isJsonNumber(range?.min) ? range.min : 0;
    const max = isJsonNumber(range?.max) && range.max > min ? range.max : 100;
    const decimals = Number.isFinite(interpretation.gaugeDecimals)
      ? Math.min(3, Math.max(0, Math.round(interpretation.gaugeDecimals)))
      : 1;

    return {
      category: "analog",
      kind: "lm35",
      kindLabel: "دماسنج LM35",
      unit: interpretation.gaugeUnit || "°C",
      min,
      max,
      decimals,
      resolution,
      maxAdc,
      activeLabel: "فعال",
      inactiveLabel: "غیرفعال",
      isCalibratedLdr: false,
    };
  }

  if (interpretation.model === "ldr") {
    const calibrated = Boolean(interpretation.ldrCalibration?.applied);
    const unit = calibrated
      ? interpretation.gaugeUnit && interpretation.gaugeUnit !== "°C"
        ? interpretation.gaugeUnit
        : "lx"
      : "ADC";

    return {
      category: "analog",
      kind: "ldr",
      kindLabel: calibrated ? "نورسنج LDR (کالیبره)" : "نورسنج LDR",
      unit,
      min: displayRange.min,
      max: displayRange.max > displayRange.min ? displayRange.max : maxAdc,
      decimals: calibrated ? 0 : 0,
      resolution,
      maxAdc,
      activeLabel: "فعال",
      inactiveLabel: "غیرفعال",
      isCalibratedLdr: calibrated,
    };
  }

  return {
    category: "analog",
    kind: "analog_raw",
    kindLabel: "سنسور آنالوگ عمومی",
    unit: "ADC",
    min: 0,
    max: maxAdc,
    decimals: 0,
    resolution,
    maxAdc,
    activeLabel: "فعال",
    inactiveLabel: "غیرفعال",
    isCalibratedLdr: false,
  };
}

/** Converts a raw hardware value into the sensor profile's analytics display value. */
export function convertRawToProfileValue(
  segment: Segment,
  rawValue: number | undefined,
  liveResolution?: number,
): number | null {
  if (segment.type === "input") return null;
  if (rawValue === undefined || !Number.isFinite(rawValue)) return null;

  const resolution = clampAdcResolution(liveResolution ?? segment.adcResolution);
  const source = segment.analogInputSource ?? "sensor";

  if (source === "resistor") {
    const maxAdc = getAdcMaxValue(resolution);
    const pct = (Math.min(maxAdc, Math.max(0, rawValue)) / maxAdc) * 100;
    return Number.isFinite(pct) ? Math.round(pct) : null;
  }

  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    source,
    resolution,
  );
  const value = analogInputRawToDisplayValue(rawValue, interpretation, resolution);
  return Number.isFinite(value) ? value : null;
}

/** Formats a reading for switcher chips, summaries, and accessible labels. */
export function formatProfileReading(profile: SensorProfile, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";

  if (profile.category === "digital") {
    return value >= 0.5 ? profile.activeLabel : profile.inactiveLabel;
  }

  return `${formatSensorNumber(value, profile.decimals)} ${profile.unit}`.trim();
}

/**
 * Computes digital sensor metrics over `[windowStart, nowMs]` from chronological
 * binary (`0` / `1`) history points without fabricating intervals past `nowMs`.
 */
export function computeDigitalAnalytics(
  points: readonly SensorHistoryPoint[],
  windowStart: number,
  nowMs: number,
): DigitalAnalyticsSummary {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const safeStart = Math.min(safeNow, Number.isFinite(windowStart) ? windowStart : safeNow);
  const windowSpan = Math.max(1, safeNow - safeStart);

  let totalSamples = 0;
  let activationCount = 0;
  let transitionCount = 0;
  let activeDurationMs = 0;
  let lastActivationAt: number | null = null;
  let lastTransitionAt: number | null = null;
  let prevState: boolean | null = null;
  let prevAt = safeStart;

  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    if (!Number.isFinite(point.at) || !Number.isFinite(point.value)) continue;
    if (point.at > safeNow) continue;

    const isOn = point.value >= 0.5;
    if (point.at < safeStart) {
      prevState = isOn;
      prevAt = safeStart;
      continue;
    }

    totalSamples += 1;
    if (prevState !== null) {
      if (prevState) {
        activeDurationMs += Math.max(0, point.at - prevAt);
      }
      if (isOn !== prevState) {
        transitionCount += 1;
        lastTransitionAt = point.at;
        if (isOn) {
          activationCount += 1;
          lastActivationAt = point.at;
        }
      }
    } else if (isOn) {
      activationCount += 1;
      lastActivationAt = point.at;
      lastTransitionAt = point.at;
    }

    prevState = isOn;
    prevAt = point.at;
  }

  if (prevState) {
    activeDurationMs += Math.max(0, safeNow - prevAt);
  }

  const boundedActiveMs = Math.min(windowSpan, activeDurationMs);
  const dutyCyclePercent =
    totalSamples === 0 && prevState === null ? 0 : Math.round((boundedActiveMs / windowSpan) * 100);

  return {
    totalSamples,
    activationCount,
    transitionCount,
    activeDurationMs: boundedActiveMs,
    dutyCyclePercent,
    lastActivationAt,
    lastTransitionAt,
    latestState: prevState,
  };
}

/** Groups digital activation edges (`0 -> 1` or initial `1`) into uniform time buckets. */
export function buildDigitalEventBuckets(
  points: readonly SensorHistoryPoint[],
  windowStart: number,
  windowSeconds: number,
  bucketCount = 12,
): EventBucket[] {
  const safeBuckets = Math.max(4, Math.min(24, Math.round(bucketCount)));
  const spanMs = Math.max(1000, windowSeconds * 1000);
  const bucketMs = spanMs / safeBuckets;
  const buckets: EventBucket[] = Array.from({ length: safeBuckets }, (_, idx) => ({
    startAt: windowStart + idx * bucketMs,
    endAt: windowStart + (idx + 1) * bucketMs,
    count: 0,
  }));

  let prevState: boolean | null = null;

  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    if (!Number.isFinite(point.at) || !Number.isFinite(point.value)) continue;
    const isOn = point.value >= 0.5;
    const isActivation = isOn && (prevState === false || prevState === null);

    if (isActivation && point.at >= windowStart && point.at <= windowStart + spanMs) {
      const idx = Math.min(safeBuckets - 1, Math.floor((point.at - windowStart) / bucketMs));
      if (idx >= 0) buckets[idx].count += 1;
    }

    prevState = isOn;
  }

  return buckets;
}

/** Formats milliseconds into a compact Persian duration string. */
export function formatDurationCompact(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "۰ ثانیه";

  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${formatSensorNumber(totalSec, 0)} ثانیه`;

  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  if (minutes < 60) {
    return seconds > 0
      ? `${formatSensorNumber(minutes, 0)} دقیقه و ${formatSensorNumber(seconds, 0)} ثانیه`
      : `${formatSensorNumber(minutes, 0)} دقیقه`;
  }

  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0
    ? `${formatSensorNumber(hours, 0)} ساعت و ${formatSensorNumber(remMinutes, 0)} دقیقه`
    : `${formatSensorNumber(hours, 0)} ساعت`;
}
