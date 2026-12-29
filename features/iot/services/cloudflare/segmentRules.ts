import type {
  AnalogRangeAction,
  AnalogRangeProportionalAction,
  AnalogRangeRule,
  AnalogRangeTriggerMode,
  ConditionLogic,
  RuleAction,
  RuleActionType,
  RuleGuardCondition,
  SegmentRule,
} from "@/features/iot/hooks/store/types";
import {
  getAdcMaxValue,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS,
  MAX_ANALOG_RANGE_RULES,
  MAX_RULE_ACTIONS_PER_SIDE,
  MAX_RULE_CONDITIONS_PER_ACTION,
} from "@/features/iot/utils/analogInput";
import {
  hasExplicitAnalogTargetValue,
  MAX_ANALOG_OUTPUT_VALUE,
} from "@/features/iot/utils/analogOutput";
import { normalizeMacroHttpRequest } from "@/features/iot/utils/macroActionHelpers";
import { normalizeRuleGuardCondition } from "@/features/iot/utils/macroEngine";
import { normalizeRuleEffectConfig } from "@/features/iot/utils/outputDevice";
import { isJsonBoolean, isJsonNumber, isJsonString } from "@/lib/json";

type LegacySingleTargetRule = SegmentRule & {
  targetPin?: string | number;
  triggerState?: boolean;
  actionState?: boolean;
};

type LegacyDualTargetRule = SegmentRule & {
  targetPinHigh?: string | number;
  reqHoldHigh?: number;
  actionOnHigh?: boolean;
  actionTypeHigh?: number;
  delayHigh?: number;
  targetPinLow?: string | number;
  reqHoldLow?: number;
  actionOnLow?: boolean;
  actionTypeLow?: number;
  delayLow?: number;
};

type RawAnalogRangeAction = Omit<AnalogRangeAction, "targetPin"> & {
  targetPin: string | number;
};

type RawAnalogRangeProportionalAction = Omit<AnalogRangeProportionalAction, "targetPin"> & {
  targetPin: string | number;
};

type RawAnalogRangeInput = Omit<
  AnalogRangeRule,
  "targetPin" | "triggerMode" | "actionType" | "proportionalActions"
> & {
  targetPin?: string | number;
  triggerMode?: AnalogRangeTriggerMode | "enter" | "exit" | number;
  actionType?: RuleActionType | number;
  actionState?: boolean;
  delay?: number;
  actionOn?: boolean;
  aval?: number;
  onEnterActions?: RawAnalogRangeAction[];
  onExitActions?: RawAnalogRangeAction[];
  proportionalActions?: RawAnalogRangeProportionalAction[];
};

type RawRuleActionInput = RuleAction & {
  requiredHoldTime?: number;
  actionState?: boolean;
  aval?: number;
};

/** Returns true when a rule defines at least one trigger action or enabled analog range rule. */
export function isSegmentRuleActive(rule?: SegmentRule | null): boolean {
  if (!rule) return false;

  return (
    (rule.highActions?.length ?? 0) > 0 ||
    (rule.lowActions?.length ?? 0) > 0 ||
    Boolean(rule.analogRanges?.some((range) => range.enabled !== false))
  );
}

function normalizeTargetPin(raw: string | number | undefined): string {
  return isJsonString(raw) ? raw.trim() : raw !== undefined ? String(raw).trim() : "";
}

function normalizeAnalogTargetValue(raw: number | null | undefined): number | undefined {
  if (raw === -1) return -1;

  if (!hasExplicitAnalogTargetValue(raw)) return undefined;

  return Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, Math.round(raw)));
}

function normalizeActionDelay(raw?: number): number {
  return Number.isFinite(raw) ? Math.min(60, Math.max(0, Math.round(raw ?? 0))) : 0;
}

function normalizePeriodicSeconds(raw?: number, fallback = 1): number {
  return Number.isFinite(raw) ? Math.min(3600, Math.max(1, Math.round(raw ?? fallback))) : fallback;
}

function normalizeNotifyTone(
  raw?: "info" | "success" | "warning" | "error",
): "info" | "success" | "warning" | "error" {
  if (raw === "success" || raw === "warning" || raw === "error") return raw;

  return "info";
}

