/**
 * @file features/settings/components/conditions-section/conditionFlowGraph/flowGraphHydration.ts
 * @description Builds a condition flow graph from a segment rule.
 */

import type {
  AnalogRangeAction,
  AnalogRangeProportionalAction,
  RuleAction,
  Segment,
  SegmentRule,
} from "@/features/iot";

import {
  isAnalogInputSegment,
  isDigitalSensorInput,
  normalizeAnalogRangeRuleActions,
} from "@/features/iot";

import type {
  ConditionFlowGraph,
  FlowAnalogRangeData,
  FlowDigitalStateData,
  FlowEdge,
  FlowGuardData,
  FlowInputData,
  FlowNode,
  FlowOutputData,
  FlowTimerData,
} from "./flowGraphTypes";

import {
  getFlowNodeDimensions,
} from "./flowGraphNodes";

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
