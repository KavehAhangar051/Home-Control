/**
 * @file features/iot/services/cloudflare/segmentRules/segmentRuleNormalizer.ts
 * @description Normalizes segment actions and full segment rules into canonical form.
 */

import type {
  AnalogRangeRule,
  RuleAction,
  SegmentRule,
} from "@/features/iot/hooks/store/types";
import {
  MAX_ANALOG_RANGE_RULES,
  MAX_RULE_ACTIONS_PER_SIDE,
} from "@/features/iot/utils/analogInput";
import {
  isSegmentRuleActive,
  normalizeTargetPin,
  normalizeAnalogTargetValue,
  normalizePeriodicSeconds,
  applySharedActionMetadata,
  normalizeRuleActionType,
  applyGuardConditions,
} from "./segmentRuleHelpers";
import {
  normalizeAnalogRangeRule,
} from "./segmentAnalogRangeRule";
import type {
  LegacyDualTargetRule,
  LegacySingleTargetRule,
  RawRuleActionInput,
} from "./segmentRuleTypes";

export function normalizeRuleAction(action: RawRuleActionInput): RuleAction {
  const rawTargetValue = action.targetValue ?? action.aval;
  const rawHold = action.reqHold ?? action.requiredHoldTime ?? 0;
  const rawPin = action.targetPin;

  const targetPin = normalizeTargetPin(rawPin);

  const normalizedAction: RuleAction = {
    reqHold: Number.isFinite(rawHold) ? Math.round(rawHold) : 0,
    targetPin,
    actionOn: Boolean(action.actionOn ?? action.actionState),
  };

  const normalizedActionType = normalizeRuleActionType(action.actionType);

  const normalizedSource =
    action.actionType === normalizedActionType
      ? action
      : { ...action, actionType: normalizedActionType };

  applySharedActionMetadata(
    normalizedAction,
    normalizedSource,
    action.effectConfig?.effectType === "fade",
  );

  if (action.actionType !== undefined) normalizedAction.actionType = normalizedActionType;

  if (action.delay !== undefined) {
    normalizedAction.delay =
      normalizedActionType === 3 ? normalizePeriodicSeconds(action.delay, 10) : action.delay;
  }

  const targetValue = normalizeAnalogTargetValue(rawTargetValue);

  if (targetValue !== undefined) {
    normalizedAction.targetValue = targetValue;

    if (targetValue !== -1) normalizedAction.actionOn = targetValue > 0;
  }

  applyGuardConditions(normalizedAction, action.conditions, action.conditionLogic);

  return normalizedAction;
}

/**
 * Pure normalization of legacy single-target, dual-target, and V2 digital/analog-range
 * segment rules into canonical structure without mutating the input.
 */
export function normalizeSegmentRule(
  rule?: SegmentRule | LegacySingleTargetRule | LegacyDualTargetRule,
  adcResolution?: number | null,
): SegmentRule | undefined {
  if (!rule) return undefined;

  if ("targetPin" in rule) {
    const triggerState = rule.triggerState ?? true;

    const targetPin =
      rule.targetPin !== undefined && rule.targetPin !== null ? String(rule.targetPin).trim() : "";

    return {
      highActions:
        triggerState && targetPin
          ? [
              {
                reqHold: 0,
                targetPin,
                actionOn: rule.actionState ?? true,
                actionType: 0,
                delay: 0,
              },
            ]
          : [],
      lowActions:
        !triggerState && targetPin
          ? [
              {
                reqHold: 0,
                targetPin,
                actionOn: rule.actionState ?? false,
                actionType: 0,
                delay: 0,
              },
            ]
          : [],
    };
  }

  if ("targetPinHigh" in rule || "targetPinLow" in rule) {
    const highPin =
      rule.targetPinHigh !== undefined && rule.targetPinHigh !== null
        ? String(rule.targetPinHigh).trim()
        : "";

    const lowPin =
      rule.targetPinLow !== undefined && rule.targetPinLow !== null
        ? String(rule.targetPinLow).trim()
        : "";

    return {
      highActions: highPin
        ? [
            {
              reqHold: rule.reqHoldHigh ?? 0,
              targetPin: highPin,
              actionOn: rule.actionOnHigh ?? true,
              actionType: rule.actionTypeHigh ?? 0,
              delay: rule.delayHigh ?? 0,
            },
          ]
        : [],
      lowActions: lowPin
        ? [
            {
              reqHold: rule.reqHoldLow ?? 0,
              targetPin: lowPin,
              actionOn: rule.actionOnLow ?? false,
              actionType: rule.actionTypeLow ?? 0,
              delay: rule.delayLow ?? 0,
            },
          ]
        : [],
    };
  }

  const highActions: RuleAction[] = [];

  if (rule.highActions && rule.highActions.length > 0) {
    const len = Math.min(rule.highActions.length, MAX_RULE_ACTIONS_PER_SIDE);

    for (let i = 0; i < len; i++) {
      const item = rule.highActions[i];
      if (item) highActions.push(normalizeRuleAction(item));
    }
  }

  const lowActions: RuleAction[] = [];

  if (rule.lowActions && rule.lowActions.length > 0) {
    const len = Math.min(rule.lowActions.length, MAX_RULE_ACTIONS_PER_SIDE);

    for (let i = 0; i < len; i++) {
      const item = rule.lowActions[i];
      if (item) lowActions.push(normalizeRuleAction(item));
    }
  }

  let analogRanges: AnalogRangeRule[] | undefined;

  if (Array.isArray(rule.analogRanges)) {
    const len = Math.min(rule.analogRanges.length, MAX_ANALOG_RANGE_RULES);
    analogRanges = [];

    for (let i = 0; i < len; i++) {
      const item = rule.analogRanges[i];
      if (item) analogRanges.push(normalizeAnalogRangeRule(item, adcResolution));
    }
  }

  const normalizedRule: SegmentRule = {
    highActions,
    lowActions,
  };

  if (analogRanges !== undefined) {
    normalizedRule.analogRanges = analogRanges;
  }

  if (rule.active !== undefined || analogRanges !== undefined) {
    normalizedRule.active = isSegmentRuleActive(normalizedRule);
  }

  return normalizedRule;
}
