/**
 * @file features/iot/hooks/achaemenidState/core/segmentOperations/segmentAnalogRangeValidation.ts
 * @description Validation for analog range rules and their action batches.
 */

import type {
  AnalogRangeRule,
  Segment,
} from "@/features/iot/hooks/store/types";
import {
  getAdcMaxValue,
  getMaxAnalogHysteresis,
  isReadOnlyInputSegment,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS,
  MAX_ANALOG_RANGE_RULES,
  MAX_RULE_CONDITIONS_PER_ACTION,
} from "@/features/iot/utils/analogInput";
import {
  getAnalogMaxDuty,
  hasExplicitAnalogTargetValue,
  isAnalogOutputType,
  MAX_ANALOG_OUTPUT_VALUE,
} from "@/features/iot/utils/analogOutput";
import {
  getAnalogRangeActions,
} from "@/features/iot/utils/analogRangeActions";
import {
  validateConditionEntry,
} from "@/features/iot/utils/conditionValidation";
import {
  normalizeMacroHttpRequest,
} from "@/features/iot/utils/macroActionHelpers";
import {
  isLightingOutputSegment,
} from "@/features/iot/utils/outputDevice";
import { validateManagedPin } from "@/features/iot/utils/pinValidation";
import {
  isJsonString,
} from "@/lib/json";
import {
  ANALOG_RANGE_EDGES,
  findActiveSegmentByPin,
  buildActiveSegmentPinMap,
  hasEnabledTimeRangeCondition,
  formatRangeActionLabel,
} from "./segmentPlanHelpers";
import {
  validateEffectConfigField,
} from "./segmentActionValidation";

