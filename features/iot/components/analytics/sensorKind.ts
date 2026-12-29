import type { Segment } from "@/features/iot/hooks/store/types";
import {
  type AnalogGaugeTone,
  analogInputRawToDisplayValue,
  celsiusToGaugeUnit,
  clampAdcResolution,
  clampAdcSampleInterval,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  normalizeAdcThresholds,
  normalizeAnalogInputInterpretation,
  normalizeLm35Unit,
} from "@/features/iot/utils/analogInput";
import { isJsonNumber } from "@/lib/json";
import { createPersianNumberFormat } from "@/lib/localeFormat";
import type { SensorHistoryPoint } from "./sensorAnalytics";

export type SensorCategory = "analog" | "digital";

export type SensorKind =
  "lm35" | "ldr" | "analog_raw" | "resistor" | "pir" | "digital_sensor" | "digital_switch";

export interface SensorZoneRange {
  min: number;
  max: number;
  tone: AnalogGaugeTone;
}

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
  displayMode: "text" | "gauge";
  gaugeTitle: string;
  gaugeStartAngle: number;
  gaugeEndAngle: number;
  gaugeTickCount: number;
  gaugeCutoffs: number[];
  adcSampleIntervalMs: number;
  adcDeltaThreshold: number;
  /** Converted into the profile's display unit when configured (> 0). */
  highThreshold: number | null;
  lowThreshold: number | null;
  /** Active `rule.analogRanges` mapped into the profile's display unit. */
  analogRanges: SensorZoneRange[];
  /** Gap threshold derived from the segment's sampling cadence (min 5 min). */
  gapThresholdMs: number;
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
  /** `null` when the bucket holds no sample, so charts can leave a real gap. */
  average: number | null;
  count: number;
}

/** Maps a segment's gauge tone strictly to live dashboard semantic CSS variables. */
export function resolveGaugeToneColor(tone?: AnalogGaugeTone): string {
  switch (tone) {
    case "success":
      return "var(--success)";
    case "warning":
      return "var(--warning)";
    case "danger":
      return "var(--destructive)";
    case "neutral":
      return "var(--text-muted)";
    default:
      return "var(--accent3)";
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
    if (!point || !Number.isFinite(point.at) || !Number.isFinite(point.value)) continue;
    if (point.at < windowStart || point.at > windowStart + spanMs) continue;

    const idx = Math.min(safeBuckets - 1, Math.floor((point.at - windowStart) / bucketMs));
    if (idx < 0) continue;

    sums[idx] = (sums[idx] ?? 0) + point.value;
    counts[idx] = (counts[idx] ?? 0) + 1;
  }

  return Array.from({ length: safeBuckets }, (_, idx) => {
    const count = counts[idx] ?? 0;
    const sum = sums[idx] ?? 0;
    return {
      startAt: windowStart + idx * bucketMs,
      endAt: windowStart + (idx + 1) * bucketMs,
      average: count > 0 ? Math.round((sum / count) * 100) / 100 : null,
      count,
    };
  });
}

/** Counts disconnected recording gaps longer than `gapMs` so figures stay honest about missing data. */
export function countTimelineGaps(
  points: readonly SensorHistoryPoint[],
  gapMs = 5 * 60 * 1000,
): number {
  let gaps = 0;

  for (let i = 1; i < points.length; i += 1) {
    const curr = points[i];
    const prev = points[i - 1];
    if (curr && prev && curr.at - prev.at > gapMs) gaps += 1;
  }

  return gaps;
}

const VALUE_FORMATTERS: readonly Intl.NumberFormat[] = [
  createPersianNumberFormat({ maximumFractionDigits: 0 }),
  createPersianNumberFormat({ maximumFractionDigits: 1 }),
  createPersianNumberFormat({ maximumFractionDigits: 2 }),
  createPersianNumberFormat({ maximumFractionDigits: 3 }),
];

/** Returns true for non-virtual analog or digital input segments eligible for analytics. */
export function isAnalyzableSensor(segment: Segment): boolean {
  return !segment.isVirtual && (segment.type === "analog_input" || segment.type === "input");
}

/** Formats a numeric reading using Persian digits and clamped decimal precision. */
export function formatSensorNumber(value: number, decimals = 1): string {
  const index = Math.min(3, Math.max(0, Math.round(decimals)));
  return (VALUE_FORMATTERS[index] ?? VALUE_FORMATTERS[0]!).format(value);
}

