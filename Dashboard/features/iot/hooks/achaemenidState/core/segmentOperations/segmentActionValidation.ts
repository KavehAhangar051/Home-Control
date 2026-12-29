/**
 * @file features/iot/hooks/achaemenidState/core/segmentOperations/segmentActionValidation.ts
 * @description Validation for ordered rule action lists.
 */

import type {
  RuleGuardCondition,
  Segment,
} from "@/features/iot/hooks/store/types";
import {
  isHoldRepeatTrigger,
  isReadOnlyInputSegment,
  MAX_HOLD_REPEAT_INTERVAL_MS,
  MAX_RULE_ACTIONS_PER_SIDE,
  MAX_RULE_CONDITIONS_PER_ACTION,
  MIN_HOLD_REPEAT_INTERVAL_MS,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "@/features/iot/utils/analogInput";
import {
  getAnalogMaxDuty,
  hasExplicitAnalogTargetValue,
  isAnalogOutputType,
  MAX_ANALOG_OUTPUT_VALUE,
} from "@/features/iot/utils/analogOutput";
import {
  validateConditionEntry,
} from "@/features/iot/utils/conditionValidation";
import {
  normalizeMacroHttpRequest,
} from "@/features/iot/utils/macroActionHelpers";
import {
  EFFECT_PEAK_CURRENT,
  isLightingOutputSegment,
  MAX_EFFECT_INTERVAL_MS,
  MAX_EFFECT_REPEAT_COUNT,
  MIN_EFFECT_INTERVAL_MS,
  type RuleEffectConfig,
} from "@/features/iot/utils/outputDevice";
import { validateManagedPin } from "@/features/iot/utils/pinValidation";
import {
  isJsonString,
} from "@/lib/json";
import {
  findActiveSegmentByPin,
  buildActiveSegmentPinMap,
  hasEnabledTimeRangeCondition,
} from "./segmentPlanHelpers";

export function validateEffectConfigField(
  effectConfig: RuleEffectConfig | undefined,
  label: string,
): string | null {
  if (!effectConfig) return null;

  if (
    !Number.isInteger(effectConfig.intervalMs) ||
    effectConfig.intervalMs < MIN_EFFECT_INTERVAL_MS ||
    effectConfig.intervalMs > MAX_EFFECT_INTERVAL_MS
  ) {
    return `${label}: سرعت تغییر افکت باید بین ${MIN_EFFECT_INTERVAL_MS} تا ${MAX_EFFECT_INTERVAL_MS} میلی‌ثانیه باشد.`;
  }

  if (
    !Number.isInteger(effectConfig.repeatCount) ||
    effectConfig.repeatCount < 0 ||
    effectConfig.repeatCount > MAX_EFFECT_REPEAT_COUNT
  ) {
    return `${label}: تعداد تکرار افکت باید بین 0 تا ${MAX_EFFECT_REPEAT_COUNT} باشد.`;
  }

  if (
    effectConfig.effectType === "fade" &&
    effectConfig.maxPercent !== EFFECT_PEAK_CURRENT &&
    effectConfig.minPercent >= effectConfig.maxPercent
  ) {
    return `${label}: حداقل روشنایی افکت فید باید کمتر از حداکثر آن باشد.`;
  }

  return null;
}

export function validateRuleActionList(
  actions?: Array<{
    targetPin: string;
    reqHold?: number;
    actionType?: number;
    delay?: number;
    periodicIntervalSec?: number;
    targetValue?: number | null;
    analogMode?: "set" | "step" | "power" | "effect";
    stepDelta?: number;
    stepUnit?: "percent" | "raw";
    powerToggle?: boolean;
    effectConfig?: RuleEffectConfig;
    actionKind?: "segment" | "http" | "notify";
    httpRequest?: import("@/features/iot/services/config/types").MacroHttpRequestConfig;
    notifyMessage?: string;
    notifyTone?: "info" | "success" | "warning" | "error";
    conditions?: RuleGuardCondition[];
  }>,
  segments?: readonly Segment[],
  inputPin?: string,
): string | null {
  if (!actions || actions.length === 0) return null;

  if (actions.length > MAX_RULE_ACTIONS_PER_SIDE) {
    return `هر حالت حداکثر می‌تواند ${MAX_RULE_ACTIONS_PER_SIDE} عملیات داشته باشد.`;
  }

  const segmentMap =
    segments && segments.length > 0 && actions.length >= 6
      ? buildActiveSegmentPinMap(segments)
      : null;

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    if (!action) continue;
    const conditions = action.conditions;

    const needsWorker = action.actionKind === "http" || hasEnabledTimeRangeCondition(conditions);

    if (action.actionKind === "http") {
      const request = normalizeMacroHttpRequest(action.httpRequest);
      let validUrl = false;

      try {
        const parsed = new URL(request?.url ?? "");
        validUrl =
          (parsed.protocol === "http:" || parsed.protocol === "https:") &&
          parsed.hostname.length > 0;
      } catch {
        validUrl = false;
      }

      if (!request || !validUrl) return `عملیات ${i + 1}: نشانی HTTP/HTTPS معتبر وارد کن.`;

      if ((action.reqHold ?? 0) !== 0 || (action.actionType ?? 0) !== 0) {
        return `عملیات ${i + 1}: درخواست HTTP روی Worker فقط به‌صورت فوری اجرا می‌شود.`;
      }

      if ((conditions?.length ?? 0) > MAX_RULE_CONDITIONS_PER_ACTION) {
        return `عملیات ${i + 1}: تعداد شرط‌ها بیش از حد مجاز است.`;
      }

      if (segments && conditions && conditions.length > 0) {
        const label = `عملیات ${i + 1}`;

        for (let c = 0; c < conditions.length; c++) {
          const condition = conditions[c];

          if (!condition || condition.enabled === false || condition.parameter === "time_range") continue;

          const error = validateConditionEntry(condition, label, segments, inputPin);

          if (error) return error;
        }
      }

      continue;
    }

    if (action.actionKind === "notify") {
      const msg = isJsonString(action.notifyMessage) ? action.notifyMessage.trim() : "";

      if (!msg) return `عملیات ${i + 1}: متن پیام اعلان را وارد کن.`;

      if (msg.length > 200) return `عملیات ${i + 1}: متن پیام اعلان حداکثر 200 کاراکتر باشد.`;

      const notifyActionType = action.actionType ?? 0;

      if (
        notifyActionType !== 0 &&
        notifyActionType !== 1 &&
        notifyActionType !== 2 &&
        notifyActionType !== 3
      ) {
        return `عملیات ${i + 1}: نوع زمان‌بندی اعلان معتبر نیست.`;
      }

      if (notifyActionType === 3) {
        const interval = action.periodicIntervalSec ?? 1;
        const total = action.delay ?? 10;

        if (!Number.isInteger(interval) || interval < 1 || interval > 3600) {
          return `عملیات ${i + 1}: فاصله تکرار باید بین 1 تا 3600 ثانیه باشد.`;
        }

        if (!Number.isInteger(total) || total < interval || total > 3600) {
          return `عملیات ${i + 1}: مدت کل تکرار باید حداقل برابر فاصله تکرار و حداکثر 3600 ثانیه باشد.`;
        }
      } else if (
        notifyActionType > 0 &&
        (action.delay === undefined ||
          !Number.isInteger(action.delay) ||
          action.delay < 1 ||
          action.delay > 60)
      ) {
        return `عملیات ${i + 1}: زمان اعلان برای حالت تأخیر/مدت‌دار باید بین 1 تا 60 ثانیه باشد.`;
      }

      if (Array.isArray(conditions) && conditions.length > MAX_RULE_CONDITIONS_PER_ACTION) {
        return `عملیات ${i + 1}: حداکثر ${MAX_RULE_CONDITIONS_PER_ACTION} شرط برای هر عملیات مجاز است.`;
      }

      if (segments && conditions && conditions.length > 0) {
        const label = `عملیات ${i + 1}`;

        for (let c = 0; c < conditions.length; c++) {
          const cond = conditions[c];
          if (!cond) continue;
          const condErr = validateConditionEntry(
            cond,
            `${label} (شرط ${c + 1})`,
            segments,
            inputPin,
          );

          if (condErr) return condErr;
        }
      }

      continue;
    }

    const targetPin = action.targetPin.trim();

    if (!targetPin) return "برای هر عملیات باید پایه خروجی مقصد انتخاب شود.";

    const actionType = action.actionType ?? 0;
    const reqHold = action.reqHold ?? 0;

    if (needsWorker && (reqHold !== 0 || actionType !== 0 || action.analogMode === "effect")) {
      return `عملیات ${i + 1}: اجرای ابری فقط از عملیات فوری GPIO/PWM پشتیبانی می‌کند؛ تأخیر، مدت‌دار و افکت مستقل را حذف کن.`;
    }

    const matchedSeg = segmentMap
      ? segmentMap.get(targetPin)
      : segments
        ? findActiveSegmentByPin(segments, targetPin)
        : undefined;

    if (isReadOnlyInputSegment(matchedSeg)) {
      return `پایه GPIO ${targetPin} به‌عنوان ورودی تعریف شده و نمی‌تواند هدف خروجی باشد.`;
    }

    const analogMode = action.analogMode;

    if (segments && analogMode === "effect" && !isLightingOutputSegment(matchedSeg)) {
      return `افکت مستقل فقط برای خروجی‌های تجهیزات روشنایی مجاز است (GPIO ${targetPin}).`;
    }

    if (analogMode === "effect") {
      const fxErr = validateEffectConfigField(action.effectConfig, `عملیات ${i + 1}`);

      if (fxErr) return fxErr;
    }

    const isAnalogTarget = isAnalogOutputType(matchedSeg?.type);
    const isPeriodicDigitalToggle =
      actionType === 3 && !isAnalogTarget && action.powerToggle === true;

    if (
      segments &&
      (analogMode === "step" ||
        analogMode === "power" ||
        (action.powerToggle === true && !isPeriodicDigitalToggle)) &&
      !isAnalogTarget
    ) {
      return `عملیات آنالوگ فقط برای خروجی PWM مجاز است (GPIO ${targetPin}).`;
    }

    if (action.powerToggle === true && analogMode !== "power" && !isPeriodicDigitalToggle) {
      return "قابلیت Toggle فقط در حالت روشن/خاموش آنالوگ یا تایمر دوره‌ای داشبورد مجاز است.";
    }

    const validation = validateManagedPin(targetPin, isAnalogTarget ? "analog_output" : "output");

    if (!validation.isValid) return validation.message;

    const isRepeat = isHoldRepeatTrigger(action.reqHold);

    if (
      action.reqHold !== undefined &&
      action.reqHold !== RULE_TRIGGER_DOUBLE_CLICK &&
      action.reqHold !== 0 &&
      action.reqHold !== 3 &&
      action.reqHold !== 5 &&
      action.reqHold !== 10 &&
      !isRepeat
    ) {
      return `شرط فعال‌سازی باید دابل کلیک، نگه‌داشتن 0، 3، 5 یا 10 ثانیه یا تکرار پیوسته (${MIN_HOLD_REPEAT_INTERVAL_MS} تا ${MAX_HOLD_REPEAT_INTERVAL_MS} میلی‌ثانیه) باشد.`;
    }

    if (isRepeat && actionType !== 0) {
      return `عملیات ${i + 1}: در حالت تکرار پیوسته حین نگه‌داشتن فقط زمان‌بندی فوری مجاز است.`;
    }

    if (
      action.actionType !== undefined &&
      action.actionType !== 0 &&
      action.actionType !== 1 &&
      action.actionType !== 2 &&
      action.actionType !== 3
    ) {
      return "نوع عملیات انتخاب‌شده معتبر نیست.";
    }

    if (actionType === 3) {
      const interval = action.periodicIntervalSec ?? 1;
      const total = action.delay ?? 10;

      if (!Number.isInteger(interval) || interval < 1 || interval > 3600) {
        return `عملیات ${i + 1}: فاصله تکرار تایمر دوره‌ای باید بین 1 تا 3600 ثانیه باشد.`;
      }

      if (!Number.isInteger(total) || total < interval || total > 3600) {
        return `عملیات ${i + 1}: مدت کل تایمر دوره‌ای باید حداقل برابر فاصله تکرار و حداکثر 3600 ثانیه باشد.`;
      }
    } else if (
      action.delay !== undefined &&
      (!Number.isInteger(action.delay) ||
        action.delay < 0 ||
        action.delay > 60 ||
        (actionType > 0 && action.delay < 1))
    ) {
      return actionType > 0
        ? "زمان عملیات برای حالت تأخیر/مدت‌دار باید بین 1 تا 60 ثانیه باشد."
        : "تأخیر عملیات باید بین 0 تا 60 ثانیه باشد.";
    }

    if (actionType > 0 && actionType !== 3 && action.delay === undefined) {
      return "زمان عملیات برای حالت تأخیر/مدت‌دار باید بین 1 تا 60 ثانیه باشد.";
    }

    if (
      hasExplicitAnalogTargetValue(action.targetValue) &&
      (!Number.isInteger(action.targetValue) ||
        action.targetValue < 0 ||
        action.targetValue > MAX_ANALOG_OUTPUT_VALUE)
    ) {
      return "مقدار دقیق PWM باید عددی صحیح بین 0 تا 4095 باشد.";
    }

    if (analogMode === "step") {
      const bound =
        action.stepUnit === "raw"
          ? matchedSeg?.pwmResolution
            ? getAnalogMaxDuty(matchedSeg.pwmResolution)
            : MAX_ANALOG_OUTPUT_VALUE
          : 100;

      if (
        !Number.isInteger(action.stepDelta) ||
        action.stepDelta === 0 ||
        Math.abs(action.stepDelta!) > bound
      ) {
        return `گام تغییر PWM باید عددی غیرصفر و بین -${bound} تا +${bound} باشد.`;
      }
    }

    if (Array.isArray(conditions) && conditions.length > 0) {
      if (conditions.length > MAX_RULE_CONDITIONS_PER_ACTION) {
        return `عملیات ${i + 1}: حداکثر ${MAX_RULE_CONDITIONS_PER_ACTION} شرط برای هر عملیات مجاز است.`;
      }

      if (segments) {
        for (let c = 0; c < conditions.length; c++) {
          const cond = conditions[c];
          if (!cond) continue;
          const condErr = validateConditionEntry(
            cond,
            `عملیات ${i + 1} (شرط ${c + 1})`,
            segments,
            inputPin,
          );

          if (condErr) return condErr;
        }
      }
    }
  }

  return null;
}

/** Validate each ordered action batch for both edges of every ADC range. */
