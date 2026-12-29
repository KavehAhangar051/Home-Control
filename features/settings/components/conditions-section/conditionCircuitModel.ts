import type { Segment, SegmentRule } from "@/features/iot";
import {
  analogDutyToPercent,
  clampPwmResolution,
  getHoldRepeatIntervalMs,
  hasExplicitAnalogTargetValue,
  isAnalogInputSegment,
  isAnalogOutputSegment,
  isHoldRepeatTrigger,
  isReadOnlyInputSegment,
  normalizeAnalogRangeRuleActions,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "@/features/iot";

export type ConditionStudioViewMode = "circuit" | "matrix" | "shared";
export type ConditionRuleStatusFilter = "all" | "configured" | "unconfigured" | "dirty";

export type ConditionSelection =
  | { kind: "input" }
  | { kind: "digital_group"; side: "high" | "low"; reqHold: number }
  | { kind: "digital_action"; side: "high" | "low"; actionIndex: number }
  | { kind: "analog_range"; rangeIndex: number }
  | { kind: "analog_action"; rangeIndex: number; edge: "enter" | "exit"; actionIndex: number }
  | { kind: "analog_proportional"; rangeIndex: number; propIndex: number };

export interface SegmentRuleSummary {
  isAnalog: boolean;
  hasRules: boolean;
  highCount: number;
  lowCount: number;
  rangeCount: number;
  enterActionCount: number;
  exitActionCount: number;
  proportionalCount: number;
  guardCount: number;
  totalOutputs: number;
  requiresWorker: boolean;
  targetPins: string[];
  hasHttpTarget: boolean;
}

export interface CircuitSimulationInput {
  enabled: boolean;
  digitalEdge: "high" | "low";
  holdPattern: number;
  analogDisplayValue: number;
  guardsPass: boolean;
}

export interface SimulatedOutputResult {
  key: string;
  nodeId: string;
  title: string;
  targetPin: string;
  summary: string;
  active: boolean;
  proportionalText?: string;
}

export interface CircuitSimulationResult {
  activeNodeIds: Set<string>;
  activeEdgeIds: Set<string>;
  activeRangeIndices: Set<number>;
  outputs: SimulatedOutputResult[];
}

export interface GlobalMatrixEdge {
  id: string;
  inputSegmentId: string;
  targetKey: string;
  label: string;
  count: number;
  requiresWorker: boolean;
  isAnalog: boolean;
}

export interface GlobalMatrixOutputNode {
  key: string;
  pin: string;
  title: string;
  isHttp: boolean;
  isAnalog: boolean;
  incomingCount: number;
}

export interface GlobalConnectionsMatrix {
  outputs: GlobalMatrixOutputNode[];
  edges: GlobalMatrixEdge[];
}

export function normalizeSegmentRuleForCompare(rule?: SegmentRule | null): SegmentRule {
  return {
    highActions: rule?.highActions ?? [],
    lowActions: rule?.lowActions ?? [],
    analogRanges: rule?.analogRanges ?? [],
  };
}

export function areSegmentRulesEqual(a?: SegmentRule | null, b?: SegmentRule | null): boolean {
  const normA = normalizeSegmentRuleForCompare(a);
  const normB = normalizeSegmentRuleForCompare(b);
  return JSON.stringify(normA) === JSON.stringify(normB);
}

export function formatTriggerPatternLabel(reqHold: number, isDigitalSensor = false): string {
  if (isDigitalSensor) return "تغییر وضعیت (فوری)";
  if (reqHold === RULE_TRIGGER_DOUBLE_CLICK) return "دو کلیک";
  if (isHoldRepeatTrigger(reqHold)) {
    return `تکرار هر ${getHoldRepeatIntervalMs(reqHold)}ms`;
  }
  if (reqHold === 3) return "نگه‌داشتن 3 ثانیه";
  if (reqHold === 5) return "نگه‌داشتن 5 ثانیه";
  if (reqHold === 10) return "نگه‌داشتن 10 ثانیه";
  return "تک‌کلیک (لحظه‌ای)";
}

export function formatActionTimingLabel(
  actionType?: number,
  delay?: number,
  periodicIntervalSec?: number,
): string | null {
  if (actionType === 1) return `تأخیر ${Math.max(1, delay || 1)} ثانیه`;
  if (actionType === 2) return `به‌مدت ${Math.max(1, delay || 1)} ثانیه`;
  if (actionType === 3) {
    const interval = Math.max(1, periodicIntervalSec || 1);
    const total = Math.max(interval, delay || 10);
    return `هر ${interval} ثانیه · ${total} ثانیه`;
  }
  return null;
}

export function formatOutputActionSummary(
  action: {
    targetPin: string;
    actionOn?: boolean;
    actionState?: boolean;
    targetValue?: number | null;
    analogMode?: "set" | "step" | "power" | "effect";
    stepDelta?: number;
    stepUnit?: "percent" | "raw";
    powerToggle?: boolean;
    effectConfig?: { effectType?: string; intervalMs?: number };
    actionKind?: "segment" | "http" | "notify";
    httpRequest?: { method?: string; url?: string };
    notifyMessage?: string;
  },
  targetSegment: Segment | undefined,
  pinsPwmResolution: Record<string, number>,
): string {
  if (action.actionKind === "notify") {
    const msg = action.notifyMessage?.trim();
    return msg ? `اعلان: ${msg.slice(0, 32)}` : "اعلان در داشبورد (متن تنظیم نشده)";
  }

  if (action.actionKind === "http") {
    const method = action.httpRequest?.method ?? "GET";
    const url = action.httpRequest?.url?.trim();
    if (!url) return `درخواست ${method} (نشانی تنظیم نشده)`;
    try {
      const parsed = new URL(url);
      return `${method} ${parsed.hostname}`;
    } catch {
      return `${method} ${url.slice(0, 24)}`;
    }
  }

  const isOn = action.actionOn ?? action.actionState ?? true;
  if (targetSegment && isAnalogOutputSegment(targetSegment)) {
    if (action.analogMode === "power") {
      return action.powerToggle ? "تغییر وضعیت توان" : isOn ? "روشن کردن" : "خاموش کردن";
    }
    if (action.analogMode === "step") {
      const delta = action.stepDelta ?? 10;
      const sign = delta >= 0 ? `+${delta}` : `${delta}`;
      return `تغییر گام ${sign}${action.stepUnit === "percent" ? "%" : ""}`;
    }
    if (action.analogMode === "effect") {
      return `افکت ${action.effectConfig?.effectType ?? "نوری"}`;
    }
    if (hasExplicitAnalogTargetValue(action.targetValue)) {
      const res = clampPwmResolution(
        pinsPwmResolution[targetSegment.pin] ?? targetSegment.pwmResolution,
      );
      const pct = analogDutyToPercent(action.targetValue, res);
      return `تنظیم روی ${pct}%`;
    }
  }

  return isOn ? "روشن (HIGH)" : "خاموش (LOW)";
}

export function summarizeSegmentRule(segment: Segment, rule?: SegmentRule): SegmentRuleSummary {
  const isAnalog = isAnalogInputSegment(segment);
  const targetPinSet = new Set<string>();
  let hasHttpTarget = false;
  let requiresWorker = false;
  let guardCount = 0;

  if (isAnalog) {
    const ranges = (rule?.analogRanges ?? []).map(normalizeAnalogRangeRuleActions);
    let enterActionCount = 0;
    let exitActionCount = 0;
    let proportionalCount = 0;

    for (const range of ranges) {
      const enabledGuards = (range.conditions ?? []).filter((c) => c.enabled !== false);
      guardCount += enabledGuards.length;
      if (range.enabled !== false && enabledGuards.some((c) => c.parameter === "time_range")) {
        requiresWorker = true;
      }

      for (const act of range.onEnterActions) {
        enterActionCount += 1;
        if (act.actionKind === "http") {
          hasHttpTarget = true;
          if (range.enabled !== false) requiresWorker = true;
        } else if (act.actionKind !== "notify" && act.targetPin.trim()) {
          targetPinSet.add(act.targetPin.trim());
        }
      }

      for (const act of range.onExitActions) {
        exitActionCount += 1;
        if (act.actionKind === "http") {
          hasHttpTarget = true;
          if (range.enabled !== false) requiresWorker = true;
        } else if (act.actionKind !== "notify" && act.targetPin.trim()) {
          targetPinSet.add(act.targetPin.trim());
        }
      }

      for (const prop of range.proportionalActions ?? []) {
        proportionalCount += 1;
        if (prop.targetPin.trim()) {
          targetPinSet.add(prop.targetPin.trim());
        }
      }
    }

    const totalOutputs = enterActionCount + exitActionCount + proportionalCount;
    return {
      isAnalog: true,
      hasRules: ranges.length > 0,
      highCount: 0,
      lowCount: 0,
      rangeCount: ranges.length,
      enterActionCount,
      exitActionCount,
      proportionalCount,
      guardCount,
      totalOutputs,
      requiresWorker,
      targetPins: [...targetPinSet],
      hasHttpTarget,
    };
  }

  const highActions = rule?.highActions ?? [];
  const lowActions = rule?.lowActions ?? [];
  const allActions = [...highActions, ...lowActions];

  for (const act of allActions) {
    const enabledGuards = (act.conditions ?? []).filter((c) => c.enabled !== false);
    guardCount += enabledGuards.length;
    if (enabledGuards.some((c) => c.parameter === "time_range")) {
      requiresWorker = true;
    }
    if (act.actionKind === "http") {
      hasHttpTarget = true;
      requiresWorker = true;
    } else if (act.actionKind !== "notify" && act.targetPin.trim()) {
      targetPinSet.add(act.targetPin.trim());
    }
  }

  return {
    isAnalog: false,
    hasRules: allActions.length > 0,
    highCount: highActions.length,
    lowCount: lowActions.length,
    rangeCount: 0,
    enterActionCount: 0,
    exitActionCount: 0,
    proportionalCount: 0,
    guardCount,
    totalOutputs: allActions.length,
    requiresWorker,
    targetPins: [...targetPinSet],
    hasHttpTarget,
  };
}

export function buildGlobalConnectionsMatrix(
  inputSegments: readonly Segment[],
  allSegments: readonly Segment[],
  draftRules: Record<string, SegmentRule>,
): GlobalConnectionsMatrix {
  const outputMap = new Map<string, GlobalMatrixOutputNode>();

  for (const seg of allSegments) {
    if (seg.type === "placeholder" || isReadOnlyInputSegment(seg)) continue;
    const pin = seg.pin.trim();
    if (!pin) continue;
    const key = `pin:${pin}`;
    if (!outputMap.has(key)) {
      outputMap.set(key, {
        key,
        pin,
        title: seg.title,
        isHttp: false,
        isAnalog: isAnalogOutputSegment(seg),
        incomingCount: 0,
      });
    }
  }

  const edges: GlobalMatrixEdge[] = [];

  for (const inputSeg of inputSegments) {
    const effectiveRule = draftRules[inputSeg.id] ?? inputSeg.rule;
    const summary = summarizeSegmentRule(inputSeg, effectiveRule);
    if (!summary.hasRules) continue;

    const countByTarget = new Map<string, { count: number; requiresWorker: boolean }>();
    const addTarget = (targetKey: string, reqWorker: boolean) => {
      const prev = countByTarget.get(targetKey);
      if (prev) {
        prev.count += 1;
        prev.requiresWorker = prev.requiresWorker || reqWorker;
      } else {
        countByTarget.set(targetKey, { count: 1, requiresWorker: reqWorker });
      }
    };

    if (summary.isAnalog) {
      for (const rawRange of effectiveRule?.analogRanges ?? []) {
        const range = normalizeAnalogRangeRuleActions(rawRange);
        const rangeWorker =
          range.conditions?.some((c) => c.enabled !== false && c.parameter === "time_range") ??
          false;
        for (const act of [...range.onEnterActions, ...range.onExitActions]) {
          if (act.actionKind === "http") {
            addTarget("http", true);
          } else if (act.targetPin.trim()) {
            addTarget(`pin:${act.targetPin.trim()}`, rangeWorker);
          }
        }
        for (const prop of range.proportionalActions ?? []) {
          if (prop.targetPin.trim()) {
            addTarget(`pin:${prop.targetPin.trim()}`, rangeWorker);
          }
        }
      }
    } else {
      for (const act of [
        ...(effectiveRule?.highActions ?? []),
        ...(effectiveRule?.lowActions ?? []),
      ]) {
        const actWorker =
          act.actionKind === "http" ||
          (act.conditions?.some((c) => c.enabled !== false && c.parameter === "time_range") ??
            false);
        if (act.actionKind === "http") {
          addTarget("http", true);
        } else if (act.targetPin.trim()) {
          addTarget(`pin:${act.targetPin.trim()}`, actWorker);
        }
      }
    }

    for (const [targetKey, info] of countByTarget.entries()) {
      if (targetKey === "http" && !outputMap.has("http")) {
        outputMap.set("http", {
          key: "http",
          pin: "HTTP",
          title: "درخواست وب / Webhook",
          isHttp: true,
          isAnalog: false,
          incomingCount: 0,
        });
      } else if (!outputMap.has(targetKey)) {
        const pin = targetKey.replace(/^pin:/, "");
        outputMap.set(targetKey, {
          key: targetKey,
          pin,
          title: `GPIO ${pin}`,
          isHttp: false,
          isAnalog: false,
          incomingCount: 0,
        });
      }

      const outNode = outputMap.get(targetKey);
      if (outNode) outNode.incomingCount += 1;

      edges.push({
        id: `${inputSeg.id}->${targetKey}`,
        inputSegmentId: inputSeg.id,
        targetKey,
        label: info.count > 1 ? `${info.count} شرط برد` : "1 شرط برد",
        count: info.count,
        requiresWorker: info.requiresWorker,
        isAnalog: summary.isAnalog,
      });
    }
  }

  return {
    outputs: [...outputMap.values()],
    edges,
  };
}
