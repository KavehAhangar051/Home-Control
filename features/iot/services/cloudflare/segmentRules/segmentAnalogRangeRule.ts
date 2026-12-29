/**
 * @file features/iot/services/cloudflare/segmentRules/segmentAnalogRangeRule.ts
 * @description Normalizes analog range rules, actions and proportional mappings.
 */

import type {
  AnalogRangeAction,
  AnalogRangeProportionalAction,
  AnalogRangeRule,
} from "@/features/iot/hooks/store/types";
import {
  getAdcMaxValue,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS,
} from "@/features/iot/utils/analogInput";
import {
  hasExplicitAnalogTargetValue,
  MAX_ANALOG_OUTPUT_VALUE,
} from "@/features/iot/utils/analogOutput";
import {
  normalizeTargetPin,
  normalizeAnalogTargetValue,
  normalizeActionDelay,
  normalizePeriodicSeconds,
  applySharedActionMetadata,
  normalizeTriggerMode,
  normalizeRuleActionType,
  applyGuardConditions,
} from "./segmentRuleHelpers";
import type {
  RawAnalogRangeAction,
  RawAnalogRangeInput,
  RawAnalogRangeProportionalAction,
} from "./segmentRuleTypes";

export function normalizeAnalogRangeAction(action: RawAnalogRangeAction): AnalogRangeAction {
  const targetValue = normalizeAnalogTargetValue(action.targetValue) ?? null;
  const targetPin = normalizeTargetPin(action.targetPin);

  const normalizedActionType = normalizeRuleActionType(action.actionType);

  const normalized: AnalogRangeAction = {
    targetPin,
    actionState: hasExplicitAnalogTargetValue(targetValue)
      ? targetValue > 0
      : Boolean(action.actionState),
    targetValue,
    actionType: normalizedActionType,
    delay:
      normalizedActionType === 3
        ? normalizePeriodicSeconds(action.delay, 10)
        : normalizeActionDelay(action.delay),
  };

  applySharedActionMetadata(normalized, action, action.effectConfig?.effectType === "fade");

  if (action.id !== undefined) {
    normalized.id = action.id;
  }

  return normalized;
}

export function normalizeAnalogRangeProportionalAction(
  prop: RawAnalogRangeProportionalAction,
): AnalogRangeProportionalAction {
  const unit = prop.unit === "raw" ? "raw" : "percent";
  const maxBound = unit === "raw" ? MAX_ANALOG_OUTPUT_VALUE : 100;
  const rawMin = Number.isFinite(prop.outMin) ? Math.round(prop.outMin) : 0;
  const rawMax = Number.isFinite(prop.outMax) ? Math.round(prop.outMax) : maxBound;

  const normalized: AnalogRangeProportionalAction = {
    targetPin: normalizeTargetPin(prop.targetPin),
    outMin: Math.min(maxBound, Math.max(0, rawMin)),
    outMax: Math.min(maxBound, Math.max(0, rawMax)),
    unit,
  };

  if (prop.id !== undefined) {
    normalized.id = prop.id;
  }

  return normalized;
}

export function normalizeAnalogRangeRule(
  raw: RawAnalogRangeInput,
  adcResolution?: number | null,
): AnalogRangeRule {
  const maxAdcValue = getAdcMaxValue(adcResolution);

  const rawMin = Number.isFinite(raw.minValue)
    ? Math.min(maxAdcValue, Math.max(0, Math.round(raw.minValue)))
    : 0;

  const rawMax = Number.isFinite(raw.maxValue)
    ? Math.min(maxAdcValue, Math.max(0, Math.round(raw.maxValue)))
    : maxAdcValue;

  const minValue = Math.min(rawMin, rawMax);
  const maxValue = Math.max(rawMin, rawMax);
  const maxHysteresis = maxAdcValue >> 1;

  const hysteresis = Number.isFinite(raw.hysteresis)
    ? Math.min(maxHysteresis, Math.max(0, Math.round(raw.hysteresis)))
    : 0;

  const rawTargetValue = raw.targetValue ?? raw.aval;
  const targetValue = normalizeAnalogTargetValue(rawTargetValue);

  const actionState = hasExplicitAnalogTargetValue(rawTargetValue)
    ? rawTargetValue > 0
    : Boolean(raw.actionState ?? raw.actionOn);

  const delay = normalizeActionDelay(raw.delay);
  const targetPin = normalizeTargetPin(raw.targetPin);

  const normalizedRange: AnalogRangeRule = {
    minValue,
    maxValue,
    hysteresis,
    triggerMode: normalizeTriggerMode(raw.triggerMode ?? 0),
    targetPin,
    actionState,
    actionType: normalizeRuleActionType(raw.actionType),
    delay,
    enabled: raw.enabled !== false,
  };

  if (raw.triggerOnBoot === true) {
    normalizedRange.triggerOnBoot = true;
  }

  applySharedActionMetadata(normalizedRange, raw, raw.effectConfig?.effectType === "fade");

  if (Array.isArray(raw.onEnterActions)) {
    const enterLen = Math.min(raw.onEnterActions.length, MAX_ANALOG_RANGE_ACTIONS_PER_EDGE);
    const enterActions: AnalogRangeAction[] = [];

    for (let i = 0; i < enterLen; i++) {
      const item = raw.onEnterActions[i];
      if (item) enterActions.push(normalizeAnalogRangeAction(item));
    }

    normalizedRange.onEnterActions = enterActions;
  }

  if (Array.isArray(raw.onExitActions)) {
    const exitLen = Math.min(raw.onExitActions.length, MAX_ANALOG_RANGE_ACTIONS_PER_EDGE);
    const exitActions: AnalogRangeAction[] = [];

    for (let i = 0; i < exitLen; i++) {
      const item = raw.onExitActions[i];
      if (item) exitActions.push(normalizeAnalogRangeAction(item));
    }

    normalizedRange.onExitActions = exitActions;
  }

  if (Array.isArray(raw.proportionalActions)) {
    const propLen = Math.min(raw.proportionalActions.length, MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS);
    const proportionalActions: AnalogRangeProportionalAction[] = [];

    for (let i = 0; i < propLen; i++) {
      const item = raw.proportionalActions[i];
      if (item) proportionalActions.push(normalizeAnalogRangeProportionalAction(item));
    }

    normalizedRange.proportionalActions = proportionalActions;
  }

  if (targetValue !== undefined) {
    normalizedRange.targetValue = targetValue;
  }

  applyGuardConditions(normalizedRange, raw.conditions, raw.conditionLogic);

  return normalizedRange;
}
