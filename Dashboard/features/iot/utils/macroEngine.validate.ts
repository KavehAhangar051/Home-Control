import type { MacroAction } from "@/features/iot/services/config/types";
import {
  clampPwmResolution,
  getAnalogMaxDuty,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
} from "@/features/iot/utils/analogOutput";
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
    return "برای دکمه سفارشی یک نام وارد کنید.";
  }

  if (actions.length === 0) {
    return "حداقل یک عملیات اضافه کنید.";
  }

  const controllableByPin = new Map<string, MacroSegmentSnapshot>();

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!isControllableMacroOutput(segment)) continue;
    const pin = segment.pin.trim();

    if (!controllableByPin.has(pin)) {
      controllableByPin.set(pin, segment);
    }
  }

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    const indexLabel = i + 1;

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
        return `عملیات ${indexLabel}: مقدار خروجی آنالوگ باید بین ۰ تا ${maxDuty} باشد.`;
      }
    }

    const actionConditions = getMacroActionConditions(action);

    for (let cIdx = 0; cIdx < actionConditions.length; cIdx++) {
      const condError = validateConditionEntry(
        actionConditions[cIdx],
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
