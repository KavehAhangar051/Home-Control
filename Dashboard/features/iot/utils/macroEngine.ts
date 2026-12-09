import { isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import type {
  ConditionLogic,
  Macro,
  MacroAction,
  MacroActionCondition,
  MacroAnalogOutputOperator,
  MacroConditionParameter,
  MacroNumericOperator,
  MacroValueUnit,
  RuleGuardCondition,
  SegmentConditionParameter,
  MacroHttpRequestConfig,
} from "@/features/iot/services/config/types";
import {
  adcValueToPercent,
  analogInputRawToDisplayValue,
  clampAdcResolution,
  getAnalogInputDisplayRange,
  normalizeAnalogInputInterpretation,
  MAX_INTERPRETED_ANALOG_VALUE,
  isAnalogInputSegment,
  isDigitalInputSegment,
  isReadOnlyInputSegment,
} from "@/features/iot/utils/analogInput";
import {
  analogDutyToPercent,
  clampPwmResolution,
  getAnalogMaxDuty,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  MAX_ANALOG_OUTPUT_VALUE,
} from "@/features/iot/utils/analogOutput";

import {
  isRangeOperator,
  type MacroSegmentSnapshot,
  parseClockTimeMinutes,
  validateConditionEntry,
} from "./conditionValidation";

export { isRangeOperator, type MacroSegmentSnapshot, validateConditionEntry };

export interface MacroEvaluationContext {
  segments: readonly MacroSegmentSnapshot[];
  pinsState: Readonly<Record<string, boolean>>;
  pinsAnalogValue: Readonly<Record<string, number>>;
  pinsPwmResolution?: Readonly<Record<string, number>>;
  now?: Date;
}

export interface MacroConditionEvaluationResult {
  passed: boolean;
  fallbackReason?: string;
}

export interface MacroAnalogDispatchAction {
  targetPin: string;
  targetValue: number;
  actionOn: boolean;
}

export interface MacroDigitalDispatchAction {
  targetPin: string;
  actionOn: boolean;
}

export interface MacroBlockedAction {
  action: MacroAction;
  index: number;
  message: string;
}

export {
  DEFAULT_MACRO_HTTP_TIMEOUT_MS,
  VALID_MACRO_HTTP_METHODS,
} from "@/features/iot/utils/macroActionHelpers";

import {
  normalizeExtendedMacroAction,
  normalizeMacroHttpRequest,
  resolveAnalogSegmentMacroDispatch,
  validateAnalogStepOrPowerAction,
  validateHttpMacroAction,
} from "@/features/iot/utils/macroActionHelpers";

export interface MacroHttpDispatchAction {
  index: number;
  request: MacroHttpRequestConfig;
}

export interface MacroExecutionPlan {
  digitalActions: MacroDigitalDispatchAction[];
  analogActions: MacroAnalogDispatchAction[];
  httpActions: MacroHttpDispatchAction[];
  blockedActions: MacroBlockedAction[];
  passedCount: number;
  blockedCount: number;
}

export const MACRO_CONDITION_PARAMETER_META: ReadonlyArray<{
  id: MacroConditionParameter;
  label: string;
  hint: string;
}> = [
  {
    id: "time_range",
    label: "زمان کلیک شدن دکمه",
    hint: "بررسی ساعت (و در صورت نیاز روزهای هفته) هنگام کلیک",
  },
  {
    id: "digital_input",
    label: "وضعیت ورودی دیجیتال",
    hint: "بررسی فعال یا غیرفعال بودن یک کلید/سنسور دیجیتال",
  },
  {
    id: "analog_input",
    label: "وضعیت ورودی آنالوگ (ADC)",
    hint: "مقایسه مقدار زنده سنسور آنالوگ بر حسب درصد یا عدد خام",
  },
  {
    id: "digital_output",
    label: "وضعیت خروجی دیجیتال",
    hint: "بررسی روشن یا خاموش بودن یک رله/خروجی دیجیتال",
  },
  {
    id: "analog_output",
    label: "وضعیت خروجی آنالوگ (PWM)",
    hint: "بررسی وضعیت یا میزان شدت زنده یک خروجی آنالوگ PWM",
  },
];

export const MACRO_NUMERIC_OPERATOR_LABELS: ReadonlyArray<{
  value: MacroNumericOperator;
  label: string;
}> = [
  { value: "gt", label: "بیشتر از (>)" },
  { value: "gte", label: "بیشتر یا مساوی (≥)" },
  { value: "lt", label: "کمتر از (<)" },
  { value: "lte", label: "کمتر یا مساوی (≤)" },
  { value: "eq", label: "برابر با (=)" },
  { value: "between", label: "داخل بازه (بین دو مقدار)" },
  { value: "outside", label: "خارج از بازه" },
];

export const MACRO_ANALOG_OUTPUT_OPERATOR_LABELS: ReadonlyArray<{
  value: MacroAnalogOutputOperator;
  label: string;
}> = [
  { value: "is_on", label: "روشن باشد" },
  { value: "is_off", label: "خاموش باشد" },
  ...MACRO_NUMERIC_OPERATOR_LABELS,
];

export const MACRO_WEEKDAY_OPTIONS: ReadonlyArray<{
  day: number;
  shortLabel: string;
  label: string;
}> = [
  { day: 6, shortLabel: "ش", label: "شنبه" },
  { day: 0, shortLabel: "ی", label: "یکشنبه" },
  { day: 1, shortLabel: "د", label: "دوشنبه" },
  { day: 2, shortLabel: "س", label: "سه‌شنبه" },
  { day: 3, shortLabel: "چ", label: "چهارشنبه" },
  { day: 4, shortLabel: "پ", label: "پنج‌شنبه" },
  { day: 5, shortLabel: "ج", label: "جمعه" },
];

const VALID_PARAMETERS = new Set<MacroConditionParameter>([
  "time_range",
  "digital_input",
  "analog_input",
  "digital_output",
  "analog_output",
]);

const VALID_SEGMENT_PARAMETERS = new Set<string>([
  "digital_input",
  "analog_input",
  "digital_output",
  "analog_output",
]);

const VALID_NUMERIC_OPERATORS = new Set<string>([
  "gt",
  "gte",
  "lt",
  "lte",
  "eq",
  "between",
  "outside",
]);

const VALID_ANALOG_OUTPUT_OPERATORS = new Set<MacroAnalogOutputOperator>([
  "is_on",
  "is_off",
  "gt",
  "gte",
  "lt",
  "lte",
  "eq",
  "between",
  "outside",
]);

function isSegmentConditionParameter(
  value: MacroConditionParameter | undefined,
): value is SegmentConditionParameter {
  return typeof value === "string" && VALID_SEGMENT_PARAMETERS.has(value);
}

function isMacroNumericOperator(value: string | undefined): value is MacroNumericOperator {
  return typeof value === "string" && VALID_NUMERIC_OPERATORS.has(value);
}

export function getMacroActionConditions(
  action?: Pick<MacroAction, "condition" | "conditions"> | null,
): MacroActionCondition[] {
  if (!action) return [];

  if (Array.isArray(action.conditions)) {
    return action.conditions;
  }

  return action.condition ? [action.condition] : [];
}

export function isControllableMacroOutput(segment?: MacroSegmentSnapshot | null): boolean {
  if (!segment) return false;

  if (segment.type === "placeholder" || isReadOnlyInputSegment(segment)) return false;

  return segment.pin.trim().length > 0;
}

export function isDigitalMacroOutput(segment?: MacroSegmentSnapshot | null): boolean {
  return isControllableMacroOutput(segment) && !isAnalogOutputSegment(segment);
}

function compareNumericValue(
  current: number,
  operator: MacroNumericOperator,
  primaryValue: number,
  secondaryMax?: number,
): boolean {
  switch (operator) {
    case "gt":
      return current > primaryValue;
    case "gte":
      return current >= primaryValue;
    case "lt":
      return current < primaryValue;
    case "lte":
      return current <= primaryValue;
    case "eq":
      return current === primaryValue;
    case "between": {
      const boundB = secondaryMax ?? primaryValue;
      const lo = Math.min(primaryValue, boundB);
      const hi = Math.max(primaryValue, boundB);

      return current >= lo && current <= hi;
    }

    case "outside": {
      const boundB = secondaryMax ?? primaryValue;
      const lo = Math.min(primaryValue, boundB);
      const hi = Math.max(primaryValue, boundB);

      return current < lo || current > hi;
    }
  }
}

export function createDefaultMacroCondition(
  parameter: MacroConditionParameter,
  segments: readonly MacroSegmentSnapshot[],
  previousFailureMessage = "",
): MacroActionCondition {
  const base = {
    enabled: true,
    parameter,
    failureMessage: previousFailureMessage,
  };

  switch (parameter) {
    case "time_range":
      return {
        ...base,
        startTime: "18:00",
        endTime: "06:00",
        timeMode: "inside",
        days: [],
      };
    case "digital_input": {
      const firstInput = segments.find((s) => isDigitalInputSegment(s) && s.pin.trim().length > 0);

      return {
        ...base,
        sourcePin: firstInput?.pin.trim() ?? "",
        expectedState: true,
      };
    }

    case "analog_input": {
      const firstAdc = segments.find((s) => isAnalogInputSegment(s) && s.pin.trim().length > 0);

      return {
        ...base,
        sourcePin: firstAdc?.pin.trim() ?? "",
        operator: "gt",
        unit: "percent",
        value: 50,
        maxValue: 80,
      };
    }

    case "digital_output": {
      const firstDigitalOut = segments.find((s) => isDigitalMacroOutput(s));

      return {
        ...base,
        sourcePin: firstDigitalOut?.pin.trim() ?? "",
        expectedState: true,
      };
    }

    case "analog_output": {
      const firstPwmOut = segments.find((s) => isAnalogOutputSegment(s) && s.pin.trim().length > 0);

      return {
        ...base,
        sourcePin: firstPwmOut?.pin.trim() ?? "",
        operator: "is_on",
        unit: "percent",
        value: 50,
        maxValue: 80,
      };
    }
  }
}

function findSegmentByPin(
  segments: readonly MacroSegmentSnapshot[],
  pin: string,
  segmentByPin?: Map<string, MacroSegmentSnapshot>,
): MacroSegmentSnapshot | undefined {
  if (segmentByPin !== undefined) {
    return segmentByPin.get(pin);
  }

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];

    if (seg.pin.trim() === pin) {
      return seg;
    }
  }

  return undefined;
}

