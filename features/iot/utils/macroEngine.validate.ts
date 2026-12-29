import type { MacroAction } from "@/features/iot/services/config/types";
import {
  clampPwmResolution,
  getAnalogMaxDuty,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
} from "@/features/iot/utils/analogOutput";
import { isLightingOutputSegment } from "@/features/iot/utils/outputDevice";
import {
  validateAnalogStepOrPowerAction,
  validateHttpMacroAction,
} from "@/features/iot/utils/macroActionHelpers";
import { type MacroSegmentSnapshot, validateConditionEntry } from "./conditionValidation";
import { getMacroActionConditions, isControllableMacroOutput } from "./macroEngine.conditions";

export function validateMacroDraft(
  title: string,
  actions: readonly MacroAction[],
  segments: readonly MacroSegmentSnapshot[],
): string | null {
  if (!title.trim()) {
    return "برای دکمه سفارشی یک نام وارد کن.";
  }

  if (actions.length === 0) {
    return "حداقل یک عملیات اضافه کن.";
  }

  const controllableByPin = new Map<string, MacroSegmentSnapshot>();

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!segment || !isControllableMacroOutput(segment)) continue;
    const pin = segment.pin.trim();

    if (!controllableByPin.has(pin)) {
      controllableByPin.set(pin, segment);
    }
  }

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    if (!action) continue;
    const indexLabel = i + 1;

    const actionType = action.actionType ?? 0;
    const delay = action.delay ?? 0;

    if (![0, 1, 2, 3].includes(actionType)) {
      return `عملیات ${indexLabel}: نوع زمان‌بندی معتبر نیست.`;
    }

    if (actionType > 0 && (!Number.isInteger(delay) || delay < 1 || delay > 3600)) {
      return `عملیات ${indexLabel}: مدت زمان باید بین 1 تا 3600 ثانیه باشد.`;
    }

    if (actionType === 3) {
      const interval = action.periodicIntervalSec ?? 1;

      if (!Number.isInteger(interval) || interval < 1 || interval > delay) {
        return `عملیات ${indexLabel}: فاصله تکرار باید بین 1 ثانیه و مدت کل اجرا باشد.`;
      }
    }

    if (actionType === 2 && action.actionKind !== undefined && action.actionKind !== "segment") {
      return `عملیات ${indexLabel}: اجرای مدت‌دار فقط برای کنترل خروجی قابل استفاده است.`;
    }

    if (action.analogMode === "effect" && actionType === 3) {
      return `عملیات ${indexLabel}: افکت نوری را با تایمر دوره‌ای ترکیب نکن؛ تعداد تکرار افکت را تنظیم کن.`;
    }

    if (getMacroActionConditions(action).length > 16) {
      return `عملیات ${indexLabel}: حداکثر 16 شرط برای هر عملیات مجاز است.`;
    }

    if (action.actionKind === "notify") {
      if (!String(action.notifyMessage ?? "").trim()) {
        return `عملیات ${indexLabel}: متن اعلان را وارد کن.`;
      }

      const notifyConditions = getMacroActionConditions(action);

      for (let cIdx = 0; cIdx < notifyConditions.length; cIdx++) {
        const condition = notifyConditions[cIdx];
        if (!condition) continue;
        const conditionError = validateConditionEntry(
          condition,
          `عملیات ${indexLabel} (شرط ${cIdx + 1})`,
          segments,
        );

        if (conditionError) return conditionError;
      }

      continue;
    }

    if (action.actionKind === "http") {
      const httpError = validateHttpMacroAction(
        action,
        indexLabel,
        segments,
        getMacroActionConditions,
        validateConditionEntry,
      );

      if (httpError) return httpError;
      continue;
    }

    const targetPin = String(action.targetPin ?? "").trim();
    const targetSegment = controllableByPin.get(targetPin);

    if (!targetSegment) {
      return `عملیات ${indexLabel}: پایه خروجی انتخاب‌شده معتبر نیست.`;
    }

    if (action.analogMode === "effect") {
      if (!isLightingOutputSegment(targetSegment)) {
        return `عملیات ${indexLabel}: افکت نوری فقط برای خروجی‌های دسته روشنایی فعال است.`;
      }

      if (!action.effectConfig) {
        return `عملیات ${indexLabel}: تنظیمات افکت نوری ناقص است.`;
      }

      if (!isAnalogOutputSegment(targetSegment) && action.effectConfig.effectType === "fade") {
        return `عملیات ${indexLabel}: افکت فید فقط برای خروجی PWM آنالوگ قابل استفاده است.`;
      }
    }

    if (
      isAnalogOutputSegment(targetSegment) &&
      (action.analogMode === "step" || action.analogMode === "power")
    ) {
      const analogStepError = validateAnalogStepOrPowerAction(action, indexLabel, targetSegment);

      if (analogStepError) return analogStepError;
    } else if (
      isAnalogOutputSegment(targetSegment) &&
      hasExplicitAnalogTargetValue(action.targetValue)
    ) {
      const maxDuty = getAnalogMaxDuty(clampPwmResolution(targetSegment.pwmResolution));

      if (
        !Number.isInteger(action.targetValue) ||
        action.targetValue < 0 ||
        action.targetValue > maxDuty
      ) {
        return `عملیات ${indexLabel}: مقدار خروجی آنالوگ باید بین 0 تا ${maxDuty} باشد.`;
      }
    }

    const actionConditions = getMacroActionConditions(action);

    if (actionConditions.length > 16) {
      return `عملیات ${indexLabel}: حداکثر 16 شرط برای هر عملیات مجاز است.`;
    }

    for (let cIdx = 0; cIdx < actionConditions.length; cIdx++) {
      const condition = actionConditions[cIdx];
      if (!condition) continue;
      const condError = validateConditionEntry(
        condition,
        actionConditions.length > 1
          ? `عملیات ${indexLabel} (شرط ${cIdx + 1})`
          : `عملیات ${indexLabel}`,
        segments,
      );

      if (condError) return condError;
    }
  }

  return null;
}
