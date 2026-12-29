import type { RuleEffectConfig } from "./outputDevice";
import type { MacroHttpRequestConfig } from "@/features/iot/services/config/types";

export interface AnalogRangeActionLike {
  id?: string;
  targetPin: string | number;
  actionState?: boolean;
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  actionKind?: "segment" | "http" | "notify";
  httpRequest?: MacroHttpRequestConfig;
  notifyMessage?: string;
  notifyTone?: "info" | "success" | "warning" | "error";
  actionType?: number;
  delay?: number;
  periodicIntervalSec?: number;
}

export interface AnalogRangeProportionalActionLike {
  id?: string;
  targetPin: string | number;
  outMin: number;
  outMax: number;
  unit?: "percent" | "raw";
}

export interface AnalogRangeRuleLike {
  minValue: number;
  maxValue: number;
  gaugeTone?: "accent" | "success" | "warning" | "danger" | "neutral";
  enabled?: boolean;
  triggerOnBoot?: boolean;
  onEnterActions?: AnalogRangeActionLike[];
  onExitActions?: AnalogRangeActionLike[];
  proportionalActions?: AnalogRangeProportionalActionLike[];
  triggerMode?: number | "enter" | "exit";
  targetPin?: string | number;
  actionState?: boolean;
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  actionType?: number;
  delay?: number;
}

export type AnalogRangeEdge = "enter" | "exit";

/** Read new edge-specific action arrays, falling back only for legacy saved ranges. */
export function getAnalogRangeActions(
  range: AnalogRangeRuleLike,
  edge: AnalogRangeEdge,
): AnalogRangeActionLike[] {
  const hasEdgeArrays = Array.isArray(range.onEnterActions) || Array.isArray(range.onExitActions);

  if (hasEdgeArrays) {
    return edge === "enter" ? (range.onEnterActions ?? []) : (range.onExitActions ?? []);
  }

  const legacyEdge = range.triggerMode === 1 || range.triggerMode === "exit" ? "exit" : "enter";

  const targetPin = String(range.targetPin ?? "").trim();

  if (!targetPin || legacyEdge !== edge) return [];

  return [
    {
      targetPin,
      actionState: range.actionState ?? true,
      ...(range.targetValue !== undefined ? { targetValue: range.targetValue } : {}),
      ...(range.analogMode !== undefined ? { analogMode: range.analogMode } : {}),
      ...(range.stepDelta !== undefined ? { stepDelta: range.stepDelta } : {}),
      ...(range.stepUnit !== undefined ? { stepUnit: range.stepUnit } : {}),
      ...(range.powerToggle !== undefined ? { powerToggle: range.powerToggle } : {}),
      ...(range.effectConfig !== undefined ? { effectConfig: range.effectConfig } : {}),
      actionKind: "segment",
      actionType: range.actionType ?? 0,
      delay: range.delay ?? 0,
    },
  ];
}

/** Convert a persisted legacy range into the explicit edge-action model. */
export function normalizeAnalogRangeRuleActions<T extends AnalogRangeRuleLike>(
  range: T,
): T & {
  onEnterActions: Array<Omit<AnalogRangeActionLike, "targetPin"> & { targetPin: string }>;
  onExitActions: Array<Omit<AnalogRangeActionLike, "targetPin"> & { targetPin: string }>;
} {
  const normalize = (edge: AnalogRangeEdge) =>
    getAnalogRangeActions(range, edge).map((action, index) => ({
      ...action,
      id: action.id ?? `range-${range.minValue}-${range.maxValue}-${edge}-${index}`,
      targetPin: String(action.targetPin ?? "").trim(),
    }));

  return {
    ...range,
    triggerMode: undefined,
    targetPin: undefined,
    actionState: undefined,
    targetValue: undefined,
    analogMode: undefined,
    stepDelta: undefined,
    stepUnit: undefined,
    powerToggle: undefined,
    effectConfig: undefined,
    actionType: undefined,
    delay: undefined,
    onEnterActions: normalize("enter"),
    onExitActions: normalize("exit"),
    proportionalActions: Array.isArray(range.proportionalActions)
      ? range.proportionalActions.map((prop, index) => ({
          ...prop,
          id: prop.id ?? `range-${range.minValue}-${range.maxValue}-prop-${index}`,
          targetPin: String(prop.targetPin ?? "").trim(),
          unit: prop.unit === "raw" ? ("raw" as const) : ("percent" as const),
        }))
      : [],
  };
}
