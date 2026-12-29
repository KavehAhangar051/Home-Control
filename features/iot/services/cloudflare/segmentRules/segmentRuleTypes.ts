/**
 * @file features/iot/services/cloudflare/segmentRules/segmentRuleTypes.ts
 * @description Legacy and raw rule input types used by segment rule normalization.
 */

import type {
  AnalogRangeAction,
  AnalogRangeProportionalAction,
  AnalogRangeRule,
  AnalogRangeTriggerMode,
  RuleAction,
  RuleActionType,
  SegmentRule,
} from "@/features/iot/hooks/store/types";

export type LegacySingleTargetRule = SegmentRule & {
  targetPin?: string | number;
  triggerState?: boolean;
  actionState?: boolean;
};

export type LegacyDualTargetRule = SegmentRule & {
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

export type RawAnalogRangeAction = Omit<AnalogRangeAction, "targetPin"> & {
  targetPin: string | number;
};

export type RawAnalogRangeProportionalAction = Omit<AnalogRangeProportionalAction, "targetPin"> & {
  targetPin: string | number;
};

export type RawAnalogRangeInput = Omit<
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

export type RawRuleActionInput = RuleAction & {
  requiredHoldTime?: number;
  actionState?: boolean;
  aval?: number;
};

/** Returns true when a rule defines at least one trigger action or enabled analog range rule. */
