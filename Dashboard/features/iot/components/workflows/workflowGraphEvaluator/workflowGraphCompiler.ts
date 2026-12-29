/**
 * @file features/iot/components/workflows/workflowGraphEvaluator/workflowGraphCompiler.ts
 * @description Compiles workflow nodes, edges and segment metadata into lookup structures.
 */

import type { Segment } from "@/features/iot/hooks/store/types";
import {
  isAnalogInputSegment,
  isReadOnlyInputSegment,
} from "@/features/iot/utils/analogInput";
import { compileWorkflowTimeWindow } from "../workflowTimeWindow";
import type {
  WorkflowActionDispatch,
  WorkflowEdge,
  WorkflowNode,
} from "../workflowTypes";
import { parseScheduleMetadata } from "./workflowScheduleParser";

export const KIND_TRIGGER_MANUAL = 0;
export const KIND_TRIGGER_SCHEDULE = 1;
export const KIND_LOGIC_AND = 2;
export const KIND_LOGIC_OR = 3;
export const KIND_LOGIC_NOT = 4;
export const KIND_TIMER = 5;
export const KIND_SEGMENT = 6;
export const KIND_GROUP = 7;

export const ACTION_MODE_TURN_ON = 0;
export const ACTION_MODE_TURN_OFF = 1;
export const ACTION_MODE_TOGGLE = 2;
export const ACTION_MODE_CONDITION_ONLY = 3;

export interface CompiledWorkflowNode {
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

export interface CompiledWorkflowEdge {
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

const EMPTY_NUMBERS: readonly number[] = [];
const EMPTY_STRINGS: string[] = [];

export interface CompiledWorkflowGraph {
  compiledNodes: CompiledWorkflowNode[];
  compiledEdges: CompiledWorkflowEdge[];
  nodeCount: number;
  hasScheduleTrigger: boolean;
}

/** Compiles nodes, edges and segment lookups once for repeated live evaluations. */
export function compileWorkflowGraph(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  segments: Segment[],
): CompiledWorkflowGraph {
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

  return { compiledNodes, compiledEdges, nodeCount, hasScheduleTrigger };
}
