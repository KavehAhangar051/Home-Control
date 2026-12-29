/**
 * @file features/iot/services/cloudflare/segmentRules/segmentRuleHelpers.ts
 * @description Active-rule check and shared action/guard normalization helpers.
 */

import type {
  AnalogRangeTriggerMode,
  ConditionLogic,
  RuleAction,
  RuleActionType,
  RuleGuardCondition,
  SegmentRule,
} from "@/features/iot/hooks/store/types";
import {
  MAX_RULE_CONDITIONS_PER_ACTION,
} from "@/features/iot/utils/analogInput";
import {
  hasExplicitAnalogTargetValue,
  MAX_ANALOG_OUTPUT_VALUE,
} from "@/features/iot/utils/analogOutput";
import {
  normalizeMacroHttpRequest,
} from "@/features/iot/utils/macroActionHelpers";
import {
  normalizeRuleGuardCondition,
} from "@/features/iot/utils/macroEngine";
import {
  normalizeRuleEffectConfig,
} from "@/features/iot/utils/outputDevice";
import {
  isJsonBoolean,
  isJsonNumber,
  isJsonString,
} from "@/lib/json";

export function isSegmentRuleActive(rule?: SegmentRule | null): boolean {
  if (!rule) return false;

  return (
    (rule.highActions?.length ?? 0) > 0 ||
    (rule.lowActions?.length ?? 0) > 0 ||
    Boolean(rule.analogRanges?.some((range) => range.enabled !== false))
  );
}

export function normalizeTargetPin(raw: string | number | undefined): string {
  return isJsonString(raw) ? raw.trim() : raw !== undefined ? String(raw).trim() : "";
}

export function normalizeAnalogTargetValue(raw: number | null | undefined): number | undefined {
  if (raw === -1) return -1;

  if (!hasExplicitAnalogTargetValue(raw)) return undefined;

  return Math.min(MAX_ANALOG_OUTPUT_VALUE, Math.max(0, Math.round(raw)));
}

export function normalizeActionDelay(raw?: number): number {
  return Number.isFinite(raw) ? Math.min(60, Math.max(0, Math.round(raw ?? 0))) : 0;
}

export function normalizePeriodicSeconds(raw?: number, fallback = 1): number {
  return Number.isFinite(raw) ? Math.min(3600, Math.max(1, Math.round(raw ?? fallback))) : fallback;
}

export function normalizeNotifyTone(
  raw?: "info" | "success" | "warning" | "error",
): "info" | "success" | "warning" | "error" {
  if (raw === "success" || raw === "warning" || raw === "error") return raw;

  return "info";
}

export function applySharedActionMetadata(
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

export function normalizeTriggerMode(raw: AnalogRangeTriggerMode | "enter" | "exit" | number): 0 | 1 {
  if (raw === 1 || raw === "exit") return 1;

  return 0;
}

export function normalizeRuleActionType(raw?: number | string): RuleActionType {
  const value = Number(raw);

  if (value === 1 || value === 2 || value === 3) return value;

  return 0;
}

type AnalogActionMetadata = Pick<
  RuleAction,
  "analogMode" | "stepDelta" | "stepUnit" | "powerToggle" | "effectConfig"
>;

export function applyAnalogActionMetadata(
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

export function normalizeGuardConditionList(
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

export function applyGuardConditions(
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
