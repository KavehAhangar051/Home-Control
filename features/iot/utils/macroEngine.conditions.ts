import type {
  MacroAction,
  MacroActionCondition,
  MacroAnalogOutputOperator,
  MacroConditionParameter,
  MacroNumericOperator,
  SegmentConditionParameter,
} from "@/features/iot/services/config/types";
import {
  isAnalogInputSegment,
  isDigitalInputSegment,
  isReadOnlyInputSegment,
} from "@/features/iot/utils/analogInput";
import { isAnalogOutputSegment } from "@/features/iot/utils/analogOutput";
import type { MacroSegmentSnapshot } from "./conditionValidation";

export const VALID_PARAMETERS = new Set<MacroConditionParameter>([
  "time_range",
  "digital_input",
  "input_event",
  "analog_input",
  "digital_output",
  "analog_output",
]);

const VALID_SEGMENT_PARAMETERS = new Set<string>([
  "digital_input",
  "input_event",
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

export const VALID_ANALOG_OUTPUT_OPERATORS = new Set<MacroAnalogOutputOperator>([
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

export function isSegmentConditionParameter(
  value: MacroConditionParameter | undefined,
): value is SegmentConditionParameter {
  return typeof value === "string" && VALID_SEGMENT_PARAMETERS.has(value);
}

export function isMacroNumericOperator(value: string | undefined): value is MacroNumericOperator {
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

export function compareNumericValue(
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

    case "input_event": {
      const firstInput = segments.find((s) => isDigitalInputSegment(s) && s.pin.trim().length > 0);

      return {
        ...base,
        sourcePin: firstInput?.pin.trim() ?? "",
        expectedState: true,
        eventHoldTime: 0,
        windowSec: 5,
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

export function findSegmentByPin(
  segments: readonly MacroSegmentSnapshot[],
  pin: string,
  segmentByPin?: Map<string, MacroSegmentSnapshot>,
): MacroSegmentSnapshot | undefined {
  if (segmentByPin !== undefined) {
    return segmentByPin.get(pin);
  }

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];

    if (seg && seg.pin.trim() === pin) {
      return seg;
    }
  }

  return undefined;
}

export function buildSegmentPinIndex(
  segments: readonly MacroSegmentSnapshot[],
): Map<string, MacroSegmentSnapshot> {
  const index = new Map<string, MacroSegmentSnapshot>();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg) continue;
    const pin = seg.pin.trim();

    if (pin.length > 0 && !index.has(pin)) {
      index.set(pin, seg);
    }
  }

  return index;
}
