import type { Segment } from "@/features/iot/hooks/store/types";
import {
  clampAdcResolution,
  getAdcMaxValue,
  isAnalogInputSegment,
  isReadOnlyInputSegment,
} from "@/features/iot/utils/analogInput";
import {
  compareNumericValue,
  isMacroNumericOperator,
} from "@/features/iot/utils/macroEngine.conditions";
import { compileWorkflowTimeWindow } from "./workflowTimeWindow";
import type {
  WorkflowActionDispatch,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowEvaluationSummary,
  WorkflowNode,
} from "./workflowTypes";

export function isTriggerWorkflowNodeKind(kind: WorkflowNode["kind"]): boolean {
  return kind === "trigger_manual" || kind === "trigger_schedule";
}

/**
 * Creates a validator for repeated candidate checks against one unchanged workflow graph.
 * Computes all ancestors of `sourceId` once via reverse BFS so every `canConnect(targetId)`
 * query runs in O(1) with zero per-call allocations or graph traversals.
 */
export function createWorkflowConnectionValidator(
  edges: WorkflowEdge[],
  nodes: WorkflowNode[],
  sourceId: string,
): (targetId: string) => boolean {
  if (!sourceId) {
    return () => false;
  }

  const incomingByNode = new Map<string, string[]>();
  const blockedTargets = new Set<string>();
  blockedTargets.add(sourceId);

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (!edge) continue;
    const incoming = incomingByNode.get(edge.targetId);

    if (incoming) incoming.push(edge.sourceId);
    else incomingByNode.set(edge.targetId, [edge.sourceId]);

    if (edge.sourceId === sourceId) {
      blockedTargets.add(edge.targetId);
    }
  }

  // Reverse BFS from sourceId marks every node that already has a directed path to sourceId.
  const queue: string[] = [sourceId];
  const visitedAncestors = new Set<string>();
  visitedAncestors.add(sourceId);
  let head = 0;

  while (head < queue.length) {
    const currentId = queue[head++];
    if (currentId === undefined) continue;
    const incoming = incomingByNode.get(currentId);

    if (!incoming) continue;

    for (let i = 0; i < incoming.length; i++) {
      const prevId = incoming[i];

      if (prevId === undefined || visitedAncestors.has(prevId)) continue;
      visitedAncestors.add(prevId);
      blockedTargets.add(prevId);
      queue.push(prevId);
    }
  }

  const validTargets = new Set<string>();

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];

    if (!node || !node.id || isTriggerWorkflowNodeKind(node.kind) || blockedTargets.has(node.id)) {
      continue;
    }

    validTargets.add(node.id);
  }

  return (targetId: string): boolean => {
    return targetId.length > 0 && validTargets.has(targetId);
  };
}

/**
 * Checks whether wiring sourceId -> targetId is valid (blocks self-loops, duplicates, and directed cycles).
 */
export function canConnectWorkflowPorts(
  edges: WorkflowEdge[],
  nodes: WorkflowNode[],
  sourceId: string,
  targetId: string,
): boolean {
  return createWorkflowConnectionValidator(edges, nodes, sourceId)(targetId);
}

export interface WorkflowGraphEvaluationInput {
  pinsState: Record<string, boolean>;
  analogInputPercent?: Record<string, number>;
  analogInputRaw?: Record<string, number>;
  previousConditionMatches?: ReadonlyMap<string, boolean>;
  manualPulseNodeIds?: Set<string>;
  timerOutputs?: Map<string, boolean>;
  nowDate?: Date;
}

export interface EvaluateWorkflowOptions extends WorkflowGraphEvaluationInput {
  workflow: WorkflowDefinition;
  segments: Segment[];
}

const KIND_TRIGGER_MANUAL = 0;
const KIND_TRIGGER_SCHEDULE = 1;
const KIND_LOGIC_AND = 2;
const KIND_LOGIC_OR = 3;
const KIND_LOGIC_NOT = 4;
const KIND_TIMER = 5;
const KIND_SEGMENT = 6;
const KIND_GROUP = 7;

const ACTION_MODE_TURN_ON = 0;
const ACTION_MODE_TURN_OFF = 1;
const ACTION_MODE_TOGGLE = 2;
const ACTION_MODE_CONDITION_ONLY = 3;