function applySharedActionMetadata(
  target: Partial<AnalogActionMetadata> & {
    actionKind?: "segment" | "http" | "notify";
    httpRequest?: RuleAction["httpRequest"];
    notifyMessage?: string;
    notifyTone?: RuleAction["notifyTone"];
    periodicIntervalSec?: number;
  },
  action: Partial<AnalogActionMetadata> & {
    actionKind?: "segment" | "http" | "notify";
    httpRequest?: RuleAction["httpRequest"];
    notifyMessage?: string;
    notifyTone?: RuleAction["notifyTone"];
    periodicIntervalSec?: number;
    actionType?: number;
  },
  isAnalogTarget = false,
): void {
  if (action.analogMode !== undefined) {
    applyAnalogActionMetadata(target, action, isAnalogTarget);
  } else if (action.powerToggle === true && action.actionType === 3) {
    target.powerToggle = true;
  }

  if (action.actionKind === "http") {
    target.actionKind = "http";
    const httpRequest = normalizeMacroHttpRequest(action.httpRequest);

    if (httpRequest) target.httpRequest = httpRequest;
  } else if (action.actionKind === "notify") {
    target.actionKind = "notify";
    target.notifyMessage = isJsonString(action.notifyMessage)
      ? action.notifyMessage.trim().slice(0, 200)
      : "";
    target.notifyTone = normalizeNotifyTone(action.notifyTone);
  }

  if (action.actionType === 3) {
    target.periodicIntervalSec = normalizePeriodicSeconds(action.periodicIntervalSec, 1);
  }
}

function normalizeTriggerMode(raw: AnalogRangeTriggerMode | "enter" | "exit" | number): 0 | 1 {
  if (raw === 1 || raw === "exit") return 1;

  return 0;
}

function normalizeRuleActionType(raw?: number | string): RuleActionType {
  const value = Number(raw);

  if (value === 1 || value === 2 || value === 3) return value;

  return 0;
}

type AnalogActionMetadata = Pick<
  RuleAction,
  "analogMode" | "stepDelta" | "stepUnit" | "powerToggle" | "effectConfig"
>;

function applyAnalogActionMetadata(
  target: Partial<AnalogActionMetadata>,
  action: Partial<AnalogActionMetadata>,
  isAnalogTarget = false,
): void {
  const mode = action.analogMode;

  if (mode === undefined) return;

  if (mode === "set") {
    target.analogMode = "set";
  } else if (mode === "step") {
    target.analogMode = "step";
    target.stepDelta = isJsonNumber(action.stepDelta) ? Math.round(action.stepDelta) : 0;
    target.stepUnit = action.stepUnit === "raw" ? "raw" : "percent";
  } else if (mode === "power") {
    target.analogMode = "power";

    if (isJsonBoolean(action.powerToggle)) {
      target.powerToggle = action.powerToggle;
    }
  } else if (mode === "effect") {
    target.analogMode = "effect";
    target.effectConfig = normalizeRuleEffectConfig(action.effectConfig, isAnalogTarget);
  }
}

function normalizeGuardConditionList(
  rawConditions: readonly RuleGuardCondition[],
): RuleGuardCondition[] {
  const limit = Math.min(rawConditions.length, MAX_RULE_CONDITIONS_PER_ACTION);
  const out: RuleGuardCondition[] = [];

  for (let i = 0; i < limit; i++) {
    const clean = normalizeRuleGuardCondition(rawConditions[i]);

    if (clean) out.push(clean);
  }

  return out;
}

function applyGuardConditions(
  target: { conditions?: RuleGuardCondition[]; conditionLogic?: ConditionLogic },
  conditions: readonly RuleGuardCondition[] | undefined,
  logic: ConditionLogic | undefined,
): void {
  if (!conditions?.length) return;

  const normalizedConditions = normalizeGuardConditionList(conditions);

  if (normalizedConditions.length === 0) return;

  target.conditions = normalizedConditions;

  if (logic === "or" && normalizedConditions.length > 1) target.conditionLogic = "or";
}

function normalizeAnalogRangeAction(action: RawAnalogRangeAction): AnalogRangeAction {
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

function normalizeAnalogRangeProportionalAction(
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

function normalizeAnalogRangeRule(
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

function normalizeRuleAction(action: RawRuleActionInput): RuleAction {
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
