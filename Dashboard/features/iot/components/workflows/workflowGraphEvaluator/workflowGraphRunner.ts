/**
 * @file features/iot/components/workflows/workflowGraphEvaluator/workflowGraphRunner.ts
 * @description Executes a compiled workflow graph for one input using reusable traversal state.
 */

import type {
  WorkflowActionDispatch,
  WorkflowEvaluationSummary,
  WorkflowGraphEvaluationInput,
} from "../workflowTypes";
import {
  ACTION_MODE_CONDITION_ONLY,
  ACTION_MODE_TURN_OFF,
  type CompiledWorkflowGraph,
  type CompiledWorkflowNode,
  KIND_GROUP,
  KIND_LOGIC_AND,
  KIND_LOGIC_NOT,
  KIND_LOGIC_OR,
  KIND_SEGMENT,
  KIND_TIMER,
  KIND_TRIGGER_MANUAL,
  KIND_TRIGGER_SCHEDULE,
} from "./workflowGraphCompiler";
import {
  evaluateSegmentNode,
  type SegmentEvaluationContext,
  type WorkflowPendingActionsHolder,
} from "./workflowSegmentEvaluation";

const NODE_UNVISITED = 0;
const NODE_VISITING = 1;
const NODE_FALSE = 2;
const NODE_TRUE = 3;

/** Runs one evaluation with a compiled graph and reusable node-state buffer. */
export function runWorkflowEvaluation(
  compiledGraph: CompiledWorkflowGraph,
  nodeState: Int8Array,
  input: WorkflowGraphEvaluationInput,
): WorkflowEvaluationSummary {
  const {
    pinsState,
    analogInputPercent,
    analogInputRaw,
    previousConditionMatches,
    manualPulseNodeIds,
    timerOutputs,
    nowDate,
  } = input;
  const { compiledNodes, compiledEdges, nodeCount, hasScheduleTrigger } = compiledGraph;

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
  const segmentContext: SegmentEvaluationContext = {
    pinsState,
    analogInputPercent,
    analogInputRaw,
    previousConditionMatches,
    resolveConditionOutput,
    pendingActions: pendingActionsHolder,
  };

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
      case KIND_SEGMENT:
        output = evaluateSegmentNode(compiled, hasIncoming, anyIncomingTrue, segmentContext);
        break;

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
}
