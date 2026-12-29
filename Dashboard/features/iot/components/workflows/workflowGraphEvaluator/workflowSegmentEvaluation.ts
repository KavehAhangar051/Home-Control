/**
 * @file features/iot/components/workflows/workflowGraphEvaluator/workflowSegmentEvaluation.ts
 * @description Evaluates segment nodes for analog, digital, ADC guard and action dispatch cases.
 */

import {
  clampAdcResolution,
  getAdcMaxValue,
} from "@/features/iot/utils/analogInput";
import {
  compareNumericValue,
  isMacroNumericOperator,
} from "@/features/iot/utils/macroEngine.conditions";
import type { WorkflowActionDispatch } from "../workflowTypes";
import {
  ACTION_MODE_TOGGLE,
  ACTION_MODE_TURN_OFF,
  type CompiledWorkflowNode,
} from "./workflowGraphCompiler";

export interface WorkflowPendingActionsHolder {
  map: Map<string, WorkflowActionDispatch> | null;
}

export interface SegmentEvaluationContext {
  pinsState: Record<string, boolean>;
  analogInputPercent?: Record<string, number> | undefined;
  analogInputRaw?: Record<string, number> | undefined;
  previousConditionMatches?: ReadonlyMap<string, boolean> | undefined;
  resolveConditionOutput: (
    node: CompiledWorkflowNode,
    matches: boolean,
    gate: boolean,
  ) => boolean;
  pendingActions: WorkflowPendingActionsHolder;
}

function isValidAdcSample(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
}

/** Evaluates one compiled segment node and queues its action when it should run. */
export function evaluateSegmentNode(
  compiled: CompiledWorkflowNode,
  hasIncoming: boolean,
  anyIncomingTrue: boolean,
  context: SegmentEvaluationContext,
): boolean {
  const {
    pinsState,
    analogInputPercent,
    analogInputRaw,
    previousConditionMatches,
    resolveConditionOutput,
    pendingActions,
  } = context;
  let output = false;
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
      return false;
    const raw = guard.unit === "raw";
    const max = raw ? getAdcMaxValue(guard.resolution) : 100;
    const sample = raw
      ? analogInputRaw?.[`${pin}:${guard.resolution}`]
      : analogInputPercent?.[pin];
    if (
      (!raw || clampAdcResolution(guard.resolution) === guard.resolution) &&
      isValidAdcSample(sample, max) &&
      isValidAdcSample(guard.value, max) &&
      ((guard.operator !== "between" && guard.operator !== "outside") ||
        isValidAdcSample(guard.maxValue, max))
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

    if (pendingActions.map === null) {
      pendingActions.map = new Map<string, WorkflowActionDispatch>();
    }

    pendingActions.map.set(compiled.segmentActionKey, {
      nodeId: compiled.id,
      targetPin: pin,
      actionMode: compiled.actionMode,
      actionOn: desired,
    });

    output = modeCode === ACTION_MODE_TOGGLE ? currentPinState : desired;
  } else {
    output = currentPinState;
  }

  return output;
}
