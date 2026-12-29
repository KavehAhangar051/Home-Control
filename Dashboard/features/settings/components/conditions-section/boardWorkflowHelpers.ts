import type { Segment, SegmentRule } from "@/features/iot";
import {
  analogInputDisplayToRawValue,
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  getAnalogInputDisplayRange,
  isAnalogInputSegment,
  isDigitalSensorInput,
  isSegmentRuleActive,
  isValidManagedPin,
  normalizeAnalogInputInterpretation,
  publishUpdateAnalogRangeRulesCommand,
  publishUpdateRuleCommand,
  validateAnalogRangeRuleList,
  validateRuleActionList,
} from "@/features/iot";
import type { CircuitSimulationInput } from "./conditionCircuitModel";
import {
  type ConditionFlowGraph,
  createFlowId,
  type FlowNode,
  type FlowNodeKind,
  type FlowOutputData,
  type FlowSelection,
} from "./conditionFlowGraph";

export function getOriginalSegmentRule(segment: Segment): SegmentRule {
  return {
    highActions: segment.rule?.highActions || [],
    lowActions: segment.rule?.lowActions || [],
    analogRanges: segment.rule?.analogRanges || [],
  };
}

export function doesSegmentRuleRequireWorker(segment: Segment, rule: SegmentRule): boolean {
  if (isAnalogInputSegment(segment)) {
    return (rule.analogRanges || []).some((range) => {
      if (range.enabled === false) return false;

      const hasTimeGuard =
        range.conditions?.some(
          (condition) => condition.enabled !== false && condition.parameter === "time_range",
        ) ?? false;

      const hasHttpAction = [...(range.onEnterActions ?? []), ...(range.onExitActions ?? [])].some(
        (action) => action.actionKind === "http",
      );

      return hasTimeGuard || hasHttpAction;
    });
  }

  return [...(rule.highActions || []), ...(rule.lowActions || [])].some(
    (action) =>
      action.actionKind === "http" ||
      action.conditions?.some(
        (condition) => condition.enabled !== false && condition.parameter === "time_range",
      ),
  );
}

export interface AnalogSegmentDisplayContext {
  resolution: number;
  liveRaw: number;
  displayRange: ReturnType<typeof getAnalogInputDisplayRange>;
  toDisplay: (raw: number) => number;
  toRaw: (disp: number) => number;
  displayLiveValue: number;
}

/** Resolves ADC resolution, display range, and raw/display converters for an analog input segment. */
export function resolveAnalogSegmentDisplay(
  segment: Segment,
  pinsPwmResolution: Readonly<Record<string, number>>,
  liveAnalogValue?: number,
): AnalogSegmentDisplayContext {
  const resolution = clampAdcResolution(pinsPwmResolution[segment.pin] ?? segment.adcResolution);
  const liveRaw = clampAdcValue(liveAnalogValue ?? segment.analogValue ?? 0, resolution);

  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    resolution,
  );

  const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
  const toDisplay = (raw: number) => analogInputRawToDisplayValue(raw, interpretation, resolution);
  const toRaw = (disp: number) => analogInputDisplayToRawValue(disp, interpretation, resolution);

  return {
    resolution,
    liveRaw,
    displayRange,
    toDisplay,
    toRaw,
    displayLiveValue: toDisplay(liveRaw),
  };
}

export function buildInitialSimulationForSegment(
  segment: Segment | null,
  pinsAnalogValue: Record<string, number>,
  pinsPwmResolution: Record<string, number>,
): CircuitSimulationInput {
  if (!segment || !isAnalogInputSegment(segment)) {
    return {
      enabled: false,
      digitalEdge: "high",
      holdPattern: 0,
      analogDisplayValue: 0,
      guardsPass: true,
    };
  }

  const { displayRange, displayLiveValue } = resolveAnalogSegmentDisplay(
    segment,
    pinsPwmResolution,
    pinsAnalogValue[segment.pin],
  );

  const clampedDisp = Math.min(displayRange.max, Math.max(displayRange.min, displayLiveValue));

  return {
    enabled: false,
    digitalEdge: "high",
    holdPattern: 0,
    analogDisplayValue: Number(clampedDisp.toFixed(displayRange.precision)),
    guardsPass: true,
  };
}

