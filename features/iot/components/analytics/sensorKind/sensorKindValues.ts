/**
 * @file features/iot/components/analytics/sensorKind/sensorKindValues.ts
 * @description Raw-value conversion, reading formatting and digital analytics
 * summaries for sensor segments.
 */

import type { Segment } from "@/features/iot/hooks/store/types";
import {
  analogInputRawToDisplayValue,
  celsiusToGaugeUnit,
  clampAdcResolution,
  getAdcMaxValue,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import type { SensorHistoryPoint } from "../sensorAnalytics";
import { formatSensorNumber } from "./sensorKindFormatting";
import type { DigitalAnalyticsSummary, SensorProfile } from "./sensorKindTypes";

/** Returns true for non-virtual analog or digital input segments eligible for analytics. */
export function isAnalyzableSensor(segment: Segment): boolean {
  return !segment.isVirtual && (segment.type === "analog_input" || segment.type === "input");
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
