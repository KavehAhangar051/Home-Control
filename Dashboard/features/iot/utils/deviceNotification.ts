import type { Segment } from "@/features/iot/hooks/store/types";

const FALLBACK_DEVICE_NAME = "دستگاه";

function resolveDeviceName(segment: Segment | undefined): string {
  const title = segment?.title.trim();

  return title || FALLBACK_DEVICE_NAME;
}

/** Builds user-facing feedback around the configured home device, not its GPIO implementation. */
export function formatDeviceStateNotification(
  segment: Segment | undefined,
  isOn: boolean,
): string {
  return `${resolveDeviceName(segment)} با موفقیت ${isOn ? "روشن" : "خاموش"} شد.`;
}

/** Builds meaningful PWM feedback while keeping raw GPIO details out of the interface. */
export function formatDeviceLevelNotification(
  segment: Segment | undefined,
  value: number,
  maxValue: number,
): string {
  const safeMax = Math.max(1, maxValue);
  const percentage = Math.round((Math.max(0, value) / safeMax) * 100);

  if (percentage === 0) {
    return formatDeviceStateNotification(segment, false);
  }

  return `${resolveDeviceName(segment)} روی ${Math.min(100, percentage)} درصد تنظیم شد.`;
}
