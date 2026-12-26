import {
  GENERATED_PROTOCOL_BOUNDS,
  GENERATED_PROTOCOL_SENTINELS,
} from "@/features/iot/services/mqtt/protocol.generated";
import { isAnalogOutputType } from "./analogOutput";

export type OutputDeviceCategory = "lighting" | "other";

export type OutputDeviceCategoryDraft = OutputDeviceCategory | "";

export interface OutputDeviceCategoryOption {
  value: OutputDeviceCategory;
  label: string;
  compactLabel: string;
  description: string;
  examples: string;
}

export const OUTPUT_DEVICE_CATEGORY_OPTIONS: readonly OutputDeviceCategoryOption[] = [
  {
    value: "lighting",
    label: "تجهیزات روشنایی",
    compactLabel: "روشنایی",
    description:
      "لامپ، نوار LED، ریسه، پروژکتور یا آباژور — دسترسی به تب تجهیزات روشنایی، رقص نور و فلاشر را فعال می‌کند.",
    examples: "لامپ، نوار LED، ریسه، آباژور",
  },
  {
    value: "other",
    label: "سایر تجهیزات",
    compactLabel: "سایر تجهیزات",
    description:
      "قفل برقی، قهوه‌ساز، پمپ، کولر یا فن — تنها کنترل استاندارد بدون رقص نور یا فلاشر نمایش داده می‌شود.",
    examples: "قفل برقی، قهوه‌ساز، پمپ آب، فن",
  },
] as const;

/**
 * Returns true when `type` represents a controllable output segment
 * (either digital GPIO output or PWM analog output).
 */
export function isOutputSegmentType(type?: string | null): boolean {
  if (!type) return false;

  return type === "gpio_toggle" || isAnalogOutputType(type);
}

/** Normalizes persisted or user-supplied output category metadata. */
export function normalizeOutputDeviceCategory(
  category?: OutputDeviceCategoryDraft | string | null,
): OutputDeviceCategory | undefined {
  if (category === "lighting") return "lighting";

  if (category === "other") return "other";

  return undefined;
}

/**
 * Returns true strictly when a segment is a digital or analog output explicitly
 * classified as lighting equipment (`outputCategory === "lighting"`).
 */
export function isLightingOutputSegment(
  segment?: { type?: string | null; outputCategory?: string | null } | null,
): boolean {
  if (!segment) return false;

  return isOutputSegmentType(segment.type) && segment.outputCategory === "lighting";
}

export type LightingEffectType = "blink" | "fade";

export type LightingEffectEndBehavior = "restore" | "off" | "on";

export interface RuleEffectConfig {
  effectType: LightingEffectType;
  intervalMs: number;
  repeatCount: number;
  minPercent: number;
  maxPercent: number;
  endBehavior: LightingEffectEndBehavior;
}

export const MIN_EFFECT_INTERVAL_MS = GENERATED_PROTOCOL_BOUNDS.MIN_EFFECT_INTERVAL_MS;

export const MAX_EFFECT_INTERVAL_MS = GENERATED_PROTOCOL_BOUNDS.MAX_EFFECT_INTERVAL_MS;

const DEFAULT_EFFECT_INTERVAL_MS = GENERATED_PROTOCOL_BOUNDS.DEFAULT_EFFECT_INTERVAL_MS;

export const MAX_EFFECT_REPEAT_COUNT = GENERATED_PROTOCOL_BOUNDS.MAX_EFFECT_REPEAT_COUNT;

export const EFFECT_PEAK_CURRENT = GENERATED_PROTOCOL_SENTINELS.EFFECT_PEAK_CURRENT;

/** Normalizes ESP32 autonomous lighting effect config with safe protocol bounds. */
export function normalizeRuleEffectConfig(
  raw?: Partial<RuleEffectConfig> | null,
  isAnalogTarget = false,
): RuleEffectConfig {
  const effectType: LightingEffectType =
    raw?.effectType === "fade" || (raw?.effectType !== "blink" && isAnalogTarget)
      ? "fade"
      : "blink";

  const rawInterval = Number(raw?.intervalMs);

  const intervalMs = Number.isFinite(rawInterval)
    ? Math.min(MAX_EFFECT_INTERVAL_MS, Math.max(MIN_EFFECT_INTERVAL_MS, Math.round(rawInterval)))
    : DEFAULT_EFFECT_INTERVAL_MS;

  const rawRepeat = Number(raw?.repeatCount);

  const repeatCount = Number.isFinite(rawRepeat)
    ? Math.min(MAX_EFFECT_REPEAT_COUNT, Math.max(0, Math.round(rawRepeat)))
    : 0;

  const rawMin = Number(raw?.minPercent);

  const rawMax = Number(raw?.maxPercent);

  const rawEnd = raw?.endBehavior;

  const endBehavior: LightingEffectEndBehavior =
    rawEnd === "off" || rawEnd === "on" ? rawEnd : "restore";

  if (!isAnalogTarget && effectType === "blink") {
    return {
      effectType,
      intervalMs,
      repeatCount,
      minPercent: 0,
      maxPercent: 100,
      endBehavior,
    };
  }

  const minPercent = Number.isFinite(rawMin) ? Math.min(99, Math.max(0, Math.round(rawMin))) : 0;

  const maxPercent =
    rawMax === EFFECT_PEAK_CURRENT
      ? EFFECT_PEAK_CURRENT
      : Number.isFinite(rawMax)
        ? Math.min(100, Math.max(minPercent + 1, Math.round(rawMax)))
        : EFFECT_PEAK_CURRENT;

  return {
    effectType,
    intervalMs,
    repeatCount,
    minPercent,
    maxPercent,
    endBehavior,
  };
}