export function validateAnalogRangeRuleList(
  ranges: readonly AnalogRangeRule[] | undefined,
  inputPin: string,
  adcResolution?: number | null,
  segments?: readonly Segment[],
): string | null {
  if (!ranges || ranges.length === 0) return null;

  if (ranges.length > MAX_ANALOG_RANGE_RULES) {
    return `حداکثر ${MAX_ANALOG_RANGE_RULES} بازه شرط برای هر ورودی آنالوگ مجاز است.`;
  }

  const maxAdcValue = getAdcMaxValue(adcResolution);
  const maxHysteresis = getMaxAnalogHysteresis(adcResolution);
  const normalizedInputPin = inputPin.trim();

  const segmentMap =
    segments && segments.length > 0 && ranges.length > 2
      ? buildActiveSegmentPinMap(segments)
      : null;

  for (let i = 0; i < ranges.length; i++) {
    const range = ranges[i];
    if (!range) continue;
    const indexLabel = i + 1;

    if (
      !Number.isInteger(range.minValue) ||
      !Number.isInteger(range.maxValue) ||
      range.minValue < 0 ||
      range.maxValue > maxAdcValue ||
      range.minValue > range.maxValue
    ) {
      return `بازه ${indexLabel}: حداقل و حداکثر باید بین 0 تا ${maxAdcValue} باشد و حداقل از حداکثر بیشتر نباشد.`;
    }

    if (
      !Number.isInteger(range.hysteresis) ||
      range.hysteresis < 0 ||
      range.hysteresis > maxHysteresis
    ) {
      return `بازه ${indexLabel}: مقدار هیسترزیس باید بین 0 تا ${maxHysteresis} باشد.`;
    }

    const hasTimeGuard = hasEnabledTimeRangeCondition(range.conditions);

    for (let edgeIdx = 0; edgeIdx < 2; edgeIdx++) {
      const edgeEntry = ANALOG_RANGE_EDGES[edgeIdx];
      if (!edgeEntry) continue;
      const edge = edgeEntry[0];
      const label = edgeEntry[1];
      const actions = getAnalogRangeActions(range, edge);

      if (actions.length > MAX_ANALOG_RANGE_ACTIONS_PER_EDGE) {
        return `بازه ${indexLabel}، هنگام ${label}: حداکثر ${MAX_ANALOG_RANGE_ACTIONS_PER_EDGE} عملیات مجاز است.`;
      }

      for (let actionIndex = 0; actionIndex < actions.length; actionIndex++) {
        const action = actions[actionIndex];
        if (!action) continue;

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

          if (!request || !validUrl) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: نشانی HTTP/HTTPS معتبر وارد کن.`;
          }

          if ((action.actionType ?? 0) !== 0) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: درخواست HTTP در قوانین ورودی فقط فوری اجرا می‌شود.`;
          }

          continue;
        }

        if (action.actionKind === "notify") {
          const msg = isJsonString(action.notifyMessage) ? action.notifyMessage.trim() : "";

          if (!msg) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: متن پیام اعلان را وارد کن.`;
          }

          if (msg.length > 200) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: متن پیام اعلان حداکثر 200 کاراکتر باشد.`;
          }

          const notifyActionType = action.actionType ?? 0;

          if (
            notifyActionType !== 0 &&
            notifyActionType !== 1 &&
            notifyActionType !== 2 &&
            notifyActionType !== 3
          ) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: نوع زمان‌بندی اعلان معتبر نیست.`;
          }

          if (notifyActionType === 3) {
            const interval = action.periodicIntervalSec ?? 1;
            const total = action.delay ?? 10;

            if (!Number.isInteger(interval) || interval < 1 || interval > 3600) {
              return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: فاصله تکرار باید بین 1 تا 3600 ثانیه باشد.`;
            }

            if (!Number.isInteger(total) || total < interval || total > 3600) {
              return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: مدت کل تکرار باید حداقل برابر فاصله تکرار و حداکثر 3600 ثانیه باشد.`;
            }
          }

          continue;
        }

        const actionType = action.actionType ?? 0;

        if (hasTimeGuard && (actionType !== 0 || action.analogMode === "effect")) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: در شرط زمانی ابری فقط عملیات فوری GPIO/PWM پشتیبانی می‌شود؛ تأخیر و افکت مستقل مجاز نیست.`;
        }

        const rawTargetPin = action.targetPin;

        const targetPin = isJsonString(rawTargetPin)
          ? rawTargetPin.trim()
          : String(rawTargetPin ?? "").trim();

        if (!targetPin) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: باید یک خروجی هدف انتخاب شود.`;
        }

        if (targetPin === normalizedInputPin) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: خروجی هدف نمی‌تواند همان پایه ورودی (GPIO ${normalizedInputPin}) باشد.`;
        }

        const matchedSeg = segmentMap
          ? segmentMap.get(targetPin)
          : segments
            ? findActiveSegmentByPin(segments, targetPin)
            : undefined;

        if (isReadOnlyInputSegment(matchedSeg)) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: پایه GPIO ${targetPin} ورودی است و نمی‌تواند خروجی هدف باشد.`;
        }

        if (segments && !matchedSeg) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: خروجی هدف با GPIO ${targetPin} در لیست قطعات پیدا نشد.`;
        }

        const isAnalogTarget = isAnalogOutputType(matchedSeg?.type);

        const pinValidation = validateManagedPin(
          targetPin,
          isAnalogTarget ? "analog_output" : "output",
        );

        if (!pinValidation.isValid) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: ${pinValidation.message}`;
        }

        const hasPwmValue = hasExplicitAnalogTargetValue(action.targetValue);

        // Digital outputs use actionState; only infer the legacy PWM power mode for PWM targets.
        const analogMode =
          action.analogMode ?? (hasPwmValue ? "set" : isAnalogTarget ? "power" : undefined);

        if (isAnalogTarget && analogMode === "set" && !hasPwmValue) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: برای حالت مقدار دقیق باید مقدار PWM مشخص شود.`;
        }

        if (segments && analogMode === "effect" && !isLightingOutputSegment(matchedSeg)) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: افکت مستقل فقط برای تجهیزات روشنایی مجاز است.`;
        }

        if (analogMode === "effect") {
          const fxErr = validateEffectConfigField(
            action.effectConfig,
            formatRangeActionLabel(indexLabel, actionIndex, label),
          );

          if (fxErr) return fxErr;
        }

        if (!isAnalogTarget && (hasPwmValue || analogMode === "step" || analogMode === "power")) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: عملیات آنالوگ فقط برای خروجی PWM مجاز است.`;
        }

        if (analogMode === "step") {
          const stepBound =
            action.stepUnit === "raw"
              ? matchedSeg?.pwmResolution
                ? getAnalogMaxDuty(matchedSeg.pwmResolution)
                : MAX_ANALOG_OUTPUT_VALUE
              : 100;

          if (
            !Number.isInteger(action.stepDelta) ||
            action.stepDelta === 0 ||
            Math.abs(action.stepDelta!) > stepBound
          ) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: گام تغییر باید عددی غیرصفر و بین -${stepBound} تا +${stepBound} باشد.`;
          }
        }

        const delay = action.delay ?? 0;

        if (actionType !== 0 && actionType !== 1 && actionType !== 2 && actionType !== 3) {
          return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: نوع عملیات معتبر نیست.`;
        }

        if (actionType === 3) {
          const interval = action.periodicIntervalSec ?? 1;
          const total = action.delay ?? 10;

          if (!Number.isInteger(interval) || interval < 1 || interval > 3600) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: فاصله تکرار تایمر دوره‌ای باید بین 1 تا 3600 ثانیه باشد.`;
          }

          if (!Number.isInteger(total) || total < interval || total > 3600) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: مدت کل تایمر دوره‌ای باید حداقل برابر فاصله تکرار و حداکثر 3600 ثانیه باشد.`;
          }
        } else if (
          !Number.isInteger(delay) ||
          delay < 0 ||
          delay > 60 ||
          (actionType > 0 && delay < 1)
        ) {
          return actionType > 0
            ? `${formatRangeActionLabel(indexLabel, actionIndex, label)}: زمان عملیات برای حالت تأخیر/مدت‌دار باید بین 1 تا 60 ثانیه باشد.`
            : `${formatRangeActionLabel(indexLabel, actionIndex, label)}: تأخیر باید بین 0 تا 60 ثانیه باشد.`;
        }

        if (hasPwmValue) {
          const targetMax = matchedSeg?.pwmResolution
            ? getAnalogMaxDuty(matchedSeg.pwmResolution)
            : MAX_ANALOG_OUTPUT_VALUE;

          if (
            !Number.isInteger(action.targetValue) ||
            action.targetValue! < 0 ||
            action.targetValue! > targetMax
          ) {
            return `${formatRangeActionLabel(indexLabel, actionIndex, label)}: مقدار دقیق PWM باید بین 0 تا ${targetMax} باشد.`;
          }
        }
      }
    }

    if (Array.isArray(range.proportionalActions) && range.proportionalActions.length > 0) {
      if (range.proportionalActions.length > MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS) {
        return `بازه ${indexLabel}، نسبت و تناسب: حداکثر ${MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS} خروجی مجاز است.`;
      }

      if (hasTimeGuard) {
        return `بازه ${indexLabel}، نسبت و تناسب: در عملیات پیوسته نسبت و تناسب، شرط زمانی ابری مجاز نیست.`;
      }

      for (let propIndex = 0; propIndex < range.proportionalActions.length; propIndex++) {
        const prop = range.proportionalActions[propIndex];
        if (!prop) continue;
        const propLabel = `بازه ${indexLabel}، نسبت و تناسب ${propIndex + 1}`;
        const targetPin = String(prop.targetPin ?? "").trim();

        if (!targetPin) {
          return `${propLabel}: باید یک خروجی آنالوگ (PWM) انتخاب شود.`;
        }

        if (targetPin === normalizedInputPin) {
          return `${propLabel}: خروجی هدف نمی‌تواند همان پایه ورودی باشد.`;
        }

        const matchedSeg = segmentMap
          ? segmentMap.get(targetPin)
          : segments
            ? findActiveSegmentByPin(segments, targetPin)
            : undefined;

        if (segments && !matchedSeg) {
          return `${propLabel}: خروجی هدف با GPIO ${targetPin} در لیست قطعات پیدا نشد.`;
        }

        if (matchedSeg && !isAnalogOutputType(matchedSeg.type)) {
          return `${propLabel}: عملیات نسبت و تناسب فقط برای خروجی آنالوگ (PWM) مجاز است.`;
        }

        const pinValidation = validateManagedPin(targetPin, "analog_output");

        if (!pinValidation.isValid) {
          return `${propLabel}: ${pinValidation.message}`;
        }

        const maxBound =
          prop.unit === "raw"
            ? matchedSeg?.pwmResolution
              ? getAnalogMaxDuty(matchedSeg.pwmResolution)
              : MAX_ANALOG_OUTPUT_VALUE
            : 100;

        if (
          !Number.isInteger(prop.outMin) ||
          !Number.isInteger(prop.outMax) ||
          prop.outMin < 0 ||
          prop.outMin > maxBound ||
          prop.outMax < 0 ||
          prop.outMax > maxBound
        ) {
          return `${propLabel}: حداقل و حداکثر خروجی باید بین 0 تا ${maxBound} باشد.`;
        }
      }
    }

    if (Array.isArray(range.conditions) && range.conditions.length > 0) {
      if (range.conditions.length > MAX_RULE_CONDITIONS_PER_ACTION) {
        return `بازه ${indexLabel}: حداکثر ${MAX_RULE_CONDITIONS_PER_ACTION} شرط برای هر بازه مجاز است.`;
      }

      if (segments) {
        for (let conditionIndex = 0; conditionIndex < range.conditions.length; conditionIndex++) {
          const cond = range.conditions[conditionIndex];
          if (!cond) continue;
          const condErr = validateConditionEntry(
            cond,
            `بازه ${indexLabel} (شرط ${conditionIndex + 1})`,
            segments,
            normalizedInputPin,
          );

          if (condErr) return condErr;
        }
      }
    }
  }

  return null;
}
