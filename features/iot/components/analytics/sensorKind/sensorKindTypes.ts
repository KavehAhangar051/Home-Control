/**
 * @file features/iot/components/analytics/sensorKind/sensorKindTypes.ts
 * @description Shared types for sensor analytics profiles, digital summaries
 * and chart buckets.
 */

import type { AnalogGaugeTone } from "@/features/iot/utils/analogInput";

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
