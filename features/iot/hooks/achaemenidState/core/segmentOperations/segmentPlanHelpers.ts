/**
 * @file features/iot/hooks/achaemenidState/core/segmentOperations/segmentPlanHelpers.ts
 * @description Segment ID generation and rule-planning helper functions.
 */

import type {
  RuleGuardCondition,
  Segment,
} from "@/features/iot/hooks/store/types";
import {
  isLocalGpioPin,
  isVirtualPin,
} from "@/features/iot/utils/auxNodeUtils";

export function createSegmentId(randomFn: () => number = Math.random): string {
  return randomFn().toString(36).substring(2, 9);
}

/**
 * Generates deterministic pin-based IDs:
 * - `gpio_<0..39>` for local ESP32 GPIO segments
 * - `vpin_<40..127>` for virtual auxiliary-node segments
 * Falls back to random IDs otherwise.
 */
export function createHardwareSegmentId(
  pin: string | number | undefined,
  randomFn: () => number = Math.random,
): string {
  const parsed = pin !== undefined && String(pin).trim() !== "" ? Number(pin) : Number.NaN;

  if (isLocalGpioPin(parsed)) {
    return `gpio_${parsed}`;
  }

  if (isVirtualPin(parsed)) {
    return `vpin_${parsed}`;
  }

  return createSegmentId(randomFn);
}

export const ANALOG_RANGE_EDGES: readonly (readonly ["enter" | "exit", string])[] = [
  ["enter", "ورود"],
  ["exit", "خروج"],
];

export function findActiveSegmentByPin(
  segments: readonly Segment[],
  targetPin: string,
): Segment | undefined {
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (
      segment &&
      segment.type !== "placeholder" &&
      (segment.pin === targetPin || segment.pin.trim() === targetPin)
    ) {
      return segment;
    }
  }

  return undefined;
}

export function buildActiveSegmentPinMap(segments: readonly Segment[]): Map<string, Segment> {
  const map = new Map<string, Segment>();

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!segment || segment.type === "placeholder") continue;
    const pin = segment.pin.trim();

    if (!map.has(pin)) {
      map.set(pin, segment);
    }
  }

  return map;
}

export function hasEnabledTimeRangeCondition(conditions?: readonly RuleGuardCondition[]): boolean {
  if (!conditions || conditions.length === 0) return false;

  for (let i = 0; i < conditions.length; i++) {
    const condition = conditions[i];

    if (condition && condition.enabled !== false && condition.parameter === "time_range") {
      return true;
    }
  }

  return false;
}

export function formatRangeActionLabel(
  indexLabel: number,
  actionIndex: number,
  edgeLabel: string,
): string {
  return `بازه ${indexLabel}، عملیات ${actionIndex + 1} هنگام ${edgeLabel}`;
}

/**
 * Pure domain decision for adding or replacing a placeholder segment (local ESP32 or virtual Auxiliary ESP).
 * Enforces hardware GPIO validation, 48-segment firmware cap, auxiliary node capacity & remotePin uniqueness,
 * preserves placeholder group ownership, and formats deterministic default titles.
 */
