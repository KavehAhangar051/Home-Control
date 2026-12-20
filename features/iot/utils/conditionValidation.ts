import type {
  MacroActionCondition,
  MacroAnalogOutputOperator,
  RuleGuardCondition,
} from "@/features/iot/services/config/types";
import {
  type AnalogInputInterpretationConfig,
  clampAdcResolution,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  isDigitalInputSegment,
  MAX_RULE_EVENT_WINDOW_SEC,
  normalizeAnalogInputInterpretation,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "@/features/iot/utils/analogInput";
import { clampPwmResolution, getAnalogMaxDuty } from "@/features/iot/utils/analogOutput";

export interface MacroSegmentSnapshot {
  id?: string;
  pin: string;
  title: string;
  type: string;
  outputCategory?: "lighting" | "other";
  state?: boolean;
  analogValue?: number;
  pwmResolution?: number;
  adcResolution?: number;
  analogInputSource?: "sensor" | "resistor";
  analogInterpretation?: AnalogInputInterpretationConfig;
}

export function isRangeOperator(op?: MacroAnalogOutputOperator): boolean {
  return op === "between" || op === "outside";
}

/** Parses strict `"HH:MM"` into minutes since midnight (`0..1439`), or `null` if invalid. */
export function parseClockTimeMinutes(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const colonIdx = trimmed.indexOf(":");

  if (colonIdx <= 0 || colonIdx !== trimmed.lastIndexOf(":")) return null;

  const hStr = trimmed.slice(0, colonIdx);
  const mStr = trimmed.slice(colonIdx + 1);

  if (hStr.length < 1 || hStr.length > 2 || mStr.length !== 2) return null;

  if (!/^\d+$/.test(hStr) || !/^\d+$/.test(mStr)) return null;

  const hours = Number.parseInt(hStr, 10);
  const minutes = Number.parseInt(mStr, 10);

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  return hours * 60 + minutes;
}

/**
 * Validates a macro or segment rule condition entry against configured dashboard segments.
 */
export function validateConditionEntry(
  cond: MacroActionCondition | RuleGuardCondition,
  labelPrefix: string,
  segments: readonly MacroSegmentSnapshot[],
  excludeSourcePin?: string,
): string | null {
  if (!cond.enabled) return null;

  if (cond.parameter === "time_range") {
    if (
      parseClockTimeMinutes(cond.startTime) === null ||
      parseClockTimeMinutes(cond.endTime) === null
    ) {
      return `${labelPrefix}: ساعت شروع و پایان شرط زمان را به‌درستی وارد کن.`;
    }

    return null;
  }

  const sourcePin = String(cond.sourcePin ?? "").trim();

  if (!sourcePin) {
    return `${labelPrefix}: سگمنت مرجع شرط را انتخاب کن.`;
  }

  if (excludeSourcePin && sourcePin === excludeSourcePin.trim()) {
    return `${labelPrefix}: پایه مرجع شرط نمی‌تواند همان پایه ورودی (GPIO ${sourcePin}) باشد.`;
  }

  const sourceSeg = segments.find((s) => s.pin.trim() === sourcePin && s.type !== "placeholder");

  if (!sourceSeg) {
    return `${labelPrefix}: سگمنت مرجع شرط (GPIO ${sourcePin}) در داشبورد وجود ندارد.`;
  }

  if (cond.parameter === "input_event") {
    if (!isDigitalInputSegment(sourceSeg)) {
      return `${labelPrefix}: قطعه مرجع شرط رخداد زمانی باید یک ورودی دیجیتال باشد.`;
    }

    const hold = cond.eventHoldTime ?? 0;

    if (
      hold !== RULE_TRIGGER_DOUBLE_CLICK &&
      hold !== 0 &&
      hold !== 3 &&
      hold !== 5 &&
      hold !== 10
    ) {
      return `${labelPrefix}: الگوی کلیک شرط رخداد زمانی معتبر نیست.`;
    }

    const windowSec = cond.windowSec ?? 0;

    if (!Number.isInteger(windowSec) || windowSec < 1 || windowSec > MAX_RULE_EVENT_WINDOW_SEC) {
      return `${labelPrefix}: بازه زمانی شرط باید عددی صحیح بین ۱ تا ${MAX_RULE_EVENT_WINDOW_SEC} ثانیه باشد.`;
    }

    return null;
  }

  if (cond.parameter === "analog_input") {
    const interpretedRange = getAnalogInputDisplayRange(
      normalizeAnalogInputInterpretation(
        sourceSeg.analogInterpretation,
        sourceSeg.analogInputSource ?? "sensor",
        sourceSeg.adcResolution,
      ),
      sourceSeg.adcResolution,
    );

    if (cond.unit === "interpreted" && interpretedRange.unit === "ADC") {
      return `${labelPrefix}: برای استفاده از واحد تفسیرشده، ابتدا سنسور را کالیبره کن.`;
    }

    const minLimit = cond.unit === "interpreted" ? interpretedRange.min : 0;

    const maxLimit =
      cond.unit === "raw"
        ? getAdcMaxValue(clampAdcResolution(sourceSeg.adcResolution))
        : cond.unit === "interpreted"
          ? interpretedRange.max
          : 100;

    const val = cond.value ?? -1;

    if (!Number.isFinite(val) || val < minLimit || val > maxLimit) {
      return `${labelPrefix}: مقدار شرط سنسور آنالوگ باید بین ${minLimit} تا ${maxLimit} باشد.`;
    }

    if (isRangeOperator(cond.operator)) {
      const maxV = cond.maxValue ?? -1;

      if (!Number.isFinite(maxV) || maxV < minLimit || maxV > maxLimit || val > maxV) {
        return `${labelPrefix}: بازه شرط سنسور آنالوگ معتبر نیست (حداقل نباید از حداکثر بیشتر باشد).`;
      }
    }
  } else if (
    cond.parameter === "analog_output" &&
    cond.operator !== "is_on" &&
    cond.operator !== "is_off"
  ) {
    const maxLimit =
      cond.unit === "raw" ? getAnalogMaxDuty(clampPwmResolution(sourceSeg.pwmResolution)) : 100;

    const val = cond.value ?? -1;

    if (!Number.isFinite(val) || val < 0 || val > maxLimit) {
      return `${labelPrefix}: مقدار شرط خروجی آنالوگ باید بین ۰ تا ${maxLimit} باشد.`;
    }

    if (isRangeOperator(cond.operator)) {
      const maxV = cond.maxValue ?? -1;

      if (!Number.isFinite(maxV) || maxV < 0 || maxV > maxLimit || val > maxV) {
        return `${labelPrefix}: بازه شرط خروجی آنالوگ معتبر نیست.`;
      }
    }
  }

  return null;
}
