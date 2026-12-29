/**
 * @file features/settings/components/conditions-section/conditionFlowGraph/flowGraphCompile.ts
 * @description Compiles a condition flow graph back into a segment rule.
 */

import type {
  AnalogRangeAction,
  AnalogRangeProportionalAction,
  AnalogRangeRule,
  ConditionLogic,
  RuleAction,
  RuleGuardCondition,
  Segment,
  SegmentRule,
} from "@/features/iot";

import {
  isAnalogInputSegment,
  isDigitalSensorInput,
  MAX_ANALOG_RANGE_ACTIONS_PER_EDGE,
  MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS,
  MAX_ANALOG_RANGE_RULES,
  MAX_RULE_ACTIONS_PER_SIDE,
} from "@/features/iot";

import type {
  ConditionFlowGraph,
  FlowAnalogRangeData,
  FlowDigitalStateData,
  FlowEdge,
  FlowGuardData,
  FlowOutputData,
  FlowTimerData,
} from "./flowGraphTypes";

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