interface CompiledWorkflowNode {
  id: string;
  kindCode: number;
  incomingIndices: readonly number[];
  // Schedule trigger fields
  scheduleValid: boolean;
  scheduleHour: number;
  scheduleMinute: number;
  scheduleDayMask: number;
  scheduleFallbackDays: number[] | null;
  // Segment / group action fields
  actionMode: WorkflowActionDispatch["actionMode"];
  actionModeCode: number;
  segmentPin: string;
  conditionOutput?: WorkflowNode["conditionOutput"];
  timeWindow?: ((now: Date) => boolean) | null;
  digitalInputExpectedState?: boolean;
  adcGuard?: WorkflowNode["adcGuard"];
  analogInputCondition?: WorkflowNode["analogInputCondition"];
  segmentActionable: boolean;
  segmentActionKey: string;
  // Group fields
  validMemberCount: number;
  groupAllOn: boolean;
  groupMemberPins: string[];
  groupDispatchPins: string[];
  groupDispatchKeys: string[];
}

interface CompiledWorkflowEdge {
  id: string;
  sourceIdx: number;
}

function resolveKindCode(kind: WorkflowNode["kind"]): number {
  switch (kind) {
    case "trigger_manual":
      return KIND_TRIGGER_MANUAL;
    case "trigger_schedule":
      return KIND_TRIGGER_SCHEDULE;
    case "logic_and":
      return KIND_LOGIC_AND;
    case "logic_or":
      return KIND_LOGIC_OR;
    case "logic_not":
      return KIND_LOGIC_NOT;
    case "timer":
      return KIND_TIMER;
    case "segment":
      return KIND_SEGMENT;
    case "group":
      return KIND_GROUP;
  }
}

function resolveActionModeCode(mode: WorkflowActionDispatch["actionMode"]): number {
  if (mode === "turn_off") return ACTION_MODE_TURN_OFF;

  if (mode === "toggle") return ACTION_MODE_TOGGLE;

  if (mode === "condition_only") return ACTION_MODE_CONDITION_ONLY;

  return ACTION_MODE_TURN_ON;
}

interface ParsedScheduleMetadata {
  valid: boolean;
  hour: number;
  minute: number;
  dayMask: number;
  fallbackDays: number[] | null;
}

function parseScheduleMetadata(node: WorkflowNode): ParsedScheduleMetadata {
  const scheduleTime = node.scheduleTime;

  if (!scheduleTime) {
    return { valid: false, hour: -1, minute: -1, dayMask: 0, fallbackDays: null };
  }

  const colonIdx = scheduleTime.indexOf(":");

  if (
    colonIdx <= 0 ||
    colonIdx === scheduleTime.length - 1 ||
    scheduleTime.indexOf(":", colonIdx + 1) !== -1
  ) {
    return { valid: false, hour: -1, minute: -1, dayMask: 0, fallbackDays: null };
  }

  const hour = Number(scheduleTime.slice(0, colonIdx));
  const minute = Number(scheduleTime.slice(colonIdx + 1));

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return { valid: false, hour: -1, minute: -1, dayMask: 0, fallbackDays: null };
  }

  const scheduleDays = node.scheduleDays;

  if (!scheduleDays || scheduleDays.length === 0) {
    return { valid: true, hour, minute, dayMask: 0x7f, fallbackDays: null };
  }

  let dayMask = 0;

  for (let i = 0; i < scheduleDays.length; i++) {
    const day = scheduleDays[i];

    if (day !== undefined && day >= 0 && day <= 6 && (day | 0) === day) {
      dayMask |= 1 << day;
    } else {
      return { valid: true, hour, minute, dayMask: 0, fallbackDays: scheduleDays };
    }
  }

  return { valid: true, hour, minute, dayMask, fallbackDays: null };
}

const EMPTY_NUMBERS: readonly number[] = [];
const EMPTY_STRINGS: string[] = [];

const NODE_UNVISITED = 0;
const NODE_VISITING = 1;
const NODE_FALSE = 2;
const NODE_TRUE = 3;

interface WorkflowPendingActionsHolder {
  map: Map<string, WorkflowActionDispatch> | null;
}

/**
 * Compiles the immutable graph and segment indexes once for repeated live evaluations.
 * Recreate this evaluator only when workflow topology or segment metadata changes.
 */
