import type {
  Macro,
  MacroAction,
  MacroActionCondition,
  MacroAnalogOutputOperator,
  MacroConditionParameter,
  MacroNumericOperator,
  MacroValueUnit,
  RuleGuardCondition,
  SegmentConditionParameter,
} from "@/features/iot/services/config/types";
import {
  MAX_INTERPRETED_ANALOG_VALUE,
  MAX_RULE_EVENT_WINDOW_SEC,
} from "@/features/iot/utils/analogInput";
import {
  hasExplicitAnalogTargetValue,
  MAX_ANALOG_OUTPUT_VALUE,
} from "@/features/iot/utils/analogOutput";
import { normalizeExtendedMacroAction } from "@/features/iot/utils/macroActionHelpers";
import { normalizeRuleEffectConfig } from "@/features/iot/utils/outputDevice";
import { isJsonNumber, isJsonObject } from "@/lib/json";
import { isRangeOperator, parseClockTimeMinutes } from "./conditionValidation";
import {
  isMacroNumericOperator,
  isSegmentConditionParameter,
  VALID_ANALOG_OUTPUT_OPERATORS,
  VALID_PARAMETERS,
} from "./macroEngine.conditions";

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

  if (parameter === "input_event") {
    const rawHold = Number(raw.eventHoldTime ?? 0);
    const rawWindow = isJsonNumber(raw.windowSec) ? Math.round(raw.windowSec) : 5;

    normalized.expectedState = raw.expectedState !== false;
    normalized.eventHoldTime =
      rawHold === -1 || rawHold === 3 || rawHold === 5 || rawHold === 10 ? rawHold : 0;
    normalized.windowSec = Math.min(MAX_RULE_EVENT_WINDOW_SEC, Math.max(1, rawWindow));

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
    ...(raw.enabled !== undefined ? { enabled: raw.enabled } : {}),
    parameter,
    ...(raw.sourcePin !== undefined ? { sourcePin: raw.sourcePin } : {}),
    ...(raw.expectedState !== undefined ? { expectedState: raw.expectedState } : {}),
    ...(raw.eventHoldTime !== undefined ? { eventHoldTime: raw.eventHoldTime } : {}),
    ...(raw.windowSec !== undefined ? { windowSec: raw.windowSec } : {}),
    ...(raw.operator !== undefined ? { operator: raw.operator } : {}),
    ...(raw.unit !== undefined ? { unit: raw.unit } : {}),
    ...(raw.value !== undefined ? { value: raw.value } : {}),
    ...(raw.maxValue !== undefined ? { maxValue: raw.maxValue } : {}),
    ...(raw.startTime !== undefined ? { startTime: raw.startTime } : {}),
    ...(raw.endTime !== undefined ? { endTime: raw.endTime } : {}),
    ...(raw.timeMode !== undefined ? { timeMode: raw.timeMode } : {}),
    ...(raw.days !== undefined ? { days: raw.days } : {}),
    ...(raw.timeZone !== undefined ? { timeZone: raw.timeZone } : {}),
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
      if (!action) continue;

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

      if (action.actionKind === "segment") nextAction.actionKind = "segment";

      if (action.analogMode === "set") nextAction.analogMode = "set";
      // Digital Toggle is a dashboard action and must survive the Cloudflare read/normalize boundary.

      if (action.powerToggle === true) nextAction.powerToggle = true;

      const actionType =
        action.actionType === 1 || action.actionType === 2 || action.actionType === 3
          ? action.actionType
          : 0;

      if (actionType > 0) {
        nextAction.actionType = actionType;
        const rawDelay = isJsonNumber(action.delay) ? Math.round(action.delay) : 1;
        nextAction.delay = Math.min(3600, Math.max(1, rawDelay));
      }

      if (actionType === 3) {
        const rawInterval = isJsonNumber(action.periodicIntervalSec)
          ? Math.round(action.periodicIntervalSec)
          : 1;

        nextAction.periodicIntervalSec = Math.min(3600, Math.max(1, rawInterval));
        nextAction.delay = Math.max(nextAction.periodicIntervalSec, nextAction.delay ?? 10);
      }

      if (action.analogMode === "effect") {
        nextAction.analogMode = "effect";
        nextAction.actionOn = true;
        nextAction.effectConfig = normalizeRuleEffectConfig(
          action.effectConfig,
          action.effectConfig?.effectType === "fade",
        );
      }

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

  const group = raw.group?.trim() ?? "";

  if (group) normalizedMacro.group = group;

  if (raw.icon) normalizedMacro.icon = raw.icon;

  return normalizedMacro;
}
