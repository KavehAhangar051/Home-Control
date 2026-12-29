/**
 * @file features/settings/components/conditions-section/conditionFlowGraph/flowGraphFactory.ts
 * @description Creates flow nodes from drag payloads and graph bounds.
 */

import type {
  Segment,
} from "@/features/iot";

import {
  clampAdcResolution,
  clampPwmResolution,
  getAdcMaxValue,
  isAnalogInputSegment,
  isAnalogOutputSegment,
  isReadOnlyInputSegment,
  percentToAnalogDuty,
} from "@/features/iot";

import type {
  ConditionFlowGraph,
  ConditionPaletteDragPayload,
  FlowAnalogRangeData,
  FlowDigitalStateData,
  FlowGuardData,
  FlowInputData,
  FlowNode,
  FlowOutputData,
  FlowTimerData,
} from "./flowGraphTypes";

import {
  createFlowId,
  getFlowNodeDimensions,
} from "./flowGraphNodes";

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
