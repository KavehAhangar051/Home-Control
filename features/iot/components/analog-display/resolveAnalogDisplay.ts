import { type Zone, zoneColor } from "@/components/gauge";
import type { Segment } from "@/features/iot/hooks/store/types";
import {
  type AnalogGaugeTone,
  analogInputRawToDisplayValue,
  celsiusToGaugeUnit,
  clampAdcValue,
  ESP32_ADC_FULL_SCALE_MV,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import {
  type SensorProfile,
  type SensorZoneRange,
  formatSensorNumber,
  resolveGaugeToneColor,
  resolveSensorProfile,
} from "../analytics/sensorKind";

/** Segment shape the dashboard card and the analytics store both satisfy. */
export type AnalogDisplaySegment = Omit<Segment, "group"> & { group?: string };

/** `GaugeZones` paint that leaves a stretch of the scale undrawn. */
export const ZONE_GAP_PAINT = "none";

/** Zone tones drawn from a gauge's own cutoffs, in saved-config order. */
const CUTOFF_TONES: readonly AnalogGaugeTone[] = ["neutral", "accent", "warning", "danger"];

export interface AnalogDisplay {
  /** Analytics profile the display was resolved from; one source of truth. */
  profile: SensorProfile;
  kind: SensorProfile["kind"];
  kindLabel: string;
  displayMode: "text" | "gauge";
  title: string;
  unit: string;
  min: number;
  max: number;
  decimals: number;
  startAngle: number;
  endAngle: number;
  tickCount: number;
  /** Cumulative, gap-safe ladder for `GaugeZones` (always ends at `max`). */
  zones: Zone[];
  /** Comparator thresholds projected onto the display scale. */
  marks: number[];
  spanText: string;
  rawAdc: number | null;
  voltageText: string | null;
  /** Converts a raw ADC reading into this display's unit, clamped to its range. */
  toDisplay: (rawAdc: number | null | undefined) => number | null;
  format: (value: number | null | undefined) => string;
  colorFor: (value: number | null | undefined) => string;
}

function clampToRange(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Turns the segment's saved `rule.analogRanges` (raw ADC, any order, possibly
 * overlapping) into one monotonic zone ladder. Stretches that no rule covers —
 * including a trailing one up to the gauge maximum — stay undrawn so the ring
 * never claims a colour the hardware rule does not describe.
 */
export function buildZoneLadder(
  min: number,
  max: number,
  ranges: readonly SensorZoneRange[],
): Zone[] {
  if (max <= min) return [];

  const covers: SensorZoneRange[] = ranges
    .map((range) => ({
      min: clampToRange(Math.min(range.min, range.max), min, max),
      max: clampToRange(Math.max(range.min, range.max), min, max),
      tone: range.tone,
    }))
    .filter((range) => range.max > range.min)
    .sort((left, right) => left.min - right.min || right.max - left.max);

  if (covers.length === 0) return [];

  const zones: Zone[] = [];
  let cursor = min;

  for (let i = 0; i < covers.length; i += 1) {
    const range = covers[i];
    if (!range || range.max <= cursor) continue;
    const from = Math.max(cursor, range.min);
    if (from > cursor) zones.push({ to: from, color: ZONE_GAP_PAINT });
    zones.push({ to: range.max, color: resolveGaugeToneColor(range.tone) });
    cursor = range.max;
    if (cursor >= max) break;
  }

  if (cursor < max) zones.push({ to: max, color: ZONE_GAP_PAINT });

  return zones;
}

/**
 * Colour of a reading on an arbitrary gap-safe ladder. Gaps and explicitly
 * neutral rules both read as the product accent, so muted grey stays reserved for
 * the unfilled track.
 */
export function resolveZoneColor(zones: Zone[], value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "var(--accent3)";

  const color = zoneColor(zones, value, "var(--accent3)");
  if (color === ZONE_GAP_PAINT || color === "var(--text-muted)") return "var(--accent3)";

  return color;
}

/** Turns a gauge's own cutoff list into the same gap-safe ladder shape. */
function buildCutoffLadder(min: number, max: number, cutoffs: readonly number[]): Zone[] {
  const sorted = [...new Set(cutoffs)]
    .filter((cutoff) => cutoff > min && cutoff < max)
    .sort((left, right) => left - right);

  if (sorted.length === 0) return [];

  const ranges: SensorZoneRange[] = [];
  let from = min;

  for (let i = 0; i < sorted.length; i += 1) {
    const to = sorted[i];
    if (to === undefined) continue;
    const tone = CUTOFF_TONES[Math.min(CUTOFF_TONES.length - 1, i)] ?? "accent";
    ranges.push({ min: from, max: to, tone });
    from = to;
  }

  const lastTone = CUTOFF_TONES[Math.min(CUTOFF_TONES.length - 1, sorted.length)] ?? "success";
  ranges.push({ min: from, max, tone: lastTone });

  return buildZoneLadder(min, max, ranges);
}

function resolveZones(profile: SensorProfile): Zone[] {
  const ruleZones = buildZoneLadder(profile.min, profile.max, profile.analogRanges);
  if (ruleZones.length > 0) return ruleZones;

  if (profile.category === "analog" && profile.gaugeCutoffs.length > 0) {
    return buildCutoffLadder(profile.min, profile.max, profile.gaugeCutoffs);
  }

  return [];
}

/**
 * One display model for every analog surface. Analytics cards, the detail gauge,
 * and the dashboard segment card all read the segment's own interpretation so a
 * reading never changes unit, range, decimals, or colours between views.
 */
export function resolveAnalogDisplay(
  segment: AnalogDisplaySegment,
  liveResolution?: number,
): AnalogDisplay {
  const profile = resolveSensorProfile({ ...segment, group: segment.group ?? "" }, liveResolution);
  const zones = resolveZones(profile);

  const rawAdc =
    segment.type !== "input" && Number.isFinite(segment.analogValue)
      ? Number(segment.analogValue)
      : null;

  const toDisplay = (rawValue: number | null | undefined): number | null => {
    if (profile.category === "digital") return null;
    if (rawValue === null || rawValue === undefined || !Number.isFinite(rawValue)) return null;

    const resolution = profile.resolution;
    const clamped = clampAdcValue(rawValue, resolution);
    const interpretation = normalizeAnalogInputInterpretation(
      segment.analogInterpretation,
      segment.analogInputSource ?? "sensor",
      resolution,
    );
    const rawDisplayValue = analogInputRawToDisplayValue(clamped, interpretation, resolution);
    const value =
      profile.kind === "lm35" ? celsiusToGaugeUnit(rawDisplayValue, profile.unit) : rawDisplayValue;

    if (!Number.isFinite(value)) return null;

    return clampToRange(value, profile.min, profile.max);
  };

  const format = (value: number | null | undefined): string => {
    if (value === null || value === undefined || !Number.isFinite(value)) return "—";
    return formatSensorNumber(value, profile.decimals);
  };

  const colorFor = (value: number | null | undefined): string => resolveZoneColor(zones, value);

  const voltageText =
    rawAdc !== null && profile.maxAdc > 0
      ? (
          (clampToRange(rawAdc, 0, profile.maxAdc) / profile.maxAdc) *
          (ESP32_ADC_FULL_SCALE_MV / 1000)
        ).toFixed(2)
      : null;

  return {
    profile,
    kind: profile.kind,
    kindLabel: profile.kindLabel,
    displayMode: profile.displayMode,
    title: profile.gaugeTitle.trim() || segment.title?.trim() || "",
    unit: profile.unit,
    min: profile.min,
    max: profile.max,
    decimals: profile.decimals,
    startAngle: profile.gaugeStartAngle,
    endAngle: profile.gaugeEndAngle,
    tickCount: profile.gaugeTickCount,
    zones,
    marks: [profile.lowThreshold, profile.highThreshold].filter(
      (mark): mark is number =>
        mark !== null && Number.isFinite(mark) && mark > profile.min && mark < profile.max,
    ),
    spanText:
      `${formatSensorNumber(profile.min, profile.decimals)} – ${formatSensorNumber(profile.max, profile.decimals)} ${profile.unit}`.trim(),
    rawAdc,
    voltageText,
    toDisplay,
    format,
    colorFor,
  };
}
