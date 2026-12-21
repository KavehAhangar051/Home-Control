import type {
  AnalogRangeAction,
  AnalogRangeProportionalAction,
  ConditionLogic,
  RuleAction,
  Segment,
  SegmentRule,
} from "@/features/iot";
import {
  analogDutyToPercent,
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  clampPwmResolution,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  getHoldRepeatIntervalMs,
  hasExplicitAnalogTargetValue,
  isAnalogInputSegment,
  isAnalogOutputSegment,
  isDigitalSensorInput,
  isHoldRepeatTrigger,
  isReadOnlyInputSegment,
  normalizeAnalogInputInterpretation,
  normalizeAnalogRangeRuleActions,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "@/features/iot";

export type ConditionStudioViewMode = "circuit" | "matrix" | "overview";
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

export interface CircuitPort {
  id: string;
  label: string;
  offsetY: number;
  tone?: "accent" | "success" | "warning" | "danger" | "neutral";
}

export type CircuitNodeKind =
  | "input"
  | "digital_trigger"
  | "analog_range"
  | "logic_guard"
  | "timing_fx"
  | "output_action";

export interface CircuitNode {
  id: string;
  kind: CircuitNodeKind;
  column: 0 | 1 | 2 | 3;
  x: number;
  y: number;
  width: number;
  height: number;
  blockCode: string;
  title: string;
  subtitle: string;
  badge?: string;
  tone: "accent" | "success" | "warning" | "danger" | "neutral";
  enabled: boolean;
  selection: ConditionSelection;
  inPorts: CircuitPort[];
  outPorts: CircuitPort[];
  meta?: {
    side?: "high" | "low";
    reqHold?: number;
    rangeIndex?: number;
    edge?: "enter" | "exit";
    actionIndex?: number;
    propIndex?: number;
    conditionLogic?: ConditionLogic;
    guardCount?: number;
    minDisplay?: string;
    maxDisplay?: string;
    hysteresisDisplay?: string;
    minPct?: number;
    maxPct?: number;
    targetPin?: string;
    isHttp?: boolean;
    isProportional?: boolean;
    timingLabel?: string;
    effectLabel?: string;
  };
}

export type CircuitEdgeKind =
  | "high"
  | "low"
  | "enter"
  | "exit"
  | "proportional"
  | "guard"
  | "timing";

export interface CircuitEdge {
  id: string;
  sourceNodeId: string;
  sourcePortId: string;
  targetNodeId: string;
  targetPortId: string;
  kind: CircuitEdgeKind;
  label?: string;
  selection: ConditionSelection;
}

export interface ConditionCircuitGraph {
  nodes: CircuitNode[];
  edges: CircuitEdge[];
  bounds: { width: number; height: number };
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
  if (reqHold === RULE_TRIGGER_DOUBLE_CLICK) return "دابل‌کلیک";
  if (isHoldRepeatTrigger(reqHold)) {
    return `تکرار هر ${getHoldRepeatIntervalMs(reqHold)}ms`;
  }
  if (reqHold === 3) return "نگه‌داشتن ۳ ثانیه";
  if (reqHold === 5) return "نگه‌داشتن ۵ ثانیه";
  if (reqHold === 10) return "نگه‌داشتن ۱۰ ثانیه";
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

function getOutputDisplayCode(
  actionKind: "segment" | "http" | "notify" | undefined,
  targetPin: string,
  allOutputs: readonly Segment[],
): string {
  if (actionKind === "notify") return "TOAST";
  if (actionKind === "http") return "HTTP";
  const idx = allOutputs.findIndex((s) => s.pin.trim() === targetPin.trim());
  return idx >= 0 ? `Q${idx + 1}` : targetPin ? `GPIO ${targetPin}` : "Q?";
}

function getTargetOutputSegment(
  targetPin: string,
  allSegments: readonly Segment[],
): Segment | undefined {
  const clean = targetPin.trim();
  if (!clean) return undefined;
  return allSegments.find(
    (s) => s.type !== "placeholder" && !isReadOnlyInputSegment(s) && s.pin.trim() === clean,
  );
}

export function buildConditionCircuitGraph(
  segment: Segment,
  rule: SegmentRule,
  allSegments: readonly Segment[],
  pinsPwmResolution: Record<string, number>,
): ConditionCircuitGraph {
  const isAnalog = isAnalogInputSegment(segment);
  const isSensor = !isAnalog && isDigitalSensorInput(segment.type, segment.digitalInputSource);
  const allOutputs = allSegments.filter(
    (s) => s.type !== "placeholder" && !isReadOnlyInputSegment(s) && s.pin.trim().length > 0,
  );

  const nodes: CircuitNode[] = [];
  const edges: CircuitEdge[] = [];

  const COL_X = { 0: 24, 1: 274, 2: 552, 3: 792 } as const;
  const ROW_GAP = 14;

  if (isAnalog) {
    const resolution = clampAdcResolution(pinsPwmResolution[segment.pin] ?? segment.adcResolution);
    const maxAdc = getAdcMaxValue(resolution);
    const interpretation = normalizeAnalogInputInterpretation(
      segment.analogInterpretation,
      segment.analogInputSource ?? "sensor",
      resolution,
    );
    const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
    const toDisplay = (raw: number) =>
      analogInputRawToDisplayValue(raw, interpretation, resolution);
    const fmt = (val: number) =>
      displayRange.precision > 0 ? val.toFixed(displayRange.precision) : String(Math.round(val));

    const ranges = (rule.analogRanges ?? []).map(normalizeAnalogRangeRuleActions);

    let cursorY = 36;
    const rangeOutPorts: CircuitPort[] = [];

    ranges.forEach((rawRange, rangeIdx) => {
      const range = normalizeAnalogRangeRuleActions(rawRange);
      const dispA = toDisplay(range.minValue);
      const dispB = toDisplay(range.maxValue);
      const dispMin = Math.min(dispA, dispB);
      const dispMax = Math.max(dispA, dispB);
      const dispSpan = Math.max(0.0001, displayRange.max - displayRange.min);
      const minPct = Math.max(0, Math.min(100, ((dispMin - displayRange.min) / dispSpan) * 100));
      const maxPct = Math.max(0, Math.min(100, ((dispMax - displayRange.min) / dispSpan) * 100));
      const dir = toDisplay(maxAdc) >= toDisplay(0) ? 1 : -1;
      const dispHyst = Math.abs(
        toDisplay(clampAdcValue(range.minValue + dir * range.hysteresis, resolution)) - dispA,
      );

      const enabled = range.enabled !== false;
      const enabledGuards = (range.conditions ?? []).filter((c) => c.enabled !== false);
      const hasGuards = enabledGuards.length > 0;
      const tone = range.gaugeTone ?? "success";

      const rangeNodeId = `range-${rangeIdx}`;
      const portId = `in-range-${rangeIdx}`;
      rangeOutPorts.push({
        id: `out-range-${rangeIdx}`,
        label: `B${rangeIdx + 1}`,
        offsetY: 50 + rangeIdx * 24,
        tone,
      });

      const rangeOutputsStartY = cursorY;

      interface PendingAnalogChild {
        key: string;
        kind: "enter" | "exit" | "proportional";
        actionIndex?: number;
        propIndex?: number;
        action?: AnalogRangeAction;
        prop?: AnalogRangeProportionalAction;
      }

      const children: PendingAnalogChild[] = [
        ...range.onEnterActions.map((action, actionIndex) => ({
          key: `enter-${actionIndex}`,
          kind: "enter" as const,
          actionIndex,
          action,
        })),
        ...range.onExitActions.map((action, actionIndex) => ({
          key: `exit-${actionIndex}`,
          kind: "exit" as const,
          actionIndex,
          action,
        })),
        ...(range.proportionalActions ?? []).map((prop, propIndex) => ({
          key: `prop-${propIndex}`,
          kind: "proportional" as const,
          propIndex,
          prop,
        })),
      ];

      const guardNodeId = `guard-range-${rangeIdx}`;
      const childRowHeights = children.map((child) => (child.kind === "proportional" ? 86 : 82));
      const totalChildrenHeight =
        children.length > 0
          ? childRowHeights.reduce((sum, h) => sum + h, 0) + (children.length - 1) * ROW_GAP
          : 112;

      const rangeHeight = Math.max(114, Math.min(148, totalChildrenHeight));
      const rangeY =
        rangeOutputsStartY + Math.max(0, Math.round((totalChildrenHeight - rangeHeight) / 2));

      nodes.push({
        id: rangeNodeId,
        kind: "analog_range",
        column: 1,
        x: COL_X[1],
        y: rangeY,
        width: 242,
        height: rangeHeight,
        blockCode: `B${String(rangeIdx + 1).padStart(2, "0")} · CMP`,
        title: `بازه ${rangeIdx + 1} (${fmt(dispMin)} تا ${fmt(dispMax)} ${displayRange.unit})`,
        subtitle: `هیسترزیس: ±${fmt(dispHyst)} ${displayRange.unit}`,
        badge: enabled ? undefined : "غیرفعال",
        tone,
        enabled,
        selection: { kind: "analog_range", rangeIndex: rangeIdx },
        inPorts: [{ id: portId, label: "AI", offsetY: Math.round(rangeHeight / 2), tone }],
        outPorts: [
          { id: "out-enter", label: "ورود", offsetY: 36, tone: "success" },
          { id: "out-exit", label: "خروج", offsetY: Math.round(rangeHeight / 2), tone: "warning" },
          { id: "out-prop", label: "تناسب", offsetY: rangeHeight - 28, tone: "accent" },
        ],
        meta: {
          rangeIndex: rangeIdx,
          minDisplay: fmt(dispMin),
          maxDisplay: fmt(dispMax),
          hysteresisDisplay: fmt(dispHyst),
          minPct,
          maxPct,
          guardCount: enabledGuards.length,
          conditionLogic: range.conditionLogic ?? "and",
        },
      });

      edges.push({
        id: `e-ai-${rangeIdx}`,
        sourceNodeId: "input-root",
        sourcePortId: `out-range-${rangeIdx}`,
        targetNodeId: rangeNodeId,
        targetPortId: portId,
        kind: "enter",
        selection: { kind: "analog_range", rangeIndex: rangeIdx },
      });

      if (hasGuards) {
        const guardHeight = 84;
        const guardY =
          rangeOutputsStartY + Math.max(0, Math.round((totalChildrenHeight - guardHeight) / 2));
        nodes.push({
          id: guardNodeId,
          kind: "logic_guard",
          column: 2,
          x: COL_X[2],
          y: guardY,
          width: 205,
          height: guardHeight,
          blockCode: range.conditionLogic === "or" ? "B·OR" : "B·AND",
          title: range.conditionLogic === "or" ? "گیت منطقی OR" : "گیت منطقی AND",
          subtitle: `${enabledGuards.length} پیش‌شرط فعال`,
          tone: "accent",
          enabled,
          selection: { kind: "analog_range", rangeIndex: rangeIdx },
          inPorts: [{ id: "in-cmp", label: "IN", offsetY: Math.round(guardHeight / 2) }],
          outPorts: [{ id: "out-pass", label: "Q", offsetY: Math.round(guardHeight / 2) }],
          meta: {
            rangeIndex: rangeIdx,
            guardCount: enabledGuards.length,
            conditionLogic: range.conditionLogic ?? "and",
          },
        });

        edges.push({
          id: `e-cmp-guard-${rangeIdx}`,
          sourceNodeId: rangeNodeId,
          sourcePortId: "out-enter",
          targetNodeId: guardNodeId,
          targetPortId: "in-cmp",
          kind: "guard",
          selection: { kind: "analog_range", rangeIndex: rangeIdx },
        });
      }

      let childY = rangeOutputsStartY;
      children.forEach((child, idx) => {
        const h = childRowHeights[idx];

        if (child.kind === "proportional" && child.prop) {
          const prop = child.prop;
          const propIdx = child.propIndex ?? 0;
          const targetSeg = getTargetOutputSegment(prop.targetPin, allSegments);
          const outCode = getOutputDisplayCode("segment", prop.targetPin, allOutputs);
          const unitSuffix = prop.unit === "raw" ? " خام" : "%";
          const outNodeId = `out-range-${rangeIdx}-prop-${propIdx}`;

          nodes.push({
            id: outNodeId,
            kind: "output_action",
            column: 3,
            x: COL_X[3],
            y: childY,
            width: 255,
            height: h,
            blockCode: `${outCode} · PWM`,
            title: targetSeg?.title || (prop.targetPin ? `GPIO ${prop.targetPin}` : "خروجی PWM"),
            subtitle: `تناسبی ${prop.outMin}${unitSuffix} ← ${prop.outMax}${unitSuffix}`,
            tone: "accent",
            enabled,
            selection: {
              kind: "analog_proportional",
              rangeIndex: rangeIdx,
              propIndex: propIdx,
            },
            inPorts: [{ id: "in", label: "PWM", offsetY: Math.round(h / 2), tone: "accent" }],
            outPorts: [],
            meta: {
              rangeIndex: rangeIdx,
              propIndex: propIdx,
              targetPin: prop.targetPin,
              isProportional: true,
            },
          });

          edges.push({
            id: `e-prop-${rangeIdx}-${propIdx}`,
            sourceNodeId: hasGuards ? guardNodeId : rangeNodeId,
            sourcePortId: hasGuards ? "out-pass" : "out-prop",
            targetNodeId: outNodeId,
            targetPortId: "in",
            kind: "proportional",
            label: "تناسب",
            selection: {
              kind: "analog_proportional",
              rangeIndex: rangeIdx,
              propIndex: propIdx,
            },
          });
        } else if (child.action) {
          const act = child.action;
          const edgeKind = child.kind === "exit" ? "exit" : "enter";
          const actionIdx = child.actionIndex ?? 0;
          const targetSeg = getTargetOutputSegment(act.targetPin, allSegments);
          const outCode = getOutputDisplayCode(act.actionKind, act.targetPin, allOutputs);
          const timing = formatActionTimingLabel(
            act.actionType,
            act.delay,
            act.periodicIntervalSec,
          );
          const summary = formatOutputActionSummary(act, targetSeg, pinsPwmResolution);
          const outNodeId = `out-range-${rangeIdx}-${edgeKind}-${actionIdx}`;

          let sourceForOutNode = hasGuards ? guardNodeId : rangeNodeId;
          let sourcePortForOut = hasGuards
            ? "out-pass"
            : edgeKind === "enter"
              ? "out-enter"
              : "out-exit";

          if (timing && !hasGuards) {
            const timerNodeId = `timer-range-${rangeIdx}-${edgeKind}-${actionIdx}`;
            nodes.push({
              id: timerNodeId,
              kind: "timing_fx",
              column: 2,
              x: COL_X[2],
              y: childY + 6,
              width: 195,
              height: 68,
              blockCode:
                act.actionType === 1 ? "T·ON" : act.actionType === 3 ? "T·LOOP" : "T·PULSE",
              title: timing,
              subtitle:
                act.actionType === 1
                  ? "تأخیر پیش از اجرا"
                  : act.actionType === 3
                    ? "تکرار دوره‌ای روی میکرو"
                    : "اجرای موقت زمان‌دار",
              tone: "warning",
              enabled,
              selection: {
                kind: "analog_action",
                rangeIndex: rangeIdx,
                edge: edgeKind,
                actionIndex: actionIdx,
              },
              inPorts: [{ id: "in", label: "TRG", offsetY: 34 }],
              outPorts: [{ id: "out", label: "Q", offsetY: 34 }],
              meta: {
                rangeIndex: rangeIdx,
                edge: edgeKind,
                actionIndex: actionIdx,
                timingLabel: timing,
              },
            });

            edges.push({
              id: `e-r-t-${rangeIdx}-${edgeKind}-${actionIdx}`,
              sourceNodeId: rangeNodeId,
              sourcePortId: edgeKind === "enter" ? "out-enter" : "out-exit",
              targetNodeId: timerNodeId,
              targetPortId: "in",
              kind: edgeKind,
              label: edgeKind === "enter" ? "ورود" : "خروج",
              selection: {
                kind: "analog_action",
                rangeIndex: rangeIdx,
                edge: edgeKind,
                actionIndex: actionIdx,
              },
            });

            sourceForOutNode = timerNodeId;
            sourcePortForOut = "out";
          }

          nodes.push({
            id: outNodeId,
            kind: "output_action",
            column: 3,
            x: COL_X[3],
            y: childY,
            width: 255,
            height: h,
            blockCode: `${outCode} · ${edgeKind === "enter" ? "ورود" : "خروج"}`,
            title:
              act.actionKind === "http"
                ? "درخواست وب (HTTP)"
                : targetSeg?.title ||
                  (act.targetPin ? `GPIO ${act.targetPin}` : "خروجی انتخاب‌نشده"),
            subtitle: timing && hasGuards ? `${summary} (${timing})` : summary,
            tone: edgeKind === "enter" ? "success" : "warning",
            enabled,
            selection: {
              kind: "analog_action",
              rangeIndex: rangeIdx,
              edge: edgeKind,
              actionIndex: actionIdx,
            },
            inPorts: [
              {
                id: "in",
                label: edgeKind === "enter" ? "ON" : "OFF",
                offsetY: Math.round(h / 2),
                tone: edgeKind === "enter" ? "success" : "warning",
              },
            ],
            outPorts: [],
            meta: {
              rangeIndex: rangeIdx,
              edge: edgeKind,
              actionIndex: actionIdx,
              targetPin: act.targetPin,
              isHttp: act.actionKind === "http",
              timingLabel: timing ?? undefined,
            },
          });

          edges.push({
            id: `e-out-${rangeIdx}-${edgeKind}-${actionIdx}`,
            sourceNodeId: sourceForOutNode,
            sourcePortId: sourcePortForOut,
            targetNodeId: outNodeId,
            targetPortId: "in",
            kind: edgeKind,
            label:
              sourceForOutNode === rangeNodeId
                ? edgeKind === "enter"
                  ? "ورود"
                  : "خروج"
                : undefined,
            selection: {
              kind: "analog_action",
              rangeIndex: rangeIdx,
              edge: edgeKind,
              actionIndex: actionIdx,
            },
          });
        }

        childY += h + ROW_GAP;
      });

      cursorY = Math.max(cursorY + rangeHeight + 24, childY + 18);
    });

    const totalHeight = Math.max(320, cursorY + 24);
    const inputHeight = Math.max(132, 68 + rangeOutPorts.length * 24);
    const inputY = Math.max(36, Math.round((totalHeight - inputHeight) / 2) - 10);

    nodes.unshift({
      id: "input-root",
      kind: "input",
      column: 0,
      x: COL_X[0],
      y: inputY,
      width: 215,
      height: inputHeight,
      blockCode: `AI · GPIO ${segment.pin}`,
      title: segment.title,
      subtitle: `${displayRange.min}..${displayRange.max} ${displayRange.unit}`,
      tone: "accent",
      enabled: true,
      selection: { kind: "input" },
      inPorts: [],
      outPorts:
        rangeOutPorts.length > 0
          ? rangeOutPorts
          : [{ id: "out-empty", label: "B1", offsetY: Math.round(inputHeight / 2) }],
    });

    const hasMiddleCol = nodes.some((n) => n.column === 2);
    if (!hasMiddleCol) {
      for (const n of nodes) {
        if (n.column === 3) {
          n.x = COL_X[2];
        }
      }
    }

    const maxRight = nodes.reduce((max, n) => Math.max(max, n.x + n.width), 300);
    const maxBottom = nodes.reduce((max, n) => Math.max(max, n.y + n.height), 260);

    return {
      nodes,
      edges,
      bounds: { width: maxRight + 24, height: Math.max(totalHeight, maxBottom + 24) },
    };
  }

  // Digital Input Circuit Layout
  const highActions = rule.highActions ?? [];
  const lowActions = rule.lowActions ?? [];

  type BucketKey = string;
  interface DigitalBucket {
    key: BucketKey;
    side: "high" | "low";
    reqHold: number;
    actions: Array<{ action: RuleAction; actionIndex: number }>;
  }

  const bucketMap = new Map<BucketKey, DigitalBucket>();
  const appendToBucket = (side: "high" | "low", action: RuleAction, actionIndex: number) => {
    const hold = isSensor ? 0 : action.reqHold;
    const key = `${side}:${hold}`;
    const existing = bucketMap.get(key);
    if (existing) {
      existing.actions.push({ action, actionIndex });
    } else {
      bucketMap.set(key, {
        key,
        side,
        reqHold: hold,
        actions: [{ action, actionIndex }],
      });
    }
  };

  highActions.forEach((act, idx) => {
    appendToBucket("high", act, idx);
  });
  lowActions.forEach((act, idx) => {
    appendToBucket("low", act, idx);
  });

  const buckets = [...bucketMap.values()];
  const inputOutPorts: CircuitPort[] = [];
  let cursorY = 36;

  buckets.forEach((bucket, bucketIdx) => {
    const isHigh = bucket.side === "high";
    const tone = isHigh ? "success" : "warning";
    const triggerNodeId = `trg-${bucket.key}`;
    const rowHeight = 82;
    const totalActionsHeight =
      bucket.actions.length * rowHeight + Math.max(0, bucket.actions.length - 1) * ROW_GAP;
    const triggerHeight = 86;
    const triggerY = cursorY + Math.max(0, Math.round((totalActionsHeight - triggerHeight) / 2));

    inputOutPorts.push({
      id: `out-${bucket.key}`,
      label: isHigh ? "H" : "L",
      offsetY: 48 + bucketIdx * 24,
      tone,
    });

    nodes.push({
      id: triggerNodeId,
      kind: "digital_trigger",
      column: 1,
      x: COL_X[1],
      y: triggerY,
      width: 235,
      height: triggerHeight,
      blockCode: `${isHigh ? "HI" : "LO"} · ${formatTriggerPatternLabel(bucket.reqHold, isSensor)}`,
      title: isHigh ? "هنگام فعال شدن (HIGH)" : "هنگام غیرفعال شدن (LOW)",
      subtitle: `${bucket.actions.length} خروجی متصل`,
      tone,
      enabled: true,
      selection: { kind: "digital_group", side: bucket.side, reqHold: bucket.reqHold },
      inPorts: [{ id: "in", label: "DI", offsetY: Math.round(triggerHeight / 2), tone }],
      outPorts: [{ id: "out", label: "Q", offsetY: Math.round(triggerHeight / 2), tone }],
      meta: {
        side: bucket.side,
        reqHold: bucket.reqHold,
      },
    });

    edges.push({
      id: `e-di-${bucket.key}`,
      sourceNodeId: "input-root",
      sourcePortId: `out-${bucket.key}`,
      targetNodeId: triggerNodeId,
      targetPortId: "in",
      kind: isHigh ? "high" : "low",
      selection: { kind: "digital_group", side: bucket.side, reqHold: bucket.reqHold },
    });

    let actionY = cursorY;
    bucket.actions.forEach(({ action, actionIndex }) => {
      const targetSeg = getTargetOutputSegment(action.targetPin, allSegments);
      const outCode = getOutputDisplayCode(action.actionKind, action.targetPin, allOutputs);
      const enabledGuards = (action.conditions ?? []).filter((c) => c.enabled !== false);
      const hasGuards = enabledGuards.length > 0;
      const timing = formatActionTimingLabel(
        action.actionType,
        action.delay,
        action.periodicIntervalSec,
      );
      const summary = formatOutputActionSummary(action, targetSeg, pinsPwmResolution);

      const outNodeId = `out-${bucket.side}-${actionIndex}`;
      let sourceId = triggerNodeId;
      let sourcePort = "out";

      if (hasGuards || timing) {
        const midNodeId = `mid-${bucket.side}-${actionIndex}`;
        const isGuard = hasGuards;
        nodes.push({
          id: midNodeId,
          kind: isGuard ? "logic_guard" : "timing_fx",
          column: 2,
          x: COL_X[2],
          y: actionY + 7,
          width: 202,
          height: 68,
          blockCode: isGuard
            ? action.conditionLogic === "or"
              ? "B·OR"
              : "B·AND"
            : action.actionType === 1
              ? "T·ON"
              : action.actionType === 3
                ? "T·LOOP"
                : "T·PULSE",
          title: isGuard
            ? `${action.conditionLogic === "or" ? "گیت OR" : "گیت AND"} (${enabledGuards.length} شرط)`
            : timing || "زمان‌بند",
          subtitle:
            isGuard && timing
              ? timing
              : isGuard
                ? "بررسی شرط کمکی پیش از خروجی"
                : "اجرای زمان‌دار خروجی",
          tone: isGuard ? "accent" : "warning",
          enabled: true,
          selection: { kind: "digital_action", side: bucket.side, actionIndex },
          inPorts: [{ id: "in", label: "IN", offsetY: 34 }],
          outPorts: [{ id: "out", label: "Q", offsetY: 34 }],
          meta: {
            side: bucket.side,
            actionIndex,
            guardCount: enabledGuards.length,
            conditionLogic: action.conditionLogic ?? "and",
            timingLabel: timing ?? undefined,
          },
        });

        edges.push({
          id: `e-trg-mid-${bucket.side}-${actionIndex}`,
          sourceNodeId: triggerNodeId,
          sourcePortId: "out",
          targetNodeId: midNodeId,
          targetPortId: "in",
          kind: isGuard ? "guard" : "timing",
          selection: { kind: "digital_action", side: bucket.side, actionIndex },
        });

        sourceId = midNodeId;
        sourcePort = "out";
      }

      nodes.push({
        id: outNodeId,
        kind: "output_action",
        column: 3,
        x: COL_X[3],
        y: actionY,
        width: 255,
        height: rowHeight,
        blockCode: outCode,
        title:
          action.actionKind === "http"
            ? "درخواست وب (HTTP)"
            : targetSeg?.title ||
              (action.targetPin ? `GPIO ${action.targetPin}` : "خروجی انتخاب‌نشده"),
        subtitle: summary,
        tone,
        enabled: true,
        selection: { kind: "digital_action", side: bucket.side, actionIndex },
        inPorts: [{ id: "in", label: "IN", offsetY: Math.round(rowHeight / 2), tone }],
        outPorts: [],
        meta: {
          side: bucket.side,
          actionIndex,
          targetPin: action.targetPin,
          isHttp: action.actionKind === "http",
          timingLabel: timing ?? undefined,
        },
      });

      edges.push({
        id: `e-mid-out-${bucket.side}-${actionIndex}`,
        sourceNodeId: sourceId,
        sourcePortId: sourcePort,
        targetNodeId: outNodeId,
        targetPortId: "in",
        kind: isHigh ? "high" : "low",
        selection: { kind: "digital_action", side: bucket.side, actionIndex },
      });

      actionY += rowHeight + ROW_GAP;
    });

    cursorY = Math.max(cursorY + triggerHeight + 22, actionY + 18);
  });

  const totalHeight = Math.max(300, cursorY + 24);
  const inputHeight = Math.max(120, 64 + inputOutPorts.length * 24);
  const inputY = Math.max(36, Math.round((totalHeight - inputHeight) / 2) - 10);

  nodes.unshift({
    id: "input-root",
    kind: "input",
    column: 0,
    x: COL_X[0],
    y: inputY,
    width: 215,
    height: inputHeight,
    blockCode: `DI · GPIO ${segment.pin}`,
    title: segment.title,
    subtitle: isSensor ? "سنسور دیجیتال دوحالته" : "کلید / شستی دیجیتال",
    tone: "accent",
    enabled: true,
    selection: { kind: "input" },
    inPorts: [],
    outPorts:
      inputOutPorts.length > 0
        ? inputOutPorts
        : [{ id: "out-empty", label: "Q", offsetY: Math.round(inputHeight / 2) }],
  });

  const hasMiddleCol = nodes.some((n) => n.column === 2);
  if (!hasMiddleCol) {
    for (const n of nodes) {
      if (n.column === 3) {
        n.x = COL_X[2];
      }
    }
  }

  const maxRight = nodes.reduce((max, n) => Math.max(max, n.x + n.width), 300);
  const maxBottom = nodes.reduce((max, n) => Math.max(max, n.y + n.height), 260);

  return {
    nodes,
    edges,
    bounds: { width: maxRight + 24, height: Math.max(totalHeight, maxBottom + 24) },
  };
}

export function evaluateCircuitSimulation(
  segment: Segment,
  rule: SegmentRule,
  graph: ConditionCircuitGraph,
  sim: CircuitSimulationInput,
  allSegments: readonly Segment[],
  pinsPwmResolution: Record<string, number>,
): CircuitSimulationResult {
  const activeNodeIds = new Set<string>();
  const activeEdgeIds = new Set<string>();
  const activeRangeIndices = new Set<number>();
  const outputs: SimulatedOutputResult[] = [];

  if (!sim.enabled) {
    return { activeNodeIds, activeEdgeIds, activeRangeIndices, outputs };
  }

  activeNodeIds.add("input-root");
  const isAnalog = isAnalogInputSegment(segment);
  const isSensor = !isAnalog && isDigitalSensorInput(segment.type, segment.digitalInputSource);

  if (isAnalog) {
    const resolution = clampAdcResolution(pinsPwmResolution[segment.pin] ?? segment.adcResolution);
    const interpretation = normalizeAnalogInputInterpretation(
      segment.analogInterpretation,
      segment.analogInputSource ?? "sensor",
      resolution,
    );
    const toDisplay = (raw: number) =>
      analogInputRawToDisplayValue(raw, interpretation, resolution);
    const ranges = (rule.analogRanges ?? []).map(normalizeAnalogRangeRuleActions);

    ranges.forEach((range, rangeIdx) => {
      if (range.enabled === false) return;
      const d1 = toDisplay(range.minValue);
      const d2 = toDisplay(range.maxValue);
      const minD = Math.min(d1, d2);
      const maxD = Math.max(d1, d2);
      const inRange = sim.analogDisplayValue >= minD && sim.analogDisplayValue <= maxD;
      const hasGuards = (range.conditions ?? []).some((c) => c.enabled !== false);
      const passesGuards = !hasGuards || sim.guardsPass;

      const rangeNodeId = `range-${rangeIdx}`;
      const guardNodeId = `guard-range-${rangeIdx}`;

      if (inRange) {
        activeRangeIndices.add(rangeIdx);
        activeNodeIds.add(rangeNodeId);
        activeEdgeIds.add(`e-ai-${rangeIdx}`);
        if (hasGuards) {
          activeEdgeIds.add(`e-cmp-guard-${rangeIdx}`);
          if (passesGuards) activeNodeIds.add(guardNodeId);
        }
      }

      const span = Math.max(0.0001, maxD - minD);
      const ratio = inRange ? Math.max(0, Math.min(1, (sim.analogDisplayValue - minD) / span)) : 0;

      range.onEnterActions.forEach((act, actionIdx) => {
        const isActive = inRange && passesGuards;
        const outNodeId = `out-range-${rangeIdx}-enter-${actionIdx}`;
        const timerNodeId = `timer-range-${rangeIdx}-enter-${actionIdx}`;
        if (isActive) {
          activeNodeIds.add(outNodeId);
          activeNodeIds.add(timerNodeId);
          activeEdgeIds.add(`e-r-t-${rangeIdx}-enter-${actionIdx}`);
          activeEdgeIds.add(`e-out-${rangeIdx}-enter-${actionIdx}`);
        }
        const targetSeg = getTargetOutputSegment(act.targetPin, allSegments);
        outputs.push({
          key: outNodeId,
          nodeId: outNodeId,
          title:
            act.actionKind === "notify"
              ? "پیام اعلان"
              : act.actionKind === "http"
                ? "HTTP"
                : targetSeg?.title || `GPIO ${act.targetPin}`,
          targetPin: act.targetPin,
          summary: formatOutputActionSummary(act, targetSeg, pinsPwmResolution),
          active: isActive,
        });
      });

      range.onExitActions.forEach((act, actionIdx) => {
        const isActive = !inRange && passesGuards;
        const outNodeId = `out-range-${rangeIdx}-exit-${actionIdx}`;
        const timerNodeId = `timer-range-${rangeIdx}-exit-${actionIdx}`;
        if (isActive) {
          activeNodeIds.add(outNodeId);
          activeNodeIds.add(timerNodeId);
          activeEdgeIds.add(`e-r-t-${rangeIdx}-exit-${actionIdx}`);
          activeEdgeIds.add(`e-out-${rangeIdx}-exit-${actionIdx}`);
        }
        const targetSeg = getTargetOutputSegment(act.targetPin, allSegments);
        outputs.push({
          key: outNodeId,
          nodeId: outNodeId,
          title:
            act.actionKind === "notify"
              ? "پیام اعلان"
              : act.actionKind === "http"
                ? "HTTP"
                : targetSeg?.title || `GPIO ${act.targetPin}`,
          targetPin: act.targetPin,
          summary: `${formatOutputActionSummary(act, targetSeg, pinsPwmResolution)} (خروج)`,
          active: isActive,
        });
      });

      (range.proportionalActions ?? []).forEach((prop, propIdx) => {
        const isActive = inRange && passesGuards;
        const outNodeId = `out-range-${rangeIdx}-prop-${propIdx}`;
        if (isActive) {
          activeNodeIds.add(outNodeId);
          activeEdgeIds.add(`e-prop-${rangeIdx}-${propIdx}`);
        }
        const targetSeg = getTargetOutputSegment(prop.targetPin, allSegments);
        const mappedValue = prop.outMin + ratio * (prop.outMax - prop.outMin);
        const unit = prop.unit === "raw" ? "" : "%";
        outputs.push({
          key: outNodeId,
          nodeId: outNodeId,
          title: targetSeg?.title || `GPIO ${prop.targetPin}`,
          targetPin: prop.targetPin,
          summary: "خروجی تناسبی",
          proportionalText: `${Math.round(mappedValue)}${unit}`,
          active: isActive,
        });
      });
    });

    return { activeNodeIds, activeEdgeIds, activeRangeIndices, outputs };
  }

  const checkSide = (side: "high" | "low", actions: RuleAction[]) => {
    actions.forEach((act, actionIdx) => {
      const hold = isSensor ? 0 : act.reqHold;
      const edgeMatches = sim.digitalEdge === side;
      const patternMatches = isSensor ? true : hold === sim.holdPattern;
      const hasGuards = (act.conditions ?? []).some((c) => c.enabled !== false);
      const passesGuards = !hasGuards || sim.guardsPass;
      const isActive = edgeMatches && patternMatches && passesGuards;

      const triggerNodeId = `trg-${side}:${hold}`;
      const midNodeId = `mid-${side}-${actionIdx}`;
      const outNodeId = `out-${side}-${actionIdx}`;

      if (edgeMatches && patternMatches) {
        activeNodeIds.add(triggerNodeId);
        activeEdgeIds.add(`e-di-${side}:${hold}`);
        activeEdgeIds.add(`e-trg-mid-${side}-${actionIdx}`);
        if (passesGuards) {
          activeNodeIds.add(midNodeId);
          activeNodeIds.add(outNodeId);
          activeEdgeIds.add(`e-mid-out-${side}-${actionIdx}`);
        }
      }

      const targetSeg = getTargetOutputSegment(act.targetPin, allSegments);
      outputs.push({
        key: outNodeId,
        nodeId: outNodeId,
        title:
          act.actionKind === "notify"
            ? "پیام اعلان"
            : act.actionKind === "http"
              ? "HTTP"
              : targetSeg?.title || `GPIO ${act.targetPin}`,
        targetPin: act.targetPin,
        summary: formatOutputActionSummary(act, targetSeg, pinsPwmResolution),
        active: isActive,
      });
    });
  };

  checkSide("high", rule.highActions ?? []);
  checkSide("low", rule.lowActions ?? []);

  void graph;

  return { activeNodeIds, activeEdgeIds, activeRangeIndices, outputs };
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
        label: info.count > 1 ? `${info.count} قانون` : "۱ قانون",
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
