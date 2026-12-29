import type {
  AnalogRangeAction,
  AnalogRangeProportionalAction,
  AnalogRangeRule,
  ConditionLogic,
  MacroHttpRequestConfig,
  RuleAction,
  RuleEffectConfig,
  RuleGuardCondition,
  Segment,
  SegmentRule,
} from "@/features/iot";
import {
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  clampPwmResolution,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  isAnalogInputSegment,
  isAnalogOutputSegment,
  isDigitalSensorInput,
  isReadOnlyInputSegment,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS,
  MAX_ANALOG_RANGE_RULES,
  MAX_RULE_ACTIONS_PER_SIDE,
  normalizeAnalogInputInterpretation,
  normalizeAnalogRangeRuleActions,
  percentToAnalogDuty,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "@/features/iot";
import {
  type CircuitSimulationInput,
  type CircuitSimulationResult,
  formatActionTimingLabel,
  formatOutputActionSummary,
  formatTriggerPatternLabel,
  type SimulatedOutputResult,
} from "./conditionCircuitModel";

export const CONDITION_PALETTE_MIME = "application/x-hc-condition-node";

export type FlowNodeKind =
  "input" | "digital_state" | "analog_range" | "timer" | "guard" | "output";

export type FlowTone = "accent" | "success" | "warning" | "danger" | "neutral";

export interface FlowPort {
  id: string;
  label: string;
  offsetY: number;
  tone?: FlowTone;
}

export interface FlowInputData {
  segmentId: string;
}

export interface FlowDigitalStateData {
  reqHold: number;
}

export interface FlowAnalogRangeData {
  minValue: number;
  maxValue: number;
  hysteresis: number;
  enabled: boolean;
  triggerOnBoot?: boolean;
  gaugeTone: FlowTone;
}

export interface FlowTimerData {
  actionType: 1 | 2 | 3;
  delay: number;
  periodicIntervalSec?: number;
}

export interface FlowGuardData {
  conditionLogic: ConditionLogic;
  conditions: RuleGuardCondition[];
}

export interface FlowOutputData {
  analogActionId?: string;
  actionKind: "segment" | "http" | "notify";
  targetPin: string;
  actionOn: boolean;
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  effectConfig?: RuleEffectConfig;
  httpRequest?: MacroHttpRequestConfig;
  notifyMessage?: string;
  notifyTone?: "info" | "success" | "warning" | "error";
  isProportional?: boolean;
  outMin?: number;
  outMax?: number;
  propUnit?: "percent" | "raw";
}

export type FlowNodeData =
  | { kind: "input"; data: FlowInputData }
  | { kind: "digital_state"; data: FlowDigitalStateData }
  | { kind: "analog_range"; data: FlowAnalogRangeData }
  | { kind: "timer"; data: FlowTimerData }
  | { kind: "guard"; data: FlowGuardData }
  | { kind: "output"; data: FlowOutputData };

export interface FlowNode {
  id: string;
  kind: FlowNodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  data: FlowNodeData["data"];
  /** Owning input segment in the shared multi-segment canvas (not persisted in a segment graph). */
  segmentId?: string;
}

export type FlowEdgeKind = "high" | "low" | "analog" | "enter" | "exit" | "proportional" | "link";

export interface FlowEdge {
  id: string;
  sourceNodeId: string;
  sourcePortId: string;
  targetNodeId: string;
  targetPortId: string;
}

export interface ConditionFlowGraph {
  nodes: FlowNode[];
  edges: FlowEdge[];
}

/**
 * Combines independent per-input graphs into one collision-free canvas graph.
 * Each source graph remains independently persisted; segmentId and namespaced
 * IDs exist only in the composed view and are stripped before editing a draft.
 */
export function composeConditionFlowGraphs(
  entries: readonly { segment: Segment; graph: ConditionFlowGraph }[],
): ConditionFlowGraph {
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  let cursorY = 36;

  for (const { segment, graph } of entries) {
    if (graph.nodes.length === 0) continue;
    const minY = Math.min(...graph.nodes.map((node) => node.y));
    const maxY = Math.max(...graph.nodes.map((node) => node.y + node.height));
    const offsetY = cursorY - minY;
    const prefix = `${segment.id}::`;

    for (const node of graph.nodes) {
      nodes.push({
        ...node,
        id: `${prefix}${node.id}`,
        segmentId: segment.id,
        y: node.y + offsetY,
      });
    }

    for (const edge of graph.edges) {
      edges.push({
        ...edge,
        id: `${prefix}${edge.id}`,
        sourceNodeId: `${prefix}${edge.sourceNodeId}`,
        targetNodeId: `${prefix}${edge.targetNodeId}`,
      });
    }

    cursorY += maxY - minY + 132;
  }

  return { nodes, edges };
}

export type FlowSelection =
  { kind: "none" } | { kind: "node"; nodeId: string } | { kind: "edge"; edgeId: string };

export type ConditionPaletteDragPayload =
  | { kind: "input"; segmentId: string }
  | { kind: "digital_state"; reqHold: number; preferredSide?: "high" | "low" }
  | { kind: "analog_range" }
  | { kind: "timer"; actionType: 1 | 2 | 3; delay: number; periodicIntervalSec?: number }
  | { kind: "guard"; conditionLogic: ConditionLogic }
  | {
      kind: "output";
      actionKind: "segment" | "http" | "notify";
      targetPin: string;
      isProportional?: boolean;
    };

export interface FlowGraphDiagnostics {
  reachableFromInputIds: Set<string>;
  completeNodeIds: Set<string>;
  unwiredNodeIds: Set<string>;
  danglingNodeIds: Set<string>;
  edgeBranchById: Map<
    string,
    {
      side?: "high" | "low";
      analogEdge?: "enter" | "exit" | "proportional";
      rangeNodeId?: string;
    }
  >;
}

let nodeSeqCounter = 0;

export function createFlowId(prefix: string): string {
  nodeSeqCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${nodeSeqCounter.toString(36)}`;
}

export function cloneFlowGraph(graph: ConditionFlowGraph): ConditionFlowGraph {
  return {
    nodes: graph.nodes.map((node) => ({
      ...node,
      data: structuredClone(node.data),
    })),
    edges: graph.edges.map((edge) => ({ ...edge })),
  };
}

export function cloneSegmentRule(rule: SegmentRule): SegmentRule {
  return {
    highActions: structuredClone(rule.highActions ?? []),
    lowActions: structuredClone(rule.lowActions ?? []),
    analogRanges: structuredClone(rule.analogRanges ?? []),
  };
}

export function getFlowNodeDimensions(
  kind: FlowNodeKind,
  isAnalogInput = false,
): {
  width: number;
  height: number;
} {
  switch (kind) {
    case "input":
      return { width: 224, height: isAnalogInput ? 118 : 138 };
    case "digital_state":
      return { width: 232, height: 108 };
    case "analog_range":
      return { width: 248, height: 174 };
    case "timer":
      return { width: 210, height: 106 };
    case "guard":
      return { width: 212, height: 104 };
    case "output":
      return { width: 248, height: 110 };
  }
}

export function getFlowNodePorts(
  node: FlowNode,
  isAnalogInput: boolean,
): { inPorts: FlowPort[]; outPorts: FlowPort[] } {
  const midY = Math.round(node.height / 2);

  switch (node.kind) {
    case "input":
      return {
        inPorts: [],
        outPorts: isAnalogInput
          ? [{ id: "out-analog", label: "سیگنال آنالوگ", offsetY: midY + 8, tone: "accent" }]
          : [
              { id: "out-high", label: "فعال (HIGH)", offsetY: 62, tone: "success" },
              { id: "out-low", label: "غیرفعال (LOW)", offsetY: 106, tone: "warning" },
            ],
      };

    case "digital_state":
      return {
        inPorts: [{ id: "in", label: "ورودی", offsetY: midY, tone: "accent" }],
        outPorts: [{ id: "out", label: "حالت", offsetY: midY, tone: "success" }],
      };

    case "analog_range": {
      const arData = node.data as FlowAnalogRangeData;
      return {
        inPorts: [{ id: "in", label: "AI", offsetY: midY, tone: "accent" }],
        outPorts: [
          {
            id: "out-enter",
            label: arData.triggerOnBoot ? "ورود / درون بازه" : "ورود",
            offsetY: 68,
            tone: "success",
          },
          { id: "out-exit", label: "خروج", offsetY: 94, tone: "warning" },
          { id: "out-prop", label: "تناسب", offsetY: 120, tone: "accent" },
        ],
      };
    }

    case "timer":
      return {
        inPorts: [{ id: "in", label: "TRG", offsetY: midY, tone: "warning" }],
        outPorts: [{ id: "out", label: "Q", offsetY: midY, tone: "warning" }],
      };

    case "guard":
      return {
        inPorts: [{ id: "in", label: "IN", offsetY: midY, tone: "accent" }],
        outPorts: [{ id: "out", label: "Q", offsetY: midY, tone: "accent" }],
      };

    case "output":
      return {
        inPorts: [{ id: "in", label: "اجرا", offsetY: midY, tone: "success" }],
        outPorts: [],
      };
  }
}

export function hydrateFlowGraphFromRule(
  segment: Segment,
  rule: SegmentRule,
  allSegments: readonly Segment[],
): ConditionFlowGraph {
  const isAnalog = isAnalogInputSegment(segment);
  const isSensor = !isAnalog && isDigitalSensorInput(segment.type, segment.digitalInputSource);
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];

  const COL_X = {
    input: 28,
    stage2: 296,
    stage3: 564,
    stage4: 816,
    stage5: 1068,
  } as const;
  const ROW_GAP = 18;

  if (isAnalog) {
    const ranges = (rule.analogRanges ?? []).map(normalizeAnalogRangeRuleActions);
    let cursorY = 36;

    ranges.forEach((rawRange, rangeIdx) => {
      const range = normalizeAnalogRangeRuleActions(rawRange);
      const rangeNodeId = `ar-${rangeIdx}`;
      const rangeDims = getFlowNodeDimensions("analog_range", true);

      const hasGuards = Boolean(range.conditions?.length);
      const guardNodeId = `guard-ar-${rangeIdx}`;
      const guardDims = getFlowNodeDimensions("guard", true);

      interface PendingChild {
        branch: "enter" | "exit" | "proportional";
        action?: AnalogRangeAction;
        prop?: AnalogRangeProportionalAction;
        idx: number;
      }

      const children: PendingChild[] = [
        ...range.onEnterActions.map((action, idx) => ({ branch: "enter" as const, action, idx })),
        ...range.onExitActions.map((action, idx) => ({ branch: "exit" as const, action, idx })),
        ...(range.proportionalActions ?? []).map((prop, idx) => ({
          branch: "proportional" as const,
          prop,
          idx,
        })),
      ];

      const outDims = getFlowNodeDimensions("output", true);
      const timerDims = getFlowNodeDimensions("timer", true);
      const rowH = Math.max(rangeDims.height, outDims.height);
      const blockTotalHeight =
        children.length > 0
          ? children.length * outDims.height + (children.length - 1) * ROW_GAP
          : rowH;

      const rangeY = cursorY + Math.max(0, Math.round((blockTotalHeight - rangeDims.height) / 2));

      nodes.push({
        id: rangeNodeId,
        kind: "analog_range",
        x: COL_X.stage2,
        y: rangeY,
        width: rangeDims.width,
        height: rangeDims.height,
        data: {
          minValue: range.minValue,
          maxValue: range.maxValue,
          hysteresis: range.hysteresis,
          enabled: range.enabled !== false,
          triggerOnBoot: range.triggerOnBoot === true,
          gaugeTone: range.gaugeTone ?? "success",
        } satisfies FlowAnalogRangeData,
      });

      edges.push({
        id: `e-in-${rangeNodeId}`,
        sourceNodeId: "input-root",
        sourcePortId: "out-analog",
        targetNodeId: rangeNodeId,
        targetPortId: "in",
      });

      let sharedGuardAdded = false;
      let childY = cursorY;

      children.forEach((child) => {
        if (child.branch === "proportional" && child.prop) {
          const prop = child.prop;
          const outNodeId = `out-ar-${rangeIdx}-prop-${child.idx}`;

          nodes.push({
            id: outNodeId,
            kind: "output",
            x: COL_X.stage4,
            y: childY,
            width: outDims.width,
            height: outDims.height,
            data: {
              actionKind: "segment",
              targetPin: prop.targetPin,
              actionOn: true,
              isProportional: true,
              ...(prop.id !== undefined ? { analogActionId: prop.id } : {}),
              outMin: prop.outMin,
              outMax: prop.outMax,
              ...(prop.unit !== undefined ? { propUnit: prop.unit } : {}),
            } satisfies FlowOutputData,
          });

          edges.push({
            id: `e-${rangeNodeId}-${outNodeId}`,
            sourceNodeId: rangeNodeId,
            sourcePortId: "out-prop",
            targetNodeId: outNodeId,
            targetPortId: "in",
          });
        } else if (child.action) {
          const act = child.action;
          const sourcePortId = child.branch === "enter" ? "out-enter" : "out-exit";
          let prevNodeId = rangeNodeId;
          let prevPortId = sourcePortId;

          // Guards are evaluated before the action timer on the device. Keep that
          // same order when reconstructing the editable graph from persisted rules.
          if (hasGuards && !sharedGuardAdded) {
            sharedGuardAdded = true;
            nodes.push({
              id: guardNodeId,
              kind: "guard",
              x: COL_X.stage3,
              y: childY + Math.round((outDims.height - guardDims.height) / 2),
              width: guardDims.width,
              height: guardDims.height,
              data: {
                conditionLogic: range.conditionLogic ?? "and",
                conditions: structuredClone(range.conditions ?? []),
              } satisfies FlowGuardData,
            });
            edges.push({
              id: `e-${prevNodeId}-${guardNodeId}`,
              sourceNodeId: prevNodeId,
              sourcePortId: prevPortId,
              targetNodeId: guardNodeId,
              targetPortId: "in",
            });
            prevNodeId = guardNodeId;
            prevPortId = "out";
          }

          if (act.actionType === 1 || act.actionType === 2 || act.actionType === 3) {
            const timerId = `timer-ar-${rangeIdx}-${child.branch}-${child.idx}`;
            nodes.push({
              id: timerId,
              kind: "timer",
              x: prevNodeId === rangeNodeId ? COL_X.stage3 : COL_X.stage4,
              y: childY + Math.round((outDims.height - timerDims.height) / 2),
              width: timerDims.width,
              height: timerDims.height,
              data: {
                actionType: act.actionType,
                delay: Math.max(1, act.delay || (act.actionType === 3 ? 10 : 1)),
                ...(act.actionType === 3
                  ? { periodicIntervalSec: Math.max(1, act.periodicIntervalSec || 1) }
                  : {}),
              } satisfies FlowTimerData,
            });
            edges.push({
              id: `e-${prevNodeId}-${timerId}`,
              sourceNodeId: prevNodeId,
              sourcePortId: prevPortId,
              targetNodeId: timerId,
              targetPortId: "in",
            });
            prevNodeId = timerId;
            prevPortId = "out";
          }

          const outNodeId = `out-ar-${rangeIdx}-${child.branch}-${child.idx}`;
          nodes.push({
            id: outNodeId,
            kind: "output",
            x: COL_X.stage5,
            y: childY,
            width: outDims.width,
            height: outDims.height,
            data: {
              ...(act.id !== undefined ? { analogActionId: act.id } : {}),
              actionKind:
                act.actionKind === "http"
                  ? "http"
                  : act.actionKind === "notify"
                    ? "notify"
                    : "segment",
              targetPin: act.targetPin,
              actionOn: act.actionState ?? true,
              ...(act.targetValue !== undefined ? { targetValue: act.targetValue } : {}),
              ...(act.analogMode !== undefined ? { analogMode: act.analogMode } : {}),
              ...(act.stepDelta !== undefined ? { stepDelta: act.stepDelta } : {}),
              ...(act.stepUnit !== undefined ? { stepUnit: act.stepUnit } : {}),
              ...(act.powerToggle !== undefined ? { powerToggle: act.powerToggle } : {}),
              ...(act.effectConfig !== undefined
                ? { effectConfig: structuredClone(act.effectConfig) }
                : {}),
              ...(act.httpRequest !== undefined
                ? { httpRequest: structuredClone(act.httpRequest) }
                : {}),
              ...(act.notifyMessage !== undefined ? { notifyMessage: act.notifyMessage } : {}),
              ...(act.notifyTone !== undefined ? { notifyTone: act.notifyTone } : {}),
            } satisfies FlowOutputData,
          });
          edges.push({
            id: `e-${prevNodeId}-${outNodeId}`,
            sourceNodeId: prevNodeId,
            sourcePortId: prevPortId,
            targetNodeId: outNodeId,
            targetPortId: "in",
          });
        }

        childY += outDims.height + ROW_GAP;
      });

      if (hasGuards && !sharedGuardAdded) {
        nodes.push({
          id: guardNodeId,
          kind: "guard",
          x: COL_X.stage3,
          y: rangeY + Math.round((rangeDims.height - guardDims.height) / 2),
          width: guardDims.width,
          height: guardDims.height,
          data: {
            conditionLogic: range.conditionLogic ?? "and",
            conditions: structuredClone(range.conditions ?? []),
          } satisfies FlowGuardData,
        });
        edges.push({
          id: `e-${rangeNodeId}-${guardNodeId}`,
          sourceNodeId: rangeNodeId,
          sourcePortId: "out-enter",
          targetNodeId: guardNodeId,
          targetPortId: "in",
        });
      }

      cursorY = Math.max(cursorY + rangeDims.height + 24, childY + 18);
    });

    const inputDims = getFlowNodeDimensions("input", true);
    const totalH = Math.max(280, cursorY);
    nodes.unshift({
      id: "input-root",
      kind: "input",
      x: COL_X.input,
      y: Math.max(36, Math.round((totalH - inputDims.height) / 2) - 10),
      width: inputDims.width,
      height: inputDims.height,
      data: { segmentId: segment.id } satisfies FlowInputData,
    });

    compactUnusedColumns(nodes);
    void allSegments;
    return { nodes, edges };
  }

  // Digital Input Hydration
  interface DigitalBucket {
    key: string;
    side: "high" | "low";
    reqHold: number;
    actions: Array<{ action: RuleAction; actionIndex: number }>;
  }
  // Keep the firmware's action order. Only adjacent actions with the same
  // trigger can share a node without reordering intervening actions.
  const buckets: DigitalBucket[] = [];
  const appendAction = (side: "high" | "low", action: RuleAction, actionIndex: number) => {
    const reqHold = isSensor ? 0 : action.reqHold;
    const previous = buckets[buckets.length - 1];
    if (previous?.side === side && previous.reqHold === reqHold) {
      previous.actions.push({ action, actionIndex });
    } else {
      buckets.push({
        key: `${side}:${reqHold}:${actionIndex}`,
        side,
        reqHold,
        actions: [{ action, actionIndex }],
      });
    }
  };

  (rule.highActions ?? []).forEach((act, idx) => {
    appendAction("high", act, idx);
  });
  (rule.lowActions ?? []).forEach((act, idx) => {
    appendAction("low", act, idx);
  });

  const dsDims = getFlowNodeDimensions("digital_state", false);
  const timerDims = getFlowNodeDimensions("timer", false);
  const guardDims = getFlowNodeDimensions("guard", false);
  const outDims = getFlowNodeDimensions("output", false);

  let cursorY = 36;
  for (const bucket of buckets) {
    const stateNodeId = `ds-${bucket.key}`;
    const totalRowsH =
      bucket.actions.length * outDims.height + Math.max(0, bucket.actions.length - 1) * ROW_GAP;
    const stateY = cursorY + Math.max(0, Math.round((totalRowsH - dsDims.height) / 2));

    nodes.push({
      id: stateNodeId,
      kind: "digital_state",
      x: COL_X.stage2,
      y: stateY,
      width: dsDims.width,
      height: dsDims.height,
      data: { reqHold: bucket.reqHold } satisfies FlowDigitalStateData,
    });

    edges.push({
      id: `e-in-${stateNodeId}`,
      sourceNodeId: "input-root",
      sourcePortId: bucket.side === "high" ? "out-high" : "out-low",
      targetNodeId: stateNodeId,
      targetPortId: "in",
    });

    let actionY = cursorY;
    bucket.actions.forEach(({ action, actionIndex }) => {
      let prevId = stateNodeId;
      let prevPort = "out";

      // A rule guard is checked before its timing action by the firmware.
      // Preserve the same execution order in the hydrated graph after reload.
      if ((action.conditions?.length ?? 0) > 0) {
        const guardId = `guard-${bucket.side}-${actionIndex}`;
        nodes.push({
          id: guardId,
          kind: "guard",
          x: COL_X.stage3,
          y: actionY + Math.round((outDims.height - guardDims.height) / 2),
          width: guardDims.width,
          height: guardDims.height,
          data: {
            conditionLogic: action.conditionLogic ?? "and",
            conditions: structuredClone(action.conditions ?? []),
          } satisfies FlowGuardData,
        });
        edges.push({
          id: `e-${prevId}-${guardId}`,
          sourceNodeId: prevId,
          sourcePortId: prevPort,
          targetNodeId: guardId,
          targetPortId: "in",
        });
        prevId = guardId;
        prevPort = "out";
      }

      if (action.actionType === 1 || action.actionType === 2 || action.actionType === 3) {
        const timerId = `timer-${bucket.side}-${actionIndex}`;
        nodes.push({
          id: timerId,
          kind: "timer",
          x: prevId === stateNodeId ? COL_X.stage3 : COL_X.stage4,
          y: actionY + Math.round((outDims.height - timerDims.height) / 2),
          width: timerDims.width,
          height: timerDims.height,
          data: {
            actionType: action.actionType,
            delay: Math.max(1, action.delay || (action.actionType === 3 ? 10 : 1)),
            ...(action.actionType === 3
              ? { periodicIntervalSec: Math.max(1, action.periodicIntervalSec || 1) }
              : {}),
          } satisfies FlowTimerData,
        });
        edges.push({
          id: `e-${prevId}-${timerId}`,
          sourceNodeId: prevId,
          sourcePortId: prevPort,
          targetNodeId: timerId,
          targetPortId: "in",
        });
        prevId = timerId;
        prevPort = "out";
      }

      const outNodeId = `out-${bucket.side}-${actionIndex}`;
      nodes.push({
        id: outNodeId,
        kind: "output",
        x: COL_X.stage5,
        y: actionY,
        width: outDims.width,
        height: outDims.height,
        data: {
          actionKind:
            action.actionKind === "http"
              ? "http"
              : action.actionKind === "notify"
                ? "notify"
                : "segment",
          targetPin: action.targetPin,
          actionOn: action.actionOn,
          ...(action.targetValue !== undefined ? { targetValue: action.targetValue } : {}),
          ...(action.analogMode !== undefined ? { analogMode: action.analogMode } : {}),
          ...(action.stepDelta !== undefined ? { stepDelta: action.stepDelta } : {}),
          ...(action.stepUnit !== undefined ? { stepUnit: action.stepUnit } : {}),
          ...(action.powerToggle !== undefined ? { powerToggle: action.powerToggle } : {}),
          ...(action.effectConfig !== undefined
            ? { effectConfig: structuredClone(action.effectConfig) }
            : {}),
          ...(action.httpRequest !== undefined
            ? { httpRequest: structuredClone(action.httpRequest) }
            : {}),
          ...(action.notifyMessage !== undefined ? { notifyMessage: action.notifyMessage } : {}),
          ...(action.notifyTone !== undefined ? { notifyTone: action.notifyTone } : {}),
        } satisfies FlowOutputData,
      });

      edges.push({
        id: `e-${prevId}-${outNodeId}`,
        sourceNodeId: prevId,
        sourcePortId: prevPort,
        targetNodeId: outNodeId,
        targetPortId: "in",
      });

      actionY += outDims.height + ROW_GAP;
    });

    cursorY = Math.max(cursorY + dsDims.height + 24, actionY + 18);
  }

  const inputDims = getFlowNodeDimensions("input", false);
  const totalH = Math.max(280, cursorY);
  nodes.unshift({
    id: "input-root",
    kind: "input",
    x: COL_X.input,
    y: Math.max(36, Math.round((totalH - inputDims.height) / 2) - 10),
    width: inputDims.width,
    height: inputDims.height,
    data: { segmentId: segment.id } satisfies FlowInputData,
  });

  compactUnusedColumns(nodes);
  return { nodes, edges };
}

function compactUnusedColumns(nodes: FlowNode[]) {
  const distinctX = [...new Set(nodes.map((n) => n.x))].sort((a, b) => a - b);
  if (distinctX.length <= 1) return;
  const colSlots = [28, 296, 564, 816, 1068];
  const xMap = new Map<number, number>();
  distinctX.forEach((origX, idx) => {
    xMap.set(origX, colSlots[idx] ?? 28 + idx * 260);
  });
  for (const node of nodes) {
    node.x = xMap.get(node.x) ?? node.x;
  }
}

export function analyzeFlowGraph(
  segment: Segment,
  graph: ConditionFlowGraph,
): FlowGraphDiagnostics {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const edgesBySource = new Map<string, FlowEdge[]>();
  for (const edge of graph.edges) {
    const list = edgesBySource.get(edge.sourceNodeId) ?? [];
    list.push(edge);
    edgesBySource.set(edge.sourceNodeId, list);
  }

  const inputNode = graph.nodes.find((n) => n.kind === "input");
  const reachableFromInputIds = new Set<string>();
  const completeNodeIds = new Set<string>();
  const edgeBranchById = new Map<
    string,
    {
      side?: "high" | "low";
      analogEdge?: "enter" | "exit" | "proportional";
      rangeNodeId?: string;
    }
  >();

  if (inputNode) {
    reachableFromInputIds.add(inputNode.id);
    const walk = (
      nodeId: string,
      pathNodes: string[],
      pathEdges: string[],
      branchCtx: {
        side?: "high" | "low";
        analogEdge?: "enter" | "exit" | "proportional";
        rangeNodeId?: string;
      },
    ) => {
      const node = nodeMap.get(nodeId);
      if (!node) return;
      const nextCtx =
        node.kind === "analog_range" ? { ...branchCtx, rangeNodeId: node.id } : branchCtx;

      if (node.kind === "output" || node.kind === "analog_range") {
        if (node.kind === "output") {
          for (const id of pathNodes) completeNodeIds.add(id);
        }
      }

      const outEdges = edgesBySource.get(nodeId) ?? [];
      for (const edge of outEdges) {
        let edgeCtx = nextCtx;
        if (node.kind === "input") {
          if (edge.sourcePortId === "out-high") edgeCtx = { ...nextCtx, side: "high" };
          else if (edge.sourcePortId === "out-low") edgeCtx = { ...nextCtx, side: "low" };
        } else if (node.kind === "analog_range") {
          if (edge.sourcePortId === "out-enter") edgeCtx = { ...nextCtx, analogEdge: "enter" };
          else if (edge.sourcePortId === "out-exit") edgeCtx = { ...nextCtx, analogEdge: "exit" };
          else if (edge.sourcePortId === "out-prop")
            edgeCtx = { ...nextCtx, analogEdge: "proportional" };
        }

        edgeBranchById.set(edge.id, edgeCtx);
        if (!pathNodes.includes(edge.targetNodeId)) {
          reachableFromInputIds.add(edge.targetNodeId);
          walk(
            edge.targetNodeId,
            [...pathNodes, edge.targetNodeId],
            [...pathEdges, edge.id],
            edgeCtx,
          );
        }
      }
    };

    walk(inputNode.id, [inputNode.id], [], {});
    if (completeNodeIds.size > 0) completeNodeIds.add(inputNode.id);
  }

  const unwiredNodeIds = new Set<string>();
  const danglingNodeIds = new Set<string>();
  for (const node of graph.nodes) {
    if (node.kind === "input") continue;
    if (!reachableFromInputIds.has(node.id)) {
      unwiredNodeIds.add(node.id);
    } else if (!completeNodeIds.has(node.id)) {
      danglingNodeIds.add(node.id);
    }
  }

  void segment;
  return {
    reachableFromInputIds,
    completeNodeIds,
    unwiredNodeIds,
    danglingNodeIds,
    edgeBranchById,
  };
}

export function canConnectFlowPorts(
  graph: ConditionFlowGraph,
  segment: Segment,
  sourceNodeId: string,
  sourcePortId: string,
  targetNodeId: string,
  targetPortId: string,
  allSegments: readonly Segment[] = [],
): { ok: boolean; reason?: string } {
  if (sourceNodeId === targetNodeId) {
    return { ok: false, reason: "یک گره را نمی‌توان به خودش وصل کرد." };
  }

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const sourceNode = nodeMap.get(sourceNodeId);
  const targetNode = nodeMap.get(targetNodeId);
  if (!sourceNode || !targetNode) {
    return { ok: false, reason: "گره مبدا یا مقصد پیدا نشد." };
  }

  if (targetNode.kind === "input") {
    return { ok: false, reason: "گره ورودی پایه در ابتدای مدار قرار دارد." };
  }

  const duplicate = graph.edges.some(
    (e) =>
      e.sourceNodeId === sourceNodeId &&
      e.sourcePortId === sourcePortId &&
      e.targetNodeId === targetNodeId &&
      e.targetPortId === targetPortId,
  );
  if (duplicate) {
    return { ok: false, reason: "این دو پورت قبلاً به هم متصل شده‌اند." };
  }

  // Cycle check: ensure source is not already reachable from target
  const adj = new Map<string, string[]>();
  for (const e of graph.edges) {
    const list = adj.get(e.sourceNodeId) ?? [];
    list.push(e.targetNodeId);
    adj.set(e.sourceNodeId, list);
  }
  const stack = [targetNodeId];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const cur = stack.pop();
    if (!cur || visited.has(cur)) continue;
    if (cur === sourceNodeId) {
      return { ok: false, reason: "اتصال باعث ایجاد حلقه در مدار می‌شود." };
    }
    visited.add(cur);
    for (const nxt of adj.get(cur) ?? []) stack.push(nxt);
  }

  const isAnalog = isAnalogInputSegment(segment);

  if (sourceNode.kind === "input") {
    if (isAnalog) {
      if (targetNode.kind !== "analog_range") {
        return {
          ok: false,
          reason: "خروجی سنسور آنالوگ ابتدا باید به یک گره «بازه آستانه» متصل شود.",
        };
      }
      return { ok: true };
    }

    if (
      targetNode.kind !== "digital_state" &&
      targetNode.kind !== "timer" &&
      targetNode.kind !== "guard" &&
      targetNode.kind !== "output"
    ) {
      return { ok: false, reason: "این پورت به گره بازه آنالوگ متصل نمی‌شود." };
    }
    return { ok: true };
  }

  if (sourceNode.kind === "digital_state") {
    if (
      targetNode.kind !== "timer" &&
      targetNode.kind !== "guard" &&
      targetNode.kind !== "output"
    ) {
      return { ok: false, reason: "بعد از گره حالت محرک، تایمر، شرط کمکی یا خروجی وصل کن." };
    }
    return { ok: true };
  }

  if (sourceNode.kind === "analog_range") {
    if (sourcePortId === "out-prop") {
      if (targetNode.kind !== "output" && targetNode.kind !== "guard") {
        return { ok: false, reason: "پورت تناسب مستقیم به خروجی PWM (یا شرط کمکی) متصل می‌شود." };
      }
      if (targetNode.kind === "output") {
        const outData = targetNode.data as FlowOutputData;
        const targetSeg = allSegments.find(
          (s) =>
            s.type !== "placeholder" &&
            !isReadOnlyInputSegment(s) &&
            s.pin.trim() === outData.targetPin.trim(),
        );
        if (outData.actionKind === "http" || (targetSeg && !isAnalogOutputSegment(targetSeg))) {
          return { ok: false, reason: "پورت تناسب فقط به قطعه خروجی آنالوگ (PWM) وصل می‌شود." };
        }
      }
      return { ok: true };
    }

    if (
      targetNode.kind !== "timer" &&
      targetNode.kind !== "guard" &&
      targetNode.kind !== "output"
    ) {
      return { ok: false, reason: "خروجی بازه آستانه به تایمر، شرط کمکی یا عملیات خروجی می‌رود." };
    }
    return { ok: true };
  }

  if (sourceNode.kind === "timer" || sourceNode.kind === "guard") {
    if (
      targetNode.kind !== "timer" &&
      targetNode.kind !== "guard" &&
      targetNode.kind !== "output"
    ) {
      return { ok: false, reason: "این پورت باید به تایمر، شرط کمکی یا قطعه خروجی وصل شود." };
    }
    return { ok: true };
  }

  return { ok: false, reason: "امکان سیم‌کشی از این خروجی وجود ندارد." };
}

export function compileFlowGraphToRule(segment: Segment, graph: ConditionFlowGraph): SegmentRule {
  const isAnalog = isAnalogInputSegment(segment);
  const isSensor = !isAnalog && isDigitalSensorInput(segment.type, segment.digitalInputSource);
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const edgesBySource = new Map<string, FlowEdge[]>();

  for (const edge of graph.edges) {
    const list = edgesBySource.get(edge.sourceNodeId) ?? [];
    list.push(edge);
    edgesBySource.set(edge.sourceNodeId, list);
  }

  const inputNode = graph.nodes.find((n) => n.kind === "input");
  if (!inputNode) {
    return { highActions: [], lowActions: [], analogRanges: [] };
  }

  if (isAnalog) {
    const analogRanges: AnalogRangeRule[] = [];
    const inputEdges = edgesBySource.get(inputNode.id) ?? [];

    for (const edge of inputEdges) {
      if (analogRanges.length >= MAX_ANALOG_RANGE_RULES) break;
      const rangeNode = nodeMap.get(edge.targetNodeId);
      if (rangeNode?.kind !== "analog_range") continue;
      const rData = rangeNode.data as FlowAnalogRangeData;

      const onEnterActions: AnalogRangeAction[] = [];
      const onExitActions: AnalogRangeAction[] = [];
      const proportionalActions: AnalogRangeProportionalAction[] = [];
      const mergedGuards: RuleGuardCondition[] = [];
      let mergedLogic: ConditionLogic = "and";

      const walkRangeBranch = (
        nodeId: string,
        branch: "enter" | "exit" | "proportional",
        actionType: 0 | 1 | 2 | 3,
        delay: number,
        visited: Set<string>,
        periodicIntervalSec?: number,
      ) => {
        const node = nodeMap.get(nodeId);
        if (!node || visited.has(nodeId)) return;
        const nextVisited = new Set(visited);
        nextVisited.add(nodeId);

        let nextType = actionType;
        let nextDelay = delay;
        let nextInterval = periodicIntervalSec;

        if (node.kind === "timer") {
          const tData = node.data as FlowTimerData;
          nextType = tData.actionType;
          nextDelay = Math.max(1, tData.delay || (tData.actionType === 3 ? 10 : 1));
          nextInterval =
            tData.actionType === 3 ? Math.max(1, tData.periodicIntervalSec || 1) : undefined;
        } else if (node.kind === "guard") {
          const gData = node.data as FlowGuardData;
          mergedLogic = gData.conditionLogic;
          for (const cond of gData.conditions) {
            mergedGuards.push(structuredClone(cond));
          }
        } else if (node.kind === "output") {
          const oData = node.data as FlowOutputData;
          if (branch === "proportional") {
            if (proportionalActions.length < MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS) {
              proportionalActions.push({
                id: oData.analogActionId ?? node.id,
                targetPin: oData.targetPin,
                outMin: oData.outMin ?? 0,
                outMax: oData.outMax ?? 100,
                unit: oData.propUnit ?? "percent",
              });
            }
          } else {
            const targetList = branch === "enter" ? onEnterActions : onExitActions;
            if (targetList.length < MAX_ANALOG_RANGE_ACTIONS_PER_EDGE) {
              targetList.push({
                ...(oData.analogActionId !== undefined ? { id: oData.analogActionId } : {}),
                targetPin: oData.targetPin,
                actionState: oData.actionOn,
                targetValue: oData.targetValue ?? null,
                actionType: nextType,
                delay: nextType === 0 ? 0 : nextDelay,
                ...(nextType === 3 ? { periodicIntervalSec: nextInterval ?? 1 } : {}),
                actionKind: oData.actionKind,
                ...(oData.analogMode !== undefined ? { analogMode: oData.analogMode } : {}),
                ...(oData.stepDelta !== undefined ? { stepDelta: oData.stepDelta } : {}),
                ...(oData.stepUnit !== undefined ? { stepUnit: oData.stepUnit } : {}),
                ...(oData.powerToggle !== undefined ? { powerToggle: oData.powerToggle } : {}),
                ...(oData.effectConfig !== undefined
                  ? { effectConfig: structuredClone(oData.effectConfig) }
                  : {}),
                ...(oData.httpRequest !== undefined
                  ? { httpRequest: structuredClone(oData.httpRequest) }
                  : {}),
                ...(oData.notifyMessage !== undefined
                  ? { notifyMessage: oData.notifyMessage }
                  : {}),
                ...(oData.notifyTone !== undefined ? { notifyTone: oData.notifyTone } : {}),
              });
            }
          }
          return;
        }

        for (const outEdge of edgesBySource.get(nodeId) ?? []) {
          walkRangeBranch(
            outEdge.targetNodeId,
            branch,
            nextType,
            nextDelay,
            nextVisited,
            nextInterval,
          );
        }
      };

      for (const rOutEdge of edgesBySource.get(rangeNode.id) ?? []) {
        const branch: "enter" | "exit" | "proportional" =
          rOutEdge.sourcePortId === "out-exit"
            ? "exit"
            : rOutEdge.sourcePortId === "out-prop"
              ? "proportional"
              : "enter";
        walkRangeBranch(rOutEdge.targetNodeId, branch, 0, 0, new Set([rangeNode.id]));
      }

      analogRanges.push({
        minValue: Math.min(rData.minValue, rData.maxValue),
        maxValue: Math.max(rData.minValue, rData.maxValue),
        hysteresis: Math.max(0, rData.hysteresis),
        enabled: rData.enabled,
        ...(rData.triggerOnBoot ? { triggerOnBoot: true } : {}),
        gaugeTone: rData.gaugeTone,
        onEnterActions,
        onExitActions,
        proportionalActions,
        ...(mergedGuards.length > 0
          ? { conditionLogic: mergedLogic, conditions: mergedGuards }
          : {}),
      });
    }

    return { highActions: [], lowActions: [], analogRanges };
  }

  // Digital Input Compilation
  const highActions: RuleAction[] = [];
  const lowActions: RuleAction[] = [];

  const walkDigital = (
    nodeId: string,
    side: "high" | "low",
    reqHold: number,
    actionType: 0 | 1 | 2 | 3,
    delay: number,
    guards: RuleGuardCondition[],
    conditionLogic: ConditionLogic,
    visited: Set<string>,
    periodicIntervalSec?: number,
  ) => {
    const node = nodeMap.get(nodeId);
    if (!node || visited.has(nodeId)) return;
    const nextVisited = new Set(visited);
    nextVisited.add(nodeId);

    let nextHold = reqHold;
    let nextType = actionType;
    let nextDelay = delay;
    let nextInterval = periodicIntervalSec;
    let nextGuards = guards;
    let nextLogic = conditionLogic;

    if (node.kind === "digital_state") {
      const ds = node.data as FlowDigitalStateData;
      nextHold = isSensor ? 0 : ds.reqHold;
    } else if (node.kind === "timer") {
      const tm = node.data as FlowTimerData;
      nextType = tm.actionType;
      nextDelay = Math.max(1, tm.delay || (tm.actionType === 3 ? 10 : 1));
      nextInterval = tm.actionType === 3 ? Math.max(1, tm.periodicIntervalSec || 1) : undefined;
    } else if (node.kind === "guard") {
      const gd = node.data as FlowGuardData;
      nextLogic = gd.conditionLogic;
      nextGuards = [...guards, ...structuredClone(gd.conditions)];
    } else if (node.kind === "output") {
      const oData = node.data as FlowOutputData;
      const list = side === "high" ? highActions : lowActions;
      if (list.length < MAX_RULE_ACTIONS_PER_SIDE) {
        list.push({
          reqHold: isSensor ? 0 : nextHold,
          targetPin: oData.targetPin,
          actionOn: oData.actionOn,
          targetValue: oData.targetValue ?? null,
          actionType: nextType,
          delay: nextType === 0 ? 0 : nextDelay,
          ...(nextType === 3 ? { periodicIntervalSec: nextInterval ?? 1 } : {}),
          actionKind: oData.actionKind,
          ...(oData.analogMode !== undefined ? { analogMode: oData.analogMode } : {}),
          ...(oData.stepDelta !== undefined ? { stepDelta: oData.stepDelta } : {}),
          ...(oData.stepUnit !== undefined ? { stepUnit: oData.stepUnit } : {}),
          ...(oData.powerToggle !== undefined ? { powerToggle: oData.powerToggle } : {}),
          ...(oData.effectConfig !== undefined
            ? { effectConfig: structuredClone(oData.effectConfig) }
            : {}),
          ...(oData.httpRequest !== undefined
            ? { httpRequest: structuredClone(oData.httpRequest) }
            : {}),
          ...(oData.notifyMessage !== undefined ? { notifyMessage: oData.notifyMessage } : {}),
          ...(oData.notifyTone !== undefined ? { notifyTone: oData.notifyTone } : {}),
          ...(nextGuards.length > 0
            ? { conditionLogic: nextLogic, conditions: nextGuards }
            : {}),
        });
      }
      return;
    }

    for (const outEdge of edgesBySource.get(nodeId) ?? []) {
      walkDigital(
        outEdge.targetNodeId,
        side,
        nextHold,
        nextType,
        nextDelay,
        nextGuards,
        nextLogic,
        nextVisited,
        nextInterval,
      );
    }
  };

  for (const edge of edgesBySource.get(inputNode.id) ?? []) {
    const side: "high" | "low" = edge.sourcePortId === "out-low" ? "low" : "high";
    walkDigital(edge.targetNodeId, side, 0, 0, 0, [], "and", new Set([inputNode.id]));
  }

  return { highActions, lowActions, analogRanges: [] };
}

export function evaluateFlowGraphSimulation(
  segment: Segment,
  graph: ConditionFlowGraph,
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

  const inputNode = graph.nodes.find((n) => n.kind === "input");
  if (!inputNode) {
    return { activeNodeIds, activeEdgeIds, activeRangeIndices, outputs };
  }

  activeNodeIds.add(inputNode.id);
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const edgesBySource = new Map<string, FlowEdge[]>();
  for (const edge of graph.edges) {
    const list = edgesBySource.get(edge.sourceNodeId) ?? [];
    list.push(edge);
    edgesBySource.set(edge.sourceNodeId, list);
  }

  const isAnalog = isAnalogInputSegment(segment);
  const isSensor = !isAnalog && isDigitalSensorInput(segment.type, segment.digitalInputSource);

  const findTargetSeg = (pin: string) =>
    allSegments.find(
      (s) => s.type !== "placeholder" && !isReadOnlyInputSegment(s) && s.pin.trim() === pin.trim(),
    );

  if (isAnalog) {
    const resolution = clampAdcResolution(pinsPwmResolution[segment.pin] ?? segment.adcResolution);
    const interpretation = normalizeAnalogInputInterpretation(
      segment.analogInterpretation,
      segment.analogInputSource ?? "sensor",
      resolution,
    );
    const toDisplay = (raw: number) =>
      analogInputRawToDisplayValue(raw, interpretation, resolution);

    let rangeCounter = 0;
    for (const edge of edgesBySource.get(inputNode.id) ?? []) {
      const rangeNode = nodeMap.get(edge.targetNodeId);
      if (rangeNode?.kind !== "analog_range") continue;
      const rIdx = rangeCounter++;
      const rData = rangeNode.data as FlowAnalogRangeData;
      if (!rData.enabled) continue;

      const d1 = toDisplay(rData.minValue);
      const d2 = toDisplay(rData.maxValue);
      const minD = Math.min(d1, d2);
      const maxD = Math.max(d1, d2);
      const inRange = sim.analogDisplayValue >= minD && sim.analogDisplayValue <= maxD;
      const span = Math.max(0.0001, maxD - minD);
      const ratio = inRange ? Math.max(0, Math.min(1, (sim.analogDisplayValue - minD) / span)) : 0;

      if (inRange) {
        activeRangeIndices.add(rIdx);
        activeNodeIds.add(rangeNode.id);
        activeEdgeIds.add(edge.id);
      }

      const walkAnalog = (
        nodeId: string,
        branch: "enter" | "exit" | "proportional",
        upstreamActive: boolean,
        upstreamEdges: string[],
        upstreamNodes: string[],
        visited: Set<string>,
      ) => {
        const node = nodeMap.get(nodeId);
        if (!node || visited.has(nodeId)) return;
        const nextVisited = new Set(visited);
        nextVisited.add(nodeId);

        let nextActive = upstreamActive;
        if (node.kind === "guard") {
          const gData = node.data as FlowGuardData;
          if (gData.conditions.some((c) => c.enabled !== false) && !sim.guardsPass) {
            nextActive = false;
          }
        }

        if (nextActive) {
          for (const eid of upstreamEdges) activeEdgeIds.add(eid);
          for (const nid of upstreamNodes) activeNodeIds.add(nid);
          activeNodeIds.add(node.id);
        }

        if (node.kind === "output") {
          const oData = node.data as FlowOutputData;
          const targetSeg = findTargetSeg(oData.targetPin);
          if (branch === "proportional") {
            const mapped =
              (oData.outMin ?? 0) + ratio * ((oData.outMax ?? 100) - (oData.outMin ?? 0));
            const unit = oData.propUnit === "raw" ? "" : "%";
            outputs.push({
              key: node.id,
              nodeId: node.id,
              title:
                targetSeg?.title || (oData.targetPin ? `GPIO ${oData.targetPin}` : "خروجی PWM"),
              targetPin: oData.targetPin,
              summary: "خروجی تناسبی",
              proportionalText: `${Math.round(mapped)}${unit}`,
              active: nextActive,
            });
          } else {
            outputs.push({
              key: node.id,
              nodeId: node.id,
              title:
                oData.actionKind === "notify"
                  ? "پیام اعلان"
                  : oData.actionKind === "http"
                    ? "HTTP"
                    : targetSeg?.title || (oData.targetPin ? `GPIO ${oData.targetPin}` : "خروجی"),
              targetPin: oData.targetPin,
              summary: `${formatOutputActionSummary(
                { ...oData },
                targetSeg,
                pinsPwmResolution,
              )}${branch === "exit" ? " (خروج)" : ""}`,
              active: nextActive,
            });
          }
          return;
        }

        for (const outEdge of edgesBySource.get(nodeId) ?? []) {
          walkAnalog(
            outEdge.targetNodeId,
            branch,
            nextActive,
            [...upstreamEdges, outEdge.id],
            [...upstreamNodes, outEdge.targetNodeId],
            nextVisited,
          );
        }
      };

      for (const rEdge of edgesBySource.get(rangeNode.id) ?? []) {
        const branch: "enter" | "exit" | "proportional" =
          rEdge.sourcePortId === "out-exit"
            ? "exit"
            : rEdge.sourcePortId === "out-prop"
              ? "proportional"
              : "enter";
        const branchStartsActive = branch === "exit" ? !inRange : inRange;
        walkAnalog(
          rEdge.targetNodeId,
          branch,
          branchStartsActive,
          [rEdge.id],
          [rEdge.targetNodeId],
          new Set([rangeNode.id]),
        );
      }
    }

    return { activeNodeIds, activeEdgeIds, activeRangeIndices, outputs };
  }

  // Digital Input Simulation
  const walkDigitalSim = (
    nodeId: string,
    side: "high" | "low",
    activeSoFar: boolean,
    pendingEdges: string[],
    visited: Set<string>,
  ) => {
    const node = nodeMap.get(nodeId);
    if (!node || visited.has(nodeId)) return;
    const nextVisited = new Set(visited);
    nextVisited.add(nodeId);

    let nextActive = activeSoFar;
    if (node.kind === "digital_state") {
      const ds = node.data as FlowDigitalStateData;
      const expectedHold = isSensor ? 0 : ds.reqHold;
      if (!isSensor && expectedHold !== sim.holdPattern) nextActive = false;
    } else if (node.kind === "guard") {
      const gd = node.data as FlowGuardData;
      if (gd.conditions.some((c) => c.enabled !== false) && !sim.guardsPass) {
        nextActive = false;
      }
    }

    if (nextActive) {
      activeNodeIds.add(node.id);
      for (const eid of pendingEdges) activeEdgeIds.add(eid);
    }

    if (node.kind === "output") {
      const oData = node.data as FlowOutputData;
      const targetSeg = findTargetSeg(oData.targetPin);
      outputs.push({
        key: node.id,
        nodeId: node.id,
        title:
          oData.actionKind === "notify"
            ? "پیام اعلان"
            : oData.actionKind === "http"
              ? "HTTP"
              : targetSeg?.title || (oData.targetPin ? `GPIO ${oData.targetPin}` : "خروجی"),
        targetPin: oData.targetPin,
        summary: formatOutputActionSummary({ ...oData }, targetSeg, pinsPwmResolution),
        active: nextActive,
      });
      return;
    }

    for (const outEdge of edgesBySource.get(nodeId) ?? []) {
      walkDigitalSim(
        outEdge.targetNodeId,
        side,
        nextActive,
        [...pendingEdges, outEdge.id],
        nextVisited,
      );
    }
  };

  for (const edge of edgesBySource.get(inputNode.id) ?? []) {
    const side: "high" | "low" = edge.sourcePortId === "out-low" ? "low" : "high";
    const edgeMatches = sim.digitalEdge === side;
    walkDigitalSim(edge.targetNodeId, side, edgeMatches, [edge.id], new Set([inputNode.id]));
  }

  return { activeNodeIds, activeEdgeIds, activeRangeIndices, outputs };
}

export function createFlowNodeFromPayload(
  payload: ConditionPaletteDragPayload,
  segment: Segment,
  allSegments: readonly Segment[],
  pinsPwmResolution: Record<string, number>,
  x: number,
  y: number,
): FlowNode {
  const isAnalog = isAnalogInputSegment(segment);

  switch (payload.kind) {
    case "input": {
      const dims = getFlowNodeDimensions("input", isAnalog);
      return {
        id: "input-root",
        kind: "input",
        x,
        y,
        width: dims.width,
        height: dims.height,
        data: { segmentId: payload.segmentId } satisfies FlowInputData,
      };
    }

    case "digital_state": {
      const dims = getFlowNodeDimensions("digital_state", false);
      return {
        id: createFlowId("ds"),
        kind: "digital_state",
        x,
        y,
        width: dims.width,
        height: dims.height,
        data: { reqHold: payload.reqHold } satisfies FlowDigitalStateData,
      };
    }

    case "analog_range": {
      const dims = getFlowNodeDimensions("analog_range", true);
      const resolution = clampAdcResolution(
        pinsPwmResolution[segment.pin] ?? segment.adcResolution,
      );
      const maxAdc = getAdcMaxValue(resolution);
      const minValue = Math.round(maxAdc * 0.25);
      const maxValue = Math.round(maxAdc * 0.75);
      const hysteresis = Math.max(1, Math.round(maxAdc * 0.03));
      return {
        id: createFlowId("ar"),
        kind: "analog_range",
        x,
        y,
        width: dims.width,
        height: dims.height,
        data: {
          minValue,
          maxValue,
          hysteresis,
          enabled: true,
          triggerOnBoot: false,
          gaugeTone: "success",
        } satisfies FlowAnalogRangeData,
      };
    }

    case "timer": {
      const dims = getFlowNodeDimensions("timer", isAnalog);
      return {
        id: createFlowId("timer"),
        kind: "timer",
        x,
        y,
        width: dims.width,
        height: dims.height,
        data: {
          actionType: payload.actionType,
          delay: Math.max(1, payload.delay),
          ...(payload.actionType === 3
            ? { periodicIntervalSec: Math.max(1, payload.periodicIntervalSec ?? 1) }
            : {}),
        } satisfies FlowTimerData,
      };
    }

    case "guard": {
      const dims = getFlowNodeDimensions("guard", isAnalog);
      return {
        id: createFlowId("guard"),
        kind: "guard",
        x,
        y,
        width: dims.width,
        height: dims.height,
        data: {
          conditionLogic: payload.conditionLogic,
          conditions: [],
        } satisfies FlowGuardData,
      };
    }

    case "output": {
      const dims = getFlowNodeDimensions("output", isAnalog);
      const targetSeg = allSegments.find(
        (s) =>
          s.type !== "placeholder" &&
          !isReadOnlyInputSegment(s) &&
          s.pin.trim() === payload.targetPin.trim(),
      );
      const isPwmTarget = Boolean(targetSeg && isAnalogOutputSegment(targetSeg));
      const pwmRes = targetSeg
        ? clampPwmResolution(pinsPwmResolution[targetSeg.pin] ?? targetSeg.pwmResolution)
        : 8;

      return {
        id: createFlowId("out"),
        kind: "output",
        x,
        y,
        width: dims.width,
        height: dims.height,
        data: {
          actionKind: payload.actionKind,
          targetPin: payload.targetPin,
          actionOn: true,
          targetValue:
            isPwmTarget && !payload.isProportional ? percentToAnalogDuty(80, pwmRes) : null,
          ...(isPwmTarget ? { analogMode: "set" as const } : {}),
          ...(payload.actionKind === "http"
            ? { httpRequest: { method: "GET", url: "", headers: [], body: "" } }
            : {}),
          ...(payload.actionKind === "notify" ? { notifyMessage: "", notifyTone: "info" } : {}),
          ...(payload.isProportional !== undefined
            ? { isProportional: payload.isProportional }
            : {}),
          ...(payload.isProportional ? { outMin: 0, outMax: 100, propUnit: "percent" } : {}),
        } satisfies FlowOutputData,
      };
    }
  }
}

export function getFlowGraphBounds(graph: ConditionFlowGraph): { width: number; height: number } {
  if (graph.nodes.length === 0) return { width: 420, height: 300 };
  const maxRight = graph.nodes.reduce((max, n) => Math.max(max, n.x + n.width), 340);
  const maxBottom = graph.nodes.reduce((max, n) => Math.max(max, n.y + n.height), 260);
  return { width: maxRight + 32, height: maxBottom + 32 };
}

export function describeFlowNodeCard(
  node: FlowNode,
  segment: Segment,
  allSegments: readonly Segment[],
  pinsPwmResolution: Record<string, number>,
): {
  code: string;
  title: string;
  subtitle: string;
  tone: FlowTone;
} {
  const isAnalog = isAnalogInputSegment(segment);
  const isSensor = !isAnalog && isDigitalSensorInput(segment.type, segment.digitalInputSource);
  const allOutputs = allSegments.filter(
    (s) => s.type !== "placeholder" && !isReadOnlyInputSegment(s) && s.pin.trim().length > 0,
  );

  switch (node.kind) {
    case "input":
      return {
        code: `${isAnalog ? "AI" : "DI"} · GPIO ${segment.pin}`,
        title: segment.title,
        subtitle: isAnalog
          ? "سنسور آنالوگ"
          : isSensor
            ? "سنسور دیجیتال دوحالته"
            : "کلید / شستی دیجیتال",
        tone: "accent",
      };

    case "digital_state": {
      const ds = node.data as FlowDigitalStateData;
      return {
        code:
          ds.reqHold === RULE_TRIGGER_DOUBLE_CLICK
            ? "DBL"
            : ds.reqHold > 0
              ? `H·${ds.reqHold}s`
              : ds.reqHold < 0
                ? "RPT"
                : "TRG",
        title: "حالت محرک دیجیتال",
        subtitle: formatTriggerPatternLabel(ds.reqHold, isSensor),
        tone: "success",
      };
    }

    case "analog_range": {
      const ar = node.data as FlowAnalogRangeData;
      const res = clampAdcResolution(pinsPwmResolution[segment.pin] ?? segment.adcResolution);
      const maxAdc = getAdcMaxValue(res);
      const interp = normalizeAnalogInputInterpretation(
        segment.analogInterpretation,
        segment.analogInputSource ?? "sensor",
        res,
      );
      const dispRange = getAnalogInputDisplayRange(interp, res);
      const toDisp = (raw: number) => analogInputRawToDisplayValue(raw, interp, res);
      const fmt = (val: number) =>
        dispRange.precision > 0 ? val.toFixed(dispRange.precision) : String(Math.round(val));
      const d1 = toDisp(ar.minValue);
      const d2 = toDisp(ar.maxValue);
      const minD = Math.min(d1, d2);
      const maxD = Math.max(d1, d2);
      const dir = toDisp(maxAdc) >= toDisp(0) ? 1 : -1;
      const hystD = Math.abs(toDisp(clampAdcValue(ar.minValue + dir * ar.hysteresis, res)) - d1);

      return {
        code: "CMP · بازه",
        title: `بازه (${fmt(minD)} تا ${fmt(maxD)} ${dispRange.unit})`,
        subtitle: `هیسترزیس: ±${fmt(hystD)} ${dispRange.unit}${
          ar.triggerOnBoot ? " · درون بازه در شروع" : ""
        }`,
        tone: ar.gaugeTone,
      };
    }

    case "timer": {
      const tm = node.data as FlowTimerData;
      const label =
        formatActionTimingLabel(tm.actionType, tm.delay, tm.periodicIntervalSec) ??
        `${tm.delay} ثانیه`;
      return {
        code: tm.actionType === 1 ? "T·ON" : tm.actionType === 3 ? "T·LOOP" : "T·PULSE",
        title: label,
        subtitle:
          tm.actionType === 1
            ? "تأخیر پیش از اجرای خروجی"
            : tm.actionType === 3
              ? "تکرار دوره‌ای روی میکرو"
              : "اجرای موقت زمان‌دار خروجی",
        tone: "warning",
      };
    }

    case "guard": {
      const gd = node.data as FlowGuardData;
      const enabledCount = gd.conditions.filter((c) => c.enabled !== false).length;
      return {
        code: gd.conditionLogic === "or" ? "B·OR" : "B·AND",
        title: gd.conditionLogic === "or" ? "شرط کمکی (OR)" : "شرط کمکی (AND)",
        subtitle:
          enabledCount > 0 ? `${enabledCount} شرط فعال بررسی می‌شود` : "بدون شرط (همیشه مجاز)",
        tone: "accent",
      };
    }

    case "output": {
      const out = node.data as FlowOutputData;
      const targetSeg = allOutputs.find((s) => s.pin.trim() === out.targetPin.trim());
      const outIdx = allOutputs.findIndex((s) => s.pin.trim() === out.targetPin.trim());
      const code =
        out.actionKind === "notify"
          ? "TOAST"
          : out.actionKind === "http"
            ? "HTTP"
            : outIdx >= 0
              ? `Q${outIdx + 1}`
              : out.targetPin
                ? `GPIO ${out.targetPin}`
                : "Q?";

      if (out.isProportional) {
        const unit = out.propUnit === "raw" ? " خام" : "%";
        return {
          code: `${code} · PWM`,
          title: targetSeg?.title || (out.targetPin ? `GPIO ${out.targetPin}` : "خروجی PWM"),
          subtitle: `نگاشت تناسبی ${out.outMin ?? 0}${unit} ← ${out.outMax ?? 100}${unit}`,
          tone: "accent",
        };
      }

      return {
        code,
        title:
          out.actionKind === "notify"
            ? "پیام اعلان (داشبورد)"
            : out.actionKind === "http"
              ? "درخواست وب (HTTP)"
              : targetSeg?.title || (out.targetPin ? `GPIO ${out.targetPin}` : "قطعه انتخاب‌نشده"),
        subtitle: formatOutputActionSummary({ ...out }, targetSeg, pinsPwmResolution),
        tone: out.actionKind === "notify" ? "accent" : out.actionOn ? "success" : "warning",
      };
    }
  }
}
