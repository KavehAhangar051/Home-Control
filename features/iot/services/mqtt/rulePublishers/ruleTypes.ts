/**
 * @file features/iot/services/mqtt/rulePublishers/ruleTypes.ts
 * @description Input and encoded-wire types shared by rule frame encoders.
 */

import type { Segment } from "@/features/iot/hooks/store/types";
import type { ConditionLogic, RuleGuardCondition } from "@/features/iot/services/config/types";
import type { RuleEffectConfig } from "@/features/iot/utils/outputDevice";

export interface RuleActionFrameInput {
  reqHold: number;
  targetPin: string;
  actionOn: boolean;
  actionType?: number;
  delay?: number;
  periodicIntervalSec?: number;
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  actionKind?: "segment" | "http" | "notify";
  conditions?: RuleGuardCondition[];
  conditionLogic?: ConditionLogic;
}

export type SegmentWireLookupItem = Pick<
  Segment,
  "pin" | "type" | "adcResolution" | "pwmResolution" | "analogInputSource" | "analogInterpretation"
>;

export interface EncodedRuleCondition {
  sourcePin: number;
  opCode: number;
  value: number;
  maxValue: number;
}

export interface EncodedRuleConditionList {
  metaByte: number;
  items: EncodedRuleCondition[];
}