function buildSegmentPinIndex(
  segments: readonly MacroSegmentSnapshot[],
): Map<string, MacroSegmentSnapshot> {
  const index = new Map<string, MacroSegmentSnapshot>();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const pin = seg.pin.trim();

    if (pin.length > 0 && !index.has(pin)) {
      index.set(pin, seg);
    }
  }

  return index;
}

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
function evaluateMacroConditionList(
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

export function evaluateMacroExecution(
  macro: Macro,
  context: MacroEvaluationContext,
): MacroExecutionPlan {
  const segmentByPin = buildSegmentPinIndex(context.segments);

  const resolvedByPin = new Map<
    string,
    | { kind: "digital"; targetPin: string; actionOn: boolean }
    | { kind: "analog"; targetPin: string; targetValue: number; actionOn: boolean }
  >();

  const blockedActions: MacroBlockedAction[] = [];
  const httpActions: MacroHttpDispatchAction[] = [];
  const runningAnalogByPin = new Map<string, number>();
  const runningBoolByPin = new Map<string, boolean>();
  let passedCount = 0;
  const actions = macro.actions;

  for (let i = 0; i < actions.length; i++) {
    const rawAction = actions[i];

    if (rawAction.actionKind === "http") {
      const httpCfg = normalizeMacroHttpRequest(rawAction.httpRequest);

      if (!httpCfg?.url) continue;
      const actionLabel = httpCfg.label || `${httpCfg.method} ${httpCfg.url}`;
      const conds = getMacroActionConditions(rawAction);

      if (conds.length > 0) {
        const evalResult = evaluateMacroConditionList(
          conds,
          rawAction.conditionLogic,
          context,
          actionLabel,
          segmentByPin,
        );

        if (!evalResult.passed) {
          blockedActions.push({
            action: rawAction,
            index: i,
            message: evalResult.message || `شرط اجرای درخواست «${actionLabel}» برقرار نیست.`,
          });
          continue;
        }
      }

      passedCount += 1;
      httpActions.push({ index: i, request: httpCfg });
      continue;
    }

    const rawTargetPin = rawAction.targetPin;
    const targetPin = isJsonString(rawTargetPin) ? rawTargetPin.trim() : "";

    if (!targetPin) continue;

    const targetSeg = segmentByPin.get(targetPin);
    const actionConditions = getMacroActionConditions(rawAction);

    if (actionConditions.length > 0) {
      const targetTitle = targetSeg?.title ?? `GPIO ${targetPin}`;

      const evalResult = evaluateMacroConditionList(
        actionConditions,
        rawAction.conditionLogic,
        context,
        targetTitle,
        segmentByPin,
      );

      if (!evalResult.passed) {
        blockedActions.push({
          action: rawAction,
          index: i,
          message: evalResult.message || `شرط اجرای عملیات روی «${targetTitle}» برقرار نیست.`,
        });
        continue;
      }
    }

    passedCount += 1;

    if (targetSeg && isAnalogOutputSegment(targetSeg)) {
      resolvedByPin.set(
        targetPin,
        resolveAnalogSegmentMacroDispatch(
          rawAction,
          targetPin,
          targetSeg,
          context,
          runningAnalogByPin,
          runningBoolByPin,
        ),
      );
      continue;
    }

    if (hasExplicitAnalogTargetValue(rawAction.targetValue)) {
      const clampedDuty = Math.min(
        MAX_ANALOG_OUTPUT_VALUE,
        Math.max(0, Math.round(rawAction.targetValue)),
      );

      resolvedByPin.set(targetPin, {
        kind: "analog",
        targetPin,
        targetValue: clampedDuty,
        actionOn: clampedDuty > 0,
      });
    } else {
      resolvedByPin.set(targetPin, {
        kind: "digital",
        targetPin,
        actionOn: Boolean(rawAction.actionOn),
      });
    }
  }

  const digitalActions: MacroDigitalDispatchAction[] = [];
  const analogActions: MacroAnalogDispatchAction[] = [];

  for (const item of resolvedByPin.values()) {
    if (item.kind === "analog") {
      analogActions.push({
        targetPin: item.targetPin,
        targetValue: item.targetValue,
        actionOn: item.actionOn,
      });
    } else {
      digitalActions.push({
        targetPin: item.targetPin,
        actionOn: item.actionOn,
      });
    }
  }

  return {
    digitalActions,
    analogActions,
    httpActions,
    blockedActions,
    passedCount,
    blockedCount: blockedActions.length,
  };
}

/**
 * Normalizes a persisted `MacroActionCondition` from Cloudflare or user drafts.
 */
function normalizeMacroActionCondition(
  raw?: Partial<MacroActionCondition> | null,
): MacroActionCondition | undefined {
  if (!raw) return undefined;

  const parameter: MacroConditionParameter =
    raw.parameter && VALID_PARAMETERS.has(raw.parameter) ? raw.parameter : "time_range";

  const normalized: MacroActionCondition = {
    enabled: raw.enabled !== false,
    parameter,
    failureMessage: raw.failureMessage?.trim() ?? "",
  };

  if (parameter === "time_range") {
    normalized.startTime =
      parseClockTimeMinutes(raw.startTime) !== null ? raw.startTime!.trim() : "18:00";
    normalized.endTime =
      parseClockTimeMinutes(raw.endTime) !== null ? raw.endTime!.trim() : "06:00";
    normalized.timeMode = raw.timeMode === "outside" ? "outside" : "inside";
    normalized.timeZone = raw.timeZone?.trim() || "Asia/Tehran";

    if (Array.isArray(raw.days) && raw.days.length > 0) {
      normalized.days = Array.from(
        new Set(raw.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
      );
    }

    return normalized;
  }

  normalized.sourcePin = String(raw.sourcePin ?? "").trim();

  if (parameter === "digital_input" || parameter === "digital_output") {
    normalized.expectedState = Boolean(raw.expectedState);

    return normalized;
  }

  if (parameter === "analog_input") {
    const op: MacroNumericOperator = isMacroNumericOperator(raw.operator) ? raw.operator : "gt";

    const unit: MacroValueUnit =
      raw.unit === "raw" || raw.unit === "interpreted" ? raw.unit : "percent";

    const val = isJsonNumber(raw.value) ? Math.max(0, raw.value) : 0;

    const unitMax =
      unit === "raw"
        ? MAX_ANALOG_OUTPUT_VALUE
        : unit === "interpreted"
          ? MAX_INTERPRETED_ANALOG_VALUE
          : 100;

    normalized.operator = op;
    normalized.unit = unit;
    normalized.value = Math.min(unitMax, val);

    if (isRangeOperator(op)) {
      const clampedVal = normalized.value;

      const maxVal = isJsonNumber(raw.maxValue)
        ? Math.max(0, Math.round(raw.maxValue))
        : clampedVal;

      const clampedMax = Math.min(unitMax, maxVal);

      normalized.value = Math.min(clampedVal, clampedMax);
      normalized.maxValue = Math.max(clampedVal, clampedMax);
    }

    return normalized;
  }

  // analog_output
  const op: MacroAnalogOutputOperator =
    raw.operator && VALID_ANALOG_OUTPUT_OPERATORS.has(raw.operator) ? raw.operator : "is_on";

  normalized.operator = op;

  if (op !== "is_on" && op !== "is_off") {
    const unit: MacroValueUnit = raw.unit === "raw" ? "raw" : "percent";

    const val = isJsonNumber(raw.value) ? Math.max(0, Math.round(raw.value)) : 0;

    normalized.unit = unit;
    normalized.value =
      unit === "percent" ? Math.min(100, val) : Math.min(MAX_ANALOG_OUTPUT_VALUE, val);

    if (isRangeOperator(op)) {
      const clampedVal = normalized.value;

      const maxVal = isJsonNumber(raw.maxValue)
        ? Math.max(0, Math.round(raw.maxValue))
        : clampedVal;

      const clampedMax =
        unit === "percent" ? Math.min(100, maxVal) : Math.min(MAX_ANALOG_OUTPUT_VALUE, maxVal);

      normalized.value = Math.min(clampedVal, clampedMax);
      normalized.maxValue = Math.max(clampedVal, clampedMax);
    }
  }

  return normalized;
}

/**
 * Normalizes an ESP32 hardware guard condition (`RuleGuardCondition`) at boundaries.
 */
export function normalizeRuleGuardCondition(
  raw?: Partial<RuleGuardCondition> | null,
): RuleGuardCondition | undefined {
  if (!isJsonObject(raw)) return undefined;

  const parameter: MacroConditionParameter =
    raw.parameter === "time_range"
      ? "time_range"
      : isSegmentConditionParameter(raw.parameter)
        ? raw.parameter
        : "digital_input";

  const normalized = normalizeMacroActionCondition({
    enabled: raw.enabled,
    parameter,
    sourcePin: raw.sourcePin,
    expectedState: raw.expectedState,
    operator: raw.operator,
    unit: raw.unit,
    value: raw.value,
    maxValue: raw.maxValue,
    startTime: raw.startTime,
    endTime: raw.endTime,
    timeMode: raw.timeMode,
    days: raw.days,
    timeZone: raw.timeZone,
    failureMessage: "",
  });

  if (!normalized) return undefined;
  const { failureMessage: _ignored, sourcePin, ...rest } = normalized;

  if (normalized.parameter === "time_range") {
    return { ...rest, parameter: "time_range" };
  }

  const normalizedParameter: SegmentConditionParameter = isSegmentConditionParameter(
    normalized.parameter,
  )
    ? normalized.parameter
    : "digital_input";

  return {
    ...rest,
    parameter: normalizedParameter,
    sourcePin: sourcePin ?? "",
  };
}

/**
 * Normalizes a persisted `Macro` at the Cloudflare boundary while keeping legacy
 * `{ targetPin, actionOn }` actions untouched when no analog value or condition is present.
 */
export function normalizeMacroRecord(raw: Macro): Macro {
  const normalizedActions: MacroAction[] = [];

  if (Array.isArray(raw.actions)) {
    for (let i = 0; i < raw.actions.length; i++) {
      const action = raw.actions[i];

      const normalizedExtended = normalizeExtendedMacroAction(
        action,
        normalizeMacroActionCondition,
      );

      if (normalizedExtended) {
        normalizedActions.push(normalizedExtended);
        continue;
      }

      const rawTargetValue = action.targetValue;

      const clampedTargetValue = hasExplicitAnalogTargetValue(rawTargetValue)
        ? Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, Math.round(rawTargetValue)))
        : undefined;

      const hasConditionsArray = Array.isArray(action.conditions);
      let normalizedConditions: MacroActionCondition[] | undefined;

      if (hasConditionsArray && action.conditions!.length > 0) {
        normalizedConditions = [];

        for (let c = 0; c < action.conditions!.length; c++) {
          const norm = normalizeMacroActionCondition(action.conditions![c]);

          if (norm) normalizedConditions.push(norm);
        }
      }

      const normalizedLegacyCondition =
        !hasConditionsArray && action.condition
          ? normalizeMacroActionCondition(action.condition)
          : undefined;

      const nextAction: MacroAction = {
        targetPin: String(action.targetPin ?? "").trim(),
        actionOn:
          clampedTargetValue !== undefined ? clampedTargetValue > 0 : Boolean(action.actionOn),
      };

      if (clampedTargetValue !== undefined) {
        nextAction.targetValue = clampedTargetValue;
      }

      if (normalizedConditions && normalizedConditions.length > 0) {
        nextAction.conditions = normalizedConditions;

        if (action.conditionLogic === "or" && normalizedConditions.length > 1) {
          nextAction.conditionLogic = "or";
        }
      } else if (normalizedLegacyCondition) {
        nextAction.condition = normalizedLegacyCondition;
      }

      normalizedActions.push(nextAction);
    }
  }

  const normalizedMacro: Macro = {
    id: String(raw.id ?? ""),
    title: String(raw.title ?? "").trim(),
    actions: normalizedActions,
  };

  if (raw.icon) normalizedMacro.icon = raw.icon;

  return normalizedMacro;
}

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
