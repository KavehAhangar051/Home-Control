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
export function normalizeOutputDeviceCategory(raw?: unknown): OutputDeviceCategory | undefined {
  if (raw === "lighting") return "lighting";

  if (raw === "other") return "other";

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

/** Returns display metadata for a given output category. */
export function getOutputDeviceCategoryMeta(
  category?: OutputDeviceCategory | null,
): OutputDeviceCategoryOption {
  return category === "lighting"
    ? OUTPUT_DEVICE_CATEGORY_OPTIONS[0]
    : OUTPUT_DEVICE_CATEGORY_OPTIONS[1];
}