/**
 * Analog range nodes with no incoming wire are invisible to `compileFlowGraphToRule`
 * and would be silently dropped when the rule is saved. Count them so the save flow
 * can warn instead of reporting a false success.
 */
export function countUnwiredAnalogRangeNodes(graph: ConditionFlowGraph): number {
  const wiredTargets = new Set(graph.edges.map((edge) => edge.targetNodeId));
  let count = 0;

  for (const node of graph.nodes) {
    if (node.kind === "analog_range" && !wiredTargets.has(node.id)) count += 1;
  }

  return count;
}

export interface NodeCoords {
  x: number;
  y: number;
}

export interface PreparedSegmentRuleResult {
  error: string | null;
  nextRule?: SegmentRule;
}

function getColumnXForKind(kind: FlowNodeKind): number {
  switch (kind) {
    case "input":
      return 28;
    case "digital_state":
    case "analog_range":
      return 296;
    case "timer":
      return 564;
    case "guard":
      return 816;
    case "output":
      return 1068;
  }
}

export function computeNextNodeCoords(
  graph: ConditionFlowGraph,
  kind: FlowNodeKind,
  selection: FlowSelection,
): NodeCoords {
  const colX = getColumnXForKind(kind);

  const selectedNode =
    selection.kind === "node" ? graph.nodes.find((n) => n.id === selection.nodeId) : undefined;

  let desiredY = selectedNode && selectedNode.x < colX ? selectedNode.y : 36;

  const sameColNodes = graph.nodes.filter((n) => Math.abs(n.x - colX) < 120);

  if (sameColNodes.length > 0) {
    const overlaps = (yPos: number) =>
      sameColNodes.some((n) => Math.abs(n.y - yPos) < n.height + 16);

    if (overlaps(desiredY)) {
      const maxBottom = Math.max(...sameColNodes.map((n) => n.y + n.height));
      desiredY = maxBottom + 20;
    }
  }

  return { x: colX, y: desiredY };
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  const tag = target.tagName;

  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;

  if (target.isContentEditable) return true;

  return Boolean(target.closest("[contenteditable='true']"));
}

export function validateAndPrepareSegmentRule(
  segment: Segment,
  draftRule: SegmentRule,
  segments: Segment[],
  pinsPwmResolution: Record<string, number>,
): PreparedSegmentRuleResult {
  const inputPin = Number(segment.pin);

  if (!isValidManagedPin(inputPin)) {
    return { error: `«${segment.title}»: شماره پایه قطعه ورودی معتبر نیست.` };
  }

  if (isAnalogInputSegment(segment)) {
    const nextRanges = draftRule.analogRanges || [];
    const effectiveAdcResolution = pinsPwmResolution[segment.pin] ?? segment.adcResolution;

    const rangeError = validateAnalogRangeRuleList(
      nextRanges,
      segment.pin,
      effectiveAdcResolution,
      segments,
    );

    if (rangeError !== null) {
      return { error: `«${segment.title}»: ${rangeError}` };
    }

    const nextRule: SegmentRule = {
      ...draftRule,
      highActions: draftRule.highActions || [],
      lowActions: draftRule.lowActions || [],
      analogRanges: nextRanges,
      active: isSegmentRuleActive({ ...draftRule, analogRanges: nextRanges }),
    };

    return { error: null, nextRule };
  }

  const isDigitalSensor = isDigitalSensorInput(segment.type, segment.digitalInputSource);

  const highActions = isDigitalSensor
    ? (draftRule.highActions || []).map((action) => ({ ...action, reqHold: 0 }))
    : draftRule.highActions || [];

  const lowActions = isDigitalSensor
    ? (draftRule.lowActions || []).map((action) => ({ ...action, reqHold: 0 }))
    : draftRule.lowActions || [];

  const digitalError =
    validateRuleActionList(highActions, segments, segment.pin) ??
    validateRuleActionList(lowActions, segments, segment.pin);

  if (digitalError !== null) {
    return { error: `«${segment.title}»: خطا در پایه: ${digitalError}` };
  }

  const nextRule: SegmentRule = {
    ...draftRule,
    highActions,
    lowActions,
    active: isSegmentRuleActive({ ...draftRule, highActions, lowActions }),
  };

  return { error: null, nextRule };
}

