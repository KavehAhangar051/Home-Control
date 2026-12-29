/**
 * @file features/iot/components/analytics/sensorKind/sensorKindFormatting.ts
 * @description Persian number/duration formatting and gauge tone color mapping
 * for sensor analytics.
 */

import type { AnalogGaugeTone } from "@/features/iot/utils/analogInput";
import { createPersianNumberFormat } from "@/lib/localeFormat";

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


const VALUE_FORMATTERS: readonly Intl.NumberFormat[] = [
  createPersianNumberFormat({ maximumFractionDigits: 0 }),
  createPersianNumberFormat({ maximumFractionDigits: 1 }),
  createPersianNumberFormat({ maximumFractionDigits: 2 }),
  createPersianNumberFormat({ maximumFractionDigits: 3 }),
];

/** Formats a numeric reading using Persian digits and clamped decimal precision. */
export function formatSensorNumber(value: number, decimals = 1): string {
  const index = Math.min(3, Math.max(0, Math.round(decimals)));
  return (VALUE_FORMATTERS[index] ?? VALUE_FORMATTERS[0]!).format(value);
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
