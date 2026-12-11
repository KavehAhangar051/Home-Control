import type {
  ConditionLogic,
  MacroActionCondition,
  MacroAnalogOutputOperator,
  MacroNumericOperator,
  MacroValueUnit,
} from "@/features/iot/services/config/types";
import {
  adcValueToPercent,
  analogInputRawToDisplayValue,
  clampAdcResolution,
  getAnalogInputDisplayRange,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import { analogDutyToPercent, clampPwmResolution } from "@/features/iot/utils/analogOutput";
import { isJsonNumber, isJsonString } from "@/lib/json";
import { type MacroSegmentSnapshot, parseClockTimeMinutes } from "./conditionValidation";
import {
  compareNumericValue,
  findSegmentByPin,
  isMacroNumericOperator,
  VALID_ANALOG_OUTPUT_OPERATORS,
} from "./macroEngine.conditions";
import type { MacroConditionEvaluationResult, MacroEvaluationContext } from "./macroEngine.types";

const PASSED_CONDITION_RESULT: MacroConditionEvaluationResult = Object.freeze({ passed: true });

function evaluateMacroConditionInternal(
  condition: MacroActionCondition | undefined | null,
  context: MacroEvaluationContext,
  segmentByPin?: Map<string, MacroSegmentSnapshot>,
): MacroConditionEvaluationResult {
  if (!condition?.enabled) {
    return PASSED_CONDITION_RESULT;
  }

  switch (condition.parameter) {
    case "time_range": {
      const startMin = parseClockTimeMinutes(condition.startTime);
      const endMin = parseClockTimeMinutes(condition.endTime);

      if (startMin === null || endMin === null) {
        return { passed: false, fallbackReason: "بازه زمانی شرط معتبر نیست." };
      }

      const now = context.now ?? new Date();
      const days = condition.days;

      const dayMatches = !Array.isArray(days) || days.length === 0 || days.includes(now.getDay());

      const nowMin = now.getHours() * 60 + now.getMinutes();

      const inClockWindow =
        startMin <= endMin
          ? nowMin >= startMin && nowMin <= endMin
          : nowMin >= startMin || nowMin <= endMin;

      const isInsideSchedule = dayMatches && inClockWindow;
      const passed = condition.timeMode === "outside" ? !isInsideSchedule : isInsideSchedule;

      return passed
        ? PASSED_CONDITION_RESULT
        : {
            passed: false,
            fallbackReason: "زمان فعلی با بازه مجاز تعریف‌شده هم‌خوانی ندارد.",
          };
    }

    case "digital_input":
    case "digital_output": {
      const rawSourcePin = condition.sourcePin;
      const pin = isJsonString(rawSourcePin) ? rawSourcePin.trim() : "";

      if (!pin) {
        return { passed: false, fallbackReason: "پایه مرجع شرط انتخاب نشده است." };
      }

      const segment = findSegmentByPin(context.segments, pin, segmentByPin);

      const liveState = Object.hasOwn(context.pinsState, pin)
        ? Boolean(context.pinsState[pin])
        : Boolean(segment?.state);

      const expected = Boolean(condition.expectedState);
      const passed = liveState === expected;

      return passed
        ? PASSED_CONDITION_RESULT
        : {
            passed: false,
            fallbackReason: `وضعیت «${segment?.title ?? `GPIO ${pin}`}» با شرط تعیین‌شده مطابقت ندارد.`,
          };
    }

    case "input_event":
      return {
        passed: false,
        fallbackReason: "شرط رخداد زمانی ورودی فقط در قوانین سخت‌افزاری ESP32 ارزیابی می‌شود.",
      };

    case "analog_input": {
      const rawSourcePin = condition.sourcePin;
      const pin = isJsonString(rawSourcePin) ? rawSourcePin.trim() : "";

      if (!pin) {
        return { passed: false, fallbackReason: "سنسور آنالوگ مرجع شرط انتخاب نشده است." };
      }

      const segment = findSegmentByPin(context.segments, pin, segmentByPin);

      const resolution = clampAdcResolution(
        context.pinsPwmResolution?.[pin] ?? segment?.adcResolution,
      );

      const rawValue = Object.hasOwn(context.pinsAnalogValue, pin)
        ? context.pinsAnalogValue[pin]
        : (segment?.analogValue ?? 0);

      const unit: MacroValueUnit = condition.unit ?? "percent";
      let currentVal: number;

      if (unit === "raw") {
        currentVal = rawValue;
      } else if (unit === "interpreted") {
        const interpretedRange = getAnalogInputDisplayRange(
          normalizeAnalogInputInterpretation(
            segment?.analogInterpretation,
            segment?.analogInputSource ?? "sensor",
            segment?.adcResolution,
          ),
          segment?.adcResolution,
        );

        if (interpretedRange.unit === "ADC") {
          return {
            passed: false,
            fallbackReason: "برای شرط شدت نور یا دما، ابتدا سنسور آنالوگ را کالیبره کنید.",
          };
        }

        currentVal = analogInputRawToDisplayValue(
          rawValue,
          segment?.analogInterpretation,
          resolution,
        );
      } else {
        currentVal = adcValueToPercent(rawValue, resolution);
      }

      const op: MacroNumericOperator = isMacroNumericOperator(condition.operator)
        ? condition.operator
        : "gt";

      const primary = isJsonNumber(condition.value) ? condition.value : 0;

      const passed = compareNumericValue(currentVal, op, primary, condition.maxValue);

      return passed
        ? PASSED_CONDITION_RESULT
        : {
            passed: false,
            fallbackReason: `مقدار سنسور «${segment?.title ?? `GPIO ${pin}`}» شرط تعیین‌شده را برآورده نمی‌کند.`,
          };
    }

    case "analog_output": {
      const rawSourcePin = condition.sourcePin;
      const pin = isJsonString(rawSourcePin) ? rawSourcePin.trim() : "";

      if (!pin) {
        return { passed: false, fallbackReason: "خروجی آنالوگ مرجع شرط انتخاب نشده است." };
      }

      const segment = findSegmentByPin(context.segments, pin, segmentByPin);

      const resolution = clampPwmResolution(
        context.pinsPwmResolution?.[pin] ?? segment?.pwmResolution,
      );

      const rawDuty = Object.hasOwn(context.pinsAnalogValue, pin)
        ? context.pinsAnalogValue[pin]
        : (segment?.analogValue ?? 0);

      const isOn = Object.hasOwn(context.pinsState, pin)
        ? Boolean(context.pinsState[pin]) || rawDuty > 0
        : rawDuty > 0 || Boolean(segment?.state);

      const op: MacroAnalogOutputOperator =
        condition.operator && VALID_ANALOG_OUTPUT_OPERATORS.has(condition.operator)
          ? condition.operator
          : "is_on";

      if (op === "is_on") {
        return isOn
          ? PASSED_CONDITION_RESULT
          : {
              passed: false,
              fallbackReason: `خروجی «${segment?.title ?? `GPIO ${pin}`}» روشن نیست.`,
            };
      }

      if (op === "is_off") {
        const isOff = !isOn && rawDuty === 0;

        return isOff
          ? PASSED_CONDITION_RESULT
          : {
              passed: false,
              fallbackReason: `خروجی «${segment?.title ?? `GPIO ${pin}`}» خاموش نیست.`,
            };
      }

      const unit: MacroValueUnit = condition.unit === "raw" ? "raw" : "percent";
      const currentVal = unit === "percent" ? analogDutyToPercent(rawDuty, resolution) : rawDuty;

      const primary = isJsonNumber(condition.value) ? condition.value : 0;

      const passed = compareNumericValue(currentVal, op, primary, condition.maxValue);

      return passed
        ? PASSED_CONDITION_RESULT
        : {
            passed: false,
            fallbackReason: `شدت خروجی «${segment?.title ?? `GPIO ${pin}`}» شرط تعیین‌شده را برآورده نمی‌کند.`,
          };
    }
  }
}

/**
 * Evaluates a single dashboard-side macro action condition against live state at click time.
 */
export function evaluateMacroCondition(
  condition: MacroActionCondition | undefined | null,
  context: MacroEvaluationContext,
): MacroConditionEvaluationResult {
  return evaluateMacroConditionInternal(condition, context);
}

interface MacroConditionListResult {
  passed: boolean;
  message?: string;
}

const PASSED_CONDITION_LIST_RESULT: MacroConditionListResult = Object.freeze({
  passed: true,
});

/**
 * Evaluates every action of a clicked custom button (macro) in the dashboard,
 * splitting passing actions into digital batch (`0x08`) and explicit analog PWM (`0x0A`)
 * commands while collecting user-defined failure messages for blocked actions.
 */
export function evaluateMacroConditionList(
  conditions: readonly MacroActionCondition[],
  logic: ConditionLogic | undefined,
  context: MacroEvaluationContext,
  targetTitle: string,
  segmentByPin: Map<string, MacroSegmentSnapshot>,
): MacroConditionListResult {
  const condCount = conditions.length;

  if (condCount === 0) {
    return PASSED_CONDITION_LIST_RESULT;
  }

  let enabledCount = 0;

  if (logic === "or") {
    let firstFailureMessage: string | undefined;

    for (let i = 0; i < condCount; i++) {
      const cond = conditions[i];

      if (!cond.enabled) continue;
      enabledCount++;

      const res = evaluateMacroConditionInternal(cond, context, segmentByPin);

      if (res.passed) {
        return PASSED_CONDITION_LIST_RESULT;
      }

      if (firstFailureMessage === undefined) {
        const msg = cond.failureMessage?.trim() || res.fallbackReason;

        if (msg) firstFailureMessage = msg;
      }
    }

    if (enabledCount === 0) {
      return PASSED_CONDITION_LIST_RESULT;
    }

    return {
      passed: false,
      message: firstFailureMessage || `هیچ‌یک از شرط‌های «${targetTitle}» برقرار نیست.`,
    };
  }

  let firstFailureMessage: string | undefined;
  let extraFailureMessages: string[] | null = null;

  for (let i = 0; i < condCount; i++) {
    const cond = conditions[i];

    if (!cond.enabled) continue;
    enabledCount++;

    const res = evaluateMacroConditionInternal(cond, context, segmentByPin);

    if (!res.passed) {
      const msg = cond.failureMessage?.trim() || res.fallbackReason;

      if (msg) {
        if (firstFailureMessage === undefined) {
          firstFailureMessage = msg;
        } else if (msg !== firstFailureMessage) {
          if (extraFailureMessages === null) {
            extraFailureMessages = [firstFailureMessage, msg];
          } else if (!extraFailureMessages.includes(msg)) {
            extraFailureMessages.push(msg);
          }
        }
      }
    }
  }

  if (extraFailureMessages !== null) {
    return {
      passed: false,
      message: extraFailureMessages.join(" • "),
    };
  }

  if (firstFailureMessage !== undefined) {
    return {
      passed: false,
      message: firstFailureMessage,
    };
  }

  return PASSED_CONDITION_LIST_RESULT;
}
