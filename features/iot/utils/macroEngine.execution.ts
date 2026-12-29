import type { Macro } from "@/features/iot/services/config/types";
import {
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  MAX_ANALOG_OUTPUT_VALUE,
} from "@/features/iot/utils/analogOutput";
import {
  normalizeMacroHttpRequest,
  resolveAnalogSegmentMacroDispatch,
} from "@/features/iot/utils/macroActionHelpers";
import { isJsonString } from "@/lib/json";
import { buildSegmentPinIndex, getMacroActionConditions } from "./macroEngine.conditions";
import { evaluateMacroConditionList } from "./macroEngine.evaluate";
import type {
  MacroAnalogDispatchAction,
  MacroBlockedAction,
  MacroDigitalDispatchAction,
  MacroEvaluationContext,
  MacroExecutionPlan,
  MacroHttpDispatchAction,
} from "./macroEngine.types";

export function evaluateMacroExecution(
  macro: Macro,
  context: MacroEvaluationContext,
): MacroExecutionPlan {
  const segmentByPin = buildSegmentPinIndex(context.segments);

  const resolvedByPin = new Map<
    string,
    | { kind: "digital"; targetPin: string; actionOn: boolean }
    | { kind: "analog"; targetPin: string; targetValue: number; actionOn: boolean }
  >();

  const blockedActions: MacroBlockedAction[] = [];
  const httpActions: MacroHttpDispatchAction[] = [];
  const scheduledActions: NonNullable<MacroExecutionPlan["scheduledActions"]> = [];
  const runningAnalogByPin = new Map<string, number>();
  const runningBoolByPin = new Map<string, boolean>();
  let passedCount = 0;
  const actions = macro.actions;

  for (let i = 0; i < actions.length; i++) {
    const rawAction = actions[i];
    if (!rawAction) continue;

    const actionType = rawAction.actionType ?? 0;

    const needsDashboardRuntime =
      actionType !== 0 || rawAction.analogMode === "effect" || rawAction.actionKind === "notify";

    if (rawAction.actionKind === "http") {
      const httpCfg = normalizeMacroHttpRequest(rawAction.httpRequest);

      if (!httpCfg?.url) continue;
      const actionLabel = httpCfg.label || `${httpCfg.method} ${httpCfg.url}`;
      const conds = getMacroActionConditions(rawAction);

      if (conds.length > 0) {
        const evalResult = evaluateMacroConditionList(
          conds,
          rawAction.conditionLogic,
          context,
          actionLabel,
          segmentByPin,
        );

        if (!evalResult.passed) {
          blockedActions.push({
            action: rawAction,
            index: i,
            message: evalResult.message || `شرط اجرای درخواست «${actionLabel}» برقرار نیست.`,
          });
          continue;
        }
      }

      passedCount += 1;

      if (needsDashboardRuntime) {
        scheduledActions.push({
          index: i,
          action: { ...rawAction, httpRequest: httpCfg },
        });
      } else {
        httpActions.push({ index: i, request: httpCfg });
      }

      continue;
    }

    if (rawAction.actionKind === "notify") {
      const notifyMessage = String(rawAction.notifyMessage ?? "")
        .trim()
        .slice(0, 200);

      if (!notifyMessage) continue;
      const conditions = getMacroActionConditions(rawAction);

      if (conditions.length > 0) {
        const evalResult = evaluateMacroConditionList(
          conditions,
          rawAction.conditionLogic,
          context,
          notifyMessage,
          segmentByPin,
        );

        if (!evalResult.passed) {
          blockedActions.push({
            action: rawAction,
            index: i,
            message: evalResult.message || "شرط نمایش اعلان برقرار نیست.",
          });
          continue;
        }
      }

      passedCount += 1;
      scheduledActions.push({ index: i, action: rawAction });
      continue;
    }

    const rawTargetPin = rawAction.targetPin;
    const targetPin = isJsonString(rawTargetPin) ? rawTargetPin.trim() : "";

    if (!targetPin) continue;

    const targetSeg = segmentByPin.get(targetPin);
    const actionConditions = getMacroActionConditions(rawAction);

    if (actionConditions.length > 0) {
      const targetTitle = targetSeg?.title ?? `GPIO ${targetPin}`;

      const evalResult = evaluateMacroConditionList(
        actionConditions,
        rawAction.conditionLogic,
        context,
        targetTitle,
        segmentByPin,
      );

      if (!evalResult.passed) {
        blockedActions.push({
          action: rawAction,
          index: i,
          message: evalResult.message || `شرط اجرای عملیات روی «${targetTitle}» برقرار نیست.`,
        });
        continue;
      }
    }

    passedCount += 1;

    if (needsDashboardRuntime) {
      scheduledActions.push({ index: i, action: rawAction });
      continue;
    }

    if (targetSeg && isAnalogOutputSegment(targetSeg)) {
      resolvedByPin.set(
        targetPin,
        resolveAnalogSegmentMacroDispatch(
          rawAction,
          targetPin,
          targetSeg,
          context,
          runningAnalogByPin,
          runningBoolByPin,
        ),
      );
      continue;
    }

    if (hasExplicitAnalogTargetValue(rawAction.targetValue)) {
      const clampedDuty = Math.min(
        MAX_ANALOG_OUTPUT_VALUE,
        Math.max(0, Math.round(rawAction.targetValue)),
      );

      resolvedByPin.set(targetPin, {
        kind: "analog",
        targetPin,
        targetValue: clampedDuty,
        actionOn: clampedDuty > 0,
      });
    } else {
      resolvedByPin.set(targetPin, {
        kind: "digital",
        targetPin,
        actionOn: Boolean(rawAction.actionOn),
      });
    }
  }

  const digitalActions: MacroDigitalDispatchAction[] = [];
  const analogActions: MacroAnalogDispatchAction[] = [];

  for (const item of resolvedByPin.values()) {
    if (item.kind === "analog") {
      analogActions.push({
        targetPin: item.targetPin,
        targetValue: item.targetValue,
        actionOn: item.actionOn,
      });
    } else {
      digitalActions.push({
        targetPin: item.targetPin,
        actionOn: item.actionOn,
      });
    }
  }

  return {
    digitalActions,
    analogActions,
    httpActions,
    scheduledActions,
    blockedActions,
    passedCount,
    blockedCount: blockedActions.length,
  };
}