export function createWorkflowGraphEvaluator(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  segments: Segment[],
): (input: WorkflowGraphEvaluationInput) => WorkflowEvaluationSummary {
  const nodeCount = nodes.length;
  const nodeIndexById = new Map<string, number>();

  for (let i = 0; i < nodeCount; i++) {
    const node = nodes[i];
    if (node) nodeIndexById.set(node.id, i);
  }

  const segmentMap = new Map<string, Segment>();

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    if (segment) segmentMap.set(segment.id, segment);
  }

  const incomingLists: (number[] | undefined)[] = [];
  const compiledEdges: CompiledWorkflowEdge[] = [];

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (!edge) continue;
    const sourceIdx = nodeIndexById.get(edge.sourceId);
    const resolvedSourceIdx = sourceIdx === undefined ? -1 : sourceIdx;

    if (resolvedSourceIdx !== -1) {
      compiledEdges.push({ id: edge.id, sourceIdx: resolvedSourceIdx });
    }

    const targetIdx = nodeIndexById.get(edge.targetId);

    if (targetIdx !== undefined) {
      const list = incomingLists[targetIdx];

      if (list) list.push(resolvedSourceIdx);
      else incomingLists[targetIdx] = [resolvedSourceIdx];
    }
  }

  const compiledNodes: CompiledWorkflowNode[] = [];
  let hasScheduleTrigger = false;

  for (let i = 0; i < nodeCount; i++) {
    const node = nodes[i];
    if (!node) continue;
    const kindCode = resolveKindCode(node.kind);
    const rawIncoming = incomingLists[i];
    const incomingIndices = rawIncoming ?? EMPTY_NUMBERS;

    let scheduleValid = false;
    let scheduleHour = -1;
    let scheduleMinute = -1;
    let scheduleDayMask = 0;
    let scheduleFallbackDays: number[] | null = null;

    if (kindCode === KIND_TRIGGER_SCHEDULE) {
      hasScheduleTrigger = true;
      const sched = parseScheduleMetadata(node);
      scheduleValid = sched.valid;
      scheduleHour = sched.hour;
      scheduleMinute = sched.minute;
      scheduleDayMask = sched.dayMask;
      scheduleFallbackDays = sched.fallbackDays;
    }

    const actionMode = node.actionMode ?? "turn_on";
    const actionModeCode = resolveActionModeCode(actionMode);
    let segmentPin = "";
    let adcGuard: WorkflowNode["adcGuard"];
    let analogInputCondition: WorkflowNode["analogInputCondition"];
    let digitalInputExpectedState: boolean | undefined;
    let segmentActionable = false;
    let segmentActionKey = "";

    if (kindCode === KIND_SEGMENT && node.segmentId) {
      const segment = segmentMap.get(node.segmentId);

      if (segment?.pin) {
        segmentPin = segment.pin;
        if (isAnalogInputSegment(segment)) {
          analogInputCondition = node.analogInputCondition;
          adcGuard = node.adcGuard;
        }
        if (segment.type === "input" && typeof node.digitalInputExpectedState === "boolean") {
          digitalInputExpectedState = node.digitalInputExpectedState;
        } else if (
          segment.type === "gpio_toggle" &&
          actionModeCode === ACTION_MODE_CONDITION_ONLY &&
          typeof node.digitalOutputExpectedState === "boolean"
        ) {
          digitalInputExpectedState = node.digitalOutputExpectedState;
        }
        segmentActionable =
          actionModeCode !== ACTION_MODE_CONDITION_ONLY && !isReadOnlyInputSegment(segment);

        if (segmentActionable) {
          segmentActionKey = `${node.id}:${segment.pin}`;
        }
      }
    }

    let validMemberCount = 0;
    let groupMemberPins = EMPTY_STRINGS;
    let groupDispatchPins = EMPTY_STRINGS;
    let groupDispatchKeys = EMPTY_STRINGS;

    if (kindCode === KIND_GROUP && node.memberSegmentIds && node.memberSegmentIds.length > 0) {
      const memberIds = node.memberSegmentIds;
      const memberPins: string[] = [];
      const dispatchPins: string[] = [];
      const dispatchKeys: string[] = [];

      for (let m = 0; m < memberIds.length; m++) {
        const memberId = memberIds[m];
        const matched = memberId !== undefined ? segmentMap.get(memberId) : undefined;

        if (!matched || matched.type === "placeholder") continue;

        validMemberCount++;

        if (matched.pin) {
          memberPins.push(matched.pin);

          if (actionModeCode !== ACTION_MODE_CONDITION_ONLY && !isReadOnlyInputSegment(matched)) {
            dispatchPins.push(matched.pin);
            dispatchKeys.push(`${node.id}:${matched.pin}`);
          }
        }
      }

      groupMemberPins = memberPins;
      groupDispatchPins = dispatchPins;
      groupDispatchKeys = dispatchKeys;
    }

    compiledNodes[i] = {
      id: node.id,
      kindCode,
      incomingIndices,
      scheduleValid,
      scheduleHour,
      scheduleMinute,
      scheduleDayMask,
      scheduleFallbackDays,
      actionMode,
      actionModeCode,
      segmentPin,
      ...(node.conditionOutput !== undefined ? { conditionOutput: node.conditionOutput } : {}),
      ...(node.timeWindow !== undefined
        ? { timeWindow: compileWorkflowTimeWindow(node.timeWindow) }
        : {}),
      ...(digitalInputExpectedState !== undefined ? { digitalInputExpectedState } : {}),
      ...(adcGuard !== undefined ? { adcGuard } : {}),
      ...(analogInputCondition !== undefined ? { analogInputCondition } : {}),
      segmentActionable,
      segmentActionKey,
      validMemberCount,
      groupAllOn: node.groupEvalMode === "all_on",
      groupMemberPins,
      groupDispatchPins,
      groupDispatchKeys,
    };
  }

  // Reusable per-evaluator traversal buffer (zero GC per tick).
  const nodeState = new Int8Array(nodeCount);

  return ({
    pinsState,
    analogInputPercent,
    analogInputRaw,
    previousConditionMatches,
    manualPulseNodeIds,
    timerOutputs,
    nowDate,
  }: WorkflowGraphEvaluationInput): WorkflowEvaluationSummary => {
    nodeState.fill(NODE_UNVISITED);
    const nodeOutputs = new Map<string, boolean>();
    let conditionMatches: Map<string, boolean> | undefined;
    let hasConditionPulse = false;

    const resolveConditionOutput = (
      node: CompiledWorkflowNode,
      matches: boolean,
      gate: boolean,
    ) => {
      conditionMatches ??= new Map();
      conditionMatches.set(node.id, matches);
      const previous = previousConditionMatches?.get(node.id);
      const mode = node.conditionOutput;
      if (mode === undefined || mode === "level") return gate && matches;
      if (!gate || previous === undefined || previous === matches) return false;
      const pulse = mode === "change" || (matches ? mode === "enter" : mode === "exit");
      hasConditionPulse ||= pulse;
      return pulse;
    };
    const triggeredTimerIds: string[] = [];
    const pendingActionsHolder: WorkflowPendingActionsHolder = { map: null };

    let resolvedNow = nowDate;
    let nowDay = -1;
    let nowHour = -1;
    let nowMinute = -1;

    if (hasScheduleTrigger) {
      resolvedNow ??= new Date();
      nowDay = resolvedNow.getDay();
      nowHour = resolvedNow.getHours();
      nowMinute = resolvedNow.getMinutes();
    }

    const evalIndex = (idx: number): boolean => {
      const state = nodeState[idx];

      if (state === NODE_TRUE) return true;

      if (state === NODE_FALSE) return false;

      if (state === NODE_VISITING) return false;

      nodeState[idx] = NODE_VISITING;
      const compiled = compiledNodes[idx];
      if (!compiled) {
        nodeState[idx] = NODE_FALSE;
        return false;
      }
      const incoming = compiled.incomingIndices;
      const incomingLen = incoming.length;

      let anyIncomingTrue = false;
      let allIncomingTrue = incomingLen > 0;
      let firstIncomingTrue = false;

      for (let i = 0; i < incomingLen; i++) {
        const srcIdx = incoming[i];
        const value = srcIdx !== undefined && srcIdx !== -1 && evalIndex(srcIdx);

        if (i === 0 && value) firstIncomingTrue = true;

        if (value) {
          anyIncomingTrue = true;
        } else {
          allIncomingTrue = false;
        }
      }

      const hasIncoming = incomingLen > 0;
      let output = false;

      switch (compiled.kindCode) {
        case KIND_TRIGGER_MANUAL:
          output = manualPulseNodeIds !== undefined && manualPulseNodeIds.has(compiled.id);
          break;
        case KIND_TRIGGER_SCHEDULE:
          if (manualPulseNodeIds !== undefined && manualPulseNodeIds.has(compiled.id)) {
            output = true;
          } else if (
            compiled.scheduleValid &&
            nowHour === compiled.scheduleHour &&
            nowMinute === compiled.scheduleMinute
          ) {
            output =
              compiled.scheduleFallbackDays !== null
                ? compiled.scheduleFallbackDays.includes(nowDay)
                : ((1 << nowDay) & compiled.scheduleDayMask) !== 0;
          }

          break;
        case KIND_LOGIC_AND:
          if (compiled.timeWindow === undefined) {
            output = allIncomingTrue;
          } else if (compiled.timeWindow && (!hasIncoming || allIncomingTrue)) {
            resolvedNow ??= new Date();
            output = compiled.timeWindow(resolvedNow);
          }
          break;
        case KIND_LOGIC_OR:
          output = anyIncomingTrue;
          break;
        case KIND_LOGIC_NOT:
          output = hasIncoming && !firstIncomingTrue;
          break;
        case KIND_TIMER:
          if (anyIncomingTrue) {
            triggeredTimerIds.push(compiled.id);
          }

          output = timerOutputs !== undefined && Boolean(timerOutputs.get(compiled.id));
          break;
        case KIND_SEGMENT: {
          const pin = compiled.segmentPin;
          const currentPinState = pin.length > 0 && Boolean(pinsState[pin]);

          // Keep the original signal behavior for existing nodes without a configured filter.
          if (compiled.adcGuard !== undefined) {
            const guard = compiled.adcGuard;
            if (
              !guard ||
              !isMacroNumericOperator(guard.operator) ||
              (guard.unit !== "raw" && guard.unit !== "percent")
            )
              break;
            const raw = guard.unit === "raw";
            const max = raw ? getAdcMaxValue(guard.resolution) : 100;
            const sample = raw
              ? analogInputRaw?.[`${pin}:${guard.resolution}`]
              : analogInputPercent?.[pin];
            const valid = (value: unknown): value is number =>
              typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
            if (
              (!raw || clampAdcResolution(guard.resolution) === guard.resolution) &&
              valid(sample) &&
              valid(guard.value) &&
              ((guard.operator !== "between" && guard.operator !== "outside") ||
                valid(guard.maxValue))
            ) {
              output = resolveConditionOutput(
                compiled,
                compareNumericValue(sample, guard.operator, guard.value, guard.maxValue),
                !hasIncoming || anyIncomingTrue,
              );
            }
          } else if (compiled.analogInputCondition !== undefined) {
            const condition = compiled.analogInputCondition;
            const sample = analogInputPercent?.[pin];
            const margin = condition?.hysteresis ?? 0;
            const hold = previousConditionMatches?.get(compiled.id) === true ? margin : 0;
            const validSample =
              typeof sample === "number" && Number.isFinite(sample) && sample >= 0 && sample <= 100;
            const validMargin = Number.isInteger(margin) && margin >= 0 && margin <= 100;
            if (condition?.operator === "between_raw") {
              const { resolution, minValue, maxValue } = condition;
              const maxAdc = getAdcMaxValue(resolution);
              const raw = analogInputRaw?.[`${pin}:${resolution}`];
              if (
                resolution === clampAdcResolution(resolution) &&
                typeof raw === "number" &&
                Number.isInteger(raw) &&
                raw >= 0 &&
                raw <= maxAdc &&
                Number.isInteger(minValue) &&
                Number.isInteger(maxValue) &&
                minValue >= 0 &&
                minValue <= maxValue &&
                maxValue <= maxAdc &&
                Number.isInteger(margin) &&
                margin >= 0 &&
                margin <= Math.floor(maxAdc / 2)
              ) {
                output = resolveConditionOutput(
                  compiled,
                  raw >= minValue - hold && raw <= maxValue + hold,
                  !hasIncoming || anyIncomingTrue,
                );
              }
            } else if (condition && validSample && validMargin) {
              if (condition.operator === "between") {
                const { minPercent, maxPercent } = condition;
                if (
                  Number.isFinite(minPercent) &&
                  Number.isFinite(maxPercent) &&
                  minPercent >= 0 &&
                  maxPercent <= 100 &&
                  minPercent <= maxPercent
                ) {
                  output = resolveConditionOutput(
                    compiled,
                    sample >= minPercent - hold && sample <= maxPercent + hold,
                    !hasIncoming || anyIncomingTrue,
                  );
                }
              } else if (
                (condition.operator === "gte" || condition.operator === "lte") &&
                Number.isFinite(condition.percent) &&
                condition.percent >= 0 &&
                condition.percent <= 100
              ) {
                output = resolveConditionOutput(
                  compiled,
                  condition.operator === "gte"
                    ? sample >= condition.percent - hold
                    : sample <= condition.percent + hold,
                  !hasIncoming || anyIncomingTrue,
                );
              }
            }
          } else if (compiled.digitalInputExpectedState !== undefined) {
            const sample = pinsState[pin];
            if (Object.hasOwn(pinsState, pin) && typeof sample === "boolean") {
              output = resolveConditionOutput(
                compiled,
                sample === compiled.digitalInputExpectedState,
                !hasIncoming || anyIncomingTrue,
              );
            }
          } else if (hasIncoming && anyIncomingTrue && compiled.segmentActionable) {
            const modeCode = compiled.actionModeCode;

            const desired =
              modeCode === ACTION_MODE_TURN_OFF
                ? false
                : modeCode === ACTION_MODE_TOGGLE
                  ? !currentPinState
                  : true;

            if (pendingActionsHolder.map === null) {
              pendingActionsHolder.map = new Map<string, WorkflowActionDispatch>();
            }

            pendingActionsHolder.map.set(compiled.segmentActionKey, {
              nodeId: compiled.id,
              targetPin: pin,
              actionMode: compiled.actionMode,
              actionOn: desired,
            });

            output = modeCode === ACTION_MODE_TOGGLE ? currentPinState : desired;
          } else {
            output = currentPinState;
          }

          break;
        }

        case KIND_GROUP: {
          const validMemberCount = compiled.validMemberCount;

          if (
            hasIncoming &&
            anyIncomingTrue &&
            compiled.actionModeCode !== ACTION_MODE_CONDITION_ONLY
          ) {
            const desired = compiled.actionModeCode !== ACTION_MODE_TURN_OFF;
            const dispatchPins = compiled.groupDispatchPins;

            if (dispatchPins.length > 0) {
              if (pendingActionsHolder.map === null) {
                pendingActionsHolder.map = new Map<string, WorkflowActionDispatch>();
              }

              const dispatchKeys = compiled.groupDispatchKeys;

              for (let m = 0; m < dispatchPins.length; m++) {
                const dispatchKey = dispatchKeys[m];
                const dispatchPin = dispatchPins[m];
                if (dispatchKey === undefined || dispatchPin === undefined) continue;
                pendingActionsHolder.map.set(dispatchKey, {
                  nodeId: compiled.id,
                  targetPin: dispatchPin,
                  actionMode: compiled.actionMode,
                  actionOn: desired,
                });
              }
            }

            output = validMemberCount > 0 ? desired : false;
          } else if (validMemberCount === 0) {
            output = false;
          } else {
            const memberPins = compiled.groupMemberPins;

            if (compiled.groupAllOn) {
              let allOn = memberPins.length === validMemberCount;

              if (allOn) {
                for (let m = 0; m < memberPins.length; m++) {
                  const memberPin = memberPins[m];
                  if (memberPin === undefined || !pinsState[memberPin]) {
                    allOn = false;
                    break;
                  }
                }
              }

              output = allOn;
            } else {
              let anyOn = false;

              for (let m = 0; m < memberPins.length; m++) {
                const memberPin = memberPins[m];
                if (memberPin !== undefined && pinsState[memberPin]) {
                  anyOn = true;
                  break;
                }
              }

              output = anyOn;
            }
          }

          break;
        }
      }

      nodeState[idx] = output ? NODE_TRUE : NODE_FALSE;
      nodeOutputs.set(compiled.id, output);

      return output;
    };

    for (let i = 0; i < nodeCount; i++) {
      if (nodeState[i] === NODE_UNVISITED) {
        evalIndex(i);
      }
    }

    const activeEdgeIds = new Set<string>();

    for (let i = 0; i < compiledEdges.length; i++) {
      const edge = compiledEdges[i];

      if (edge && nodeState[edge.sourceIdx] === NODE_TRUE) {
        activeEdgeIds.add(edge.id);
      }
    }

    return {
      nodeOutputs,
      ...(conditionMatches !== undefined ? { conditionMatches } : {}),
      hasConditionPulse,
      activeEdgeIds,
      pendingActions:
        pendingActionsHolder.map !== null ? Array.from(pendingActionsHolder.map.values()) : [],
      triggeredTimerIds,
    };
  };
}

export function evaluateWorkflowGraph(options: EvaluateWorkflowOptions): WorkflowEvaluationSummary {
  return createWorkflowGraphEvaluator(
    options.workflow.nodes,
    options.workflow.edges,
    options.segments,
  )(options);
}