export function deliverSegmentRuleCommand(
  segment: Segment,
  nextRule: SegmentRule,
  segments: Segment[],
): boolean {
  const inputPin = Number(segment.pin);

  if (isAnalogInputSegment(segment)) {
    return publishUpdateAnalogRangeRulesCommand(inputPin, nextRule.analogRanges || [], segments);
  }

  return publishUpdateRuleCommand(
    inputPin,
    nextRule.highActions || [],
    nextRule.lowActions || [],
    segments,
  );
}

export function applyNodeDataMutation(
  draft: ConditionFlowGraph,
  nodeId: string,
  updater: (node: FlowNode) => FlowNode["data"],
): ConditionFlowGraph | null {
  const index = draft.nodes.findIndex((n) => n.id === nodeId);

  if (index < 0) return null;

  const target = draft.nodes[index];

  if (!target) return null;

  draft.nodes[index] = {
    ...target,
    data: updater(target),
  };

  return draft;
}

export function removeFlowNodeFromDraft(
  draft: ConditionFlowGraph,
  nodeId: string,
): ConditionFlowGraph | null {
  if (!draft.nodes.some((n) => n.id === nodeId)) return null;

  draft.nodes = draft.nodes.filter((n) => n.id !== nodeId);
  draft.edges = draft.edges.filter((e) => e.sourceNodeId !== nodeId && e.targetNodeId !== nodeId);

  return draft;
}

export function removeFlowEdgeFromDraft(
  draft: ConditionFlowGraph,
  edgeId: string,
): ConditionFlowGraph | null {
  if (!draft.edges.some((e) => e.id === edgeId)) return null;

  draft.edges = draft.edges.filter((e) => e.id !== edgeId);

  return draft;
}

export function connectFlowPortsInDraft(
  draft: ConditionFlowGraph,
  sourceNodeId: string,
  sourcePortId: string,
  targetNodeId: string,
  targetPortId: string,
  syncProportionalOutput: boolean,
): ConditionFlowGraph {
  // Single-input pipeline terminals replace any previous incoming wire to keep topology crystal clear.
  draft.edges = draft.edges.filter(
    (e) => !(e.targetNodeId === targetNodeId && e.targetPortId === targetPortId),
  );

  draft.edges.push({
    id: createFlowId("edge"),
    sourceNodeId,
    sourcePortId,
    targetNodeId,
    targetPortId,
  });

  if (syncProportionalOutput) {
    const dstIdx = draft.nodes.findIndex((n) => n.id === targetNodeId);
    const dstNode = dstIdx >= 0 ? draft.nodes[dstIdx] : undefined;

    if (dstNode && dstNode.kind === "output") {
      // SAFETY: `dstNode.kind === "output"` narrows `dstNode.data` to `FlowOutputData`.
      const outData = dstNode.data as FlowOutputData;

      if (sourcePortId === "out-prop") {
        draft.nodes[dstIdx] = {
          ...dstNode,
          data: {
            ...outData,
            isProportional: true,
            outMin: outData.outMin ?? 0,
            outMax: outData.outMax ?? 100,
            propUnit: outData.propUnit ?? "percent",
          },
        };
      } else if (outData.isProportional) {
        draft.nodes[dstIdx] = {
          ...dstNode,
          data: {
            ...outData,
            isProportional: false,
          },
        };
      }
    }
  }

  return draft;
}