/** Converts a raw ADC threshold/bound into the segment's display unit. */
function convertBoundToProfileValue(
  rawAdc: number,
  source: "sensor" | "resistor",
  interpretation: ReturnType<typeof normalizeAnalogInputInterpretation>,
  resolution: number,
  maxAdc: number,
): number {
  // Resistors stay on the raw ADC scale, exactly like the hardware range rules
  // that decide them, so a threshold means the same thing in firmware and here.
  if (source === "resistor") return Math.min(maxAdc, Math.max(0, rawAdc));

  const value = analogInputRawToDisplayValue(rawAdc, interpretation, resolution);

  return interpretation.model === "lm35"
    ? celsiusToGaugeUnit(value, interpretation.gaugeUnit)
    : value;
}

/**
 * Resolves a segment's full analytics profile directly from its saved configuration
 * so every gauge, linear bar, threshold band, angle, tick count, and chart matches
 * the segment card and hardware settings.
 */
export function resolveSensorProfile(segment: Segment, liveResolution?: number): SensorProfile {
  const resolution = clampAdcResolution(liveResolution ?? segment.adcResolution);
  const maxAdc = getAdcMaxValue(resolution);
  const adcSampleIntervalMs = clampAdcSampleInterval(segment.adcSampleIntervalMs);
  const adcDeltaThreshold = isJsonNumber(segment.adcDeltaThreshold) ? segment.adcDeltaThreshold : 0;
  const gapThresholdMs = Math.max(5 * 60 * 1000, adcSampleIntervalMs * 4);

  if (segment.type === "input") {
    const isSensor = segment.digitalInputSource === "sensor";
    const isPir = isSensor && segment.digitalSensorModel === "pir";
    const kind: SensorKind = isPir ? "pir" : isSensor ? "digital_sensor" : "digital_switch";
    const defaultActive = isPir ? "حرکت" : isSensor ? "فعال" : "روشن";
    const defaultInactive = isPir ? "آرام" : isSensor ? "غیرفعال" : "خاموش";

    return {
      category: "digital",
      kind,
      kindLabel: isPir ? "PIR" : isSensor ? "دیجیتال" : "کلید",
      unit: "",
      min: 0,
      max: 1,
      decimals: 0,
      resolution,
      maxAdc,
      activeLabel: segment.stateLabels?.active?.trim() || defaultActive,
      inactiveLabel: segment.stateLabels?.inactive?.trim() || defaultInactive,
      isCalibratedLdr: false,
      displayMode: "text",
      gaugeTitle: "",
      gaugeStartAngle: 0,
      gaugeEndAngle: 360,
      gaugeTickCount: 32,
      gaugeCutoffs: [],
      adcSampleIntervalMs,
      adcDeltaThreshold,
      highThreshold: null,
      lowThreshold: null,
      analogRanges: [],
      gapThresholdMs,
    };
  }

  const source = segment.analogInputSource ?? "sensor";
  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    source,
    resolution,
  );
  const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
  const { adcHighThreshold, adcLowThreshold } = normalizeAdcThresholds(
    segment.adcHighThreshold,
    segment.adcLowThreshold,
    resolution,
  );

  const hasComparator = adcHighThreshold > 0;
  const highThreshold = hasComparator
    ? convertBoundToProfileValue(adcHighThreshold, source, interpretation, resolution, maxAdc)
    : null;
  const lowThreshold = hasComparator
    ? convertBoundToProfileValue(adcLowThreshold, source, interpretation, resolution, maxAdc)
    : null;

  const analogRanges: SensorZoneRange[] = (segment.rule?.analogRanges ?? [])
    .filter((range) => range.enabled !== false)
    .map((range) => {
      const a = convertBoundToProfileValue(
        range.minValue,
        source,
        interpretation,
        resolution,
        maxAdc,
      );
      const b = convertBoundToProfileValue(
        range.maxValue,
        source,
        interpretation,
        resolution,
        maxAdc,
      );
      return {
        min: Math.min(a, b),
        max: Math.max(a, b),
        tone: range.gaugeTone ?? "success",
      };
    })
    .filter((range) => range.max > range.min)
    .sort((a, b) => a.min - b.min);

  const baseAngles = {
    displayMode: interpretation.displayMode,
    gaugeTitle: interpretation.gaugeTitle,
    gaugeStartAngle: interpretation.gaugeStartAngle,
    gaugeEndAngle: interpretation.gaugeEndAngle,
    gaugeTickCount: interpretation.gaugeTickCount,
    gaugeCutoffs: interpretation.gaugeRange.cutoffs.map((c) => c.value),
    adcSampleIntervalMs,
    adcDeltaThreshold,
    highThreshold,
    lowThreshold,
    analogRanges,
    gapThresholdMs,
  };

  if (source === "resistor") {
    // The interpretation spec keeps resistors on the raw ADC scale: the segment
    // card, the analytics gauge, and the firmware rules all speak ADC.
    return {
      category: "analog",
      kind: "resistor",
      kindLabel: "مقاومت · ADC",
      unit: "ADC",
      min: 0,
      max: maxAdc,
      decimals: 0,
      resolution,
      maxAdc,
      activeLabel: "فعال",
      inactiveLabel: "غیرفعال",
      isCalibratedLdr: false,
      ...baseAngles,
      gaugeTickCount: 16,
      gaugeCutoffs: [],
    };
  }

  if (interpretation.model === "lm35") {
    const unit = normalizeLm35Unit(interpretation.gaugeUnit);
    const range = interpretation.gaugeRange;
    const min = isJsonNumber(range?.min) ? range.min : unit === "°F" ? 32 : 0;
    const max = isJsonNumber(range?.max) && range.max > min ? range.max : unit === "°F" ? 212 : 100;
    const decimals = Number.isFinite(interpretation.gaugeDecimals)
      ? Math.min(3, Math.max(0, Math.round(interpretation.gaugeDecimals)))
      : 1;

    return {
      category: "analog",
      kind: "lm35",
      kindLabel: "LM35",
      unit,
      min,
      max,
      decimals,
      resolution,
      maxAdc,
      activeLabel: "فعال",
      inactiveLabel: "غیرفعال",
      isCalibratedLdr: false,
      ...baseAngles,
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
      kindLabel: calibrated ? "LDR · lx" : "LDR",
      unit,
      min: displayRange.min,
      max: displayRange.max > displayRange.min ? displayRange.max : maxAdc,
      decimals: 0,
      resolution,
      maxAdc,
      activeLabel: "فعال",
      inactiveLabel: "غیرفعال",
      isCalibratedLdr: calibrated,
      ...baseAngles,
      gaugeStartAngle: 45,
      gaugeEndAngle: 315,
      gaugeTickCount: 36,
      gaugeCutoffs: [],
    };
  }

  return {
    category: "analog",
    kind: "analog_raw",
    kindLabel: "آنالوگ",
    unit: "ADC",
    min: 0,
    max: maxAdc,
    decimals: 0,
    resolution,
    maxAdc,
    activeLabel: "فعال",
    inactiveLabel: "غیرفعال",
    isCalibratedLdr: false,
    ...baseAngles,
    gaugeStartAngle: 40,
    gaugeEndAngle: 320,
    gaugeTickCount: 16,
    gaugeCutoffs: [],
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

    return Math.min(maxAdc, Math.max(0, Math.round(rawValue)));
  }

  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    source,
    resolution,
  );
  const rawDisplayValue = analogInputRawToDisplayValue(rawValue, interpretation, resolution);
  const value =
    interpretation.model === "lm35"
      ? celsiusToGaugeUnit(rawDisplayValue, interpretation.gaugeUnit)
      : rawDisplayValue;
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
    if (!point || !Number.isFinite(point.at) || !Number.isFinite(point.value)) continue;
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
    if (!point || !Number.isFinite(point.at) || !Number.isFinite(point.value)) continue;
    const isOn = point.value >= 0.5;
    const isActivation = isOn && (prevState === false || prevState === null);

    if (isActivation && point.at >= windowStart && point.at <= windowStart + spanMs) {
      const idx = Math.min(safeBuckets - 1, Math.floor((point.at - windowStart) / bucketMs));
      const bucket = buckets[idx];
      if (bucket) bucket.count += 1;
    }

    prevState = isOn;
  }

  return buckets;
}

/** Formats milliseconds into a compact Persian duration string. */
export function formatDurationCompact(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0 ثانیه";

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
