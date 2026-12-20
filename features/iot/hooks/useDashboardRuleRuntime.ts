"use client";

import { useEffect, useRef } from "react";
import type {
  AnalogRangeAction,
  AnalogRangeRule,
  ConditionLogic,
  RuleAction,
  RuleGuardCondition,
  Segment,
  UiToastType,
} from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { isAnalogInputSegment, isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";
import { isDigitalSensorInput } from "@/features/iot/utils/digitalInput";
import {
  clearDashboardInputEvents,
  recordDashboardInputTransition,
} from "@/features/iot/utils/dashboardInputEvents";
import {
  clampAnalogValue,
  clampPwmResolution,
  getAnalogMaxDuty,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import {
  type AnalogRangeActionLike,
  getAnalogRangeActions,
} from "@/features/iot/utils/analogRangeActions";
import type { MacroSegmentSnapshot } from "@/features/iot/utils/conditionValidation";
import { evaluateMacroConditionList } from "@/features/iot/utils/macroEngine.evaluate";
import { canBridgeUserControlPin, getActiveAuthUserSnapshot } from "@/lib/authSessionBridge";
import type { CommandOrigin } from "@/lib/iot/safety-boundary/types";

interface DashboardRuleRuntimeOptions {
  handleSetPinState: (
    pin: string,
    state: boolean,
    origin: CommandOrigin,
    preventMqtt?: boolean,
  ) => Promise<boolean>;
  handleSetPinAnalogValue: (
    pin: string,
    value: number,
    origin: CommandOrigin,
  ) => Promise<boolean>;
}

interface ActiveTimerEntry {
  intervalId?: ReturnType<typeof setInterval>;
  timeoutId?: ReturnType<typeof setTimeout>;
}

interface EvaluableDashboardAction {
  actionKind?: "segment" | "http" | "notify";
  actionType?: number;
  delay?: number;
  periodicIntervalSec?: number;
  targetPin: string;
  actionOn: boolean;
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power" | "effect";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  notifyMessage?: string;
  notifyTone?: UiToastType;
  conditions?: RuleGuardCondition[];
  conditionLogic?: ConditionLogic;
}

const DEFAULT_PERIODIC_INTERVAL_SEC = 1;
const DEFAULT_PERIODIC_DURATION_SEC = 10;
const MAX_PERIODIC_SEC = 3600;

function isDashboardHandledAction(action: {
  actionKind?: "segment" | "http" | "notify";
  actionType?: number;
}): boolean {
  return action.actionKind === "notify";
}

function clampPeriodicSec(raw: number | undefined, fallback: number): number {
  if (!Number.isFinite(raw)) return fallback;

  return Math.min(MAX_PERIODIC_SEC, Math.max(1, Math.round(raw!)));
}

function resolveNotifyTone(raw?: UiToastType): UiToastType {
  if (raw === "success" || raw === "warning" || raw === "error" || raw === "info") {
    return raw;
  }

  return "info";
}

function buildSegmentByPinMap(segments: readonly Segment[]): Map<string, MacroSegmentSnapshot> {
  const map = new Map<string, MacroSegmentSnapshot>();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const pin = seg.pin.trim();

    if (pin && seg.type !== "placeholder") {
      map.set(pin, seg);
    }
  }

  return map;
}

function toEvaluableAction(action: RuleAction): EvaluableDashboardAction {
  return action;
}

function toEvaluableRangeAction(
  action: AnalogRangeAction | AnalogRangeActionLike,
): EvaluableDashboardAction {
  return {
    actionKind: action.actionKind,
    actionType: action.actionType,
    delay: action.delay,
    periodicIntervalSec: action.periodicIntervalSec,
    targetPin: String(action.targetPin ?? ""),
    actionOn: Boolean(action.actionState),
    targetValue: action.targetValue,
    analogMode: action.analogMode,
    stepDelta: action.stepDelta,
    stepUnit: action.stepUnit,
    powerToggle: action.powerToggle,
    notifyMessage: action.notifyMessage,
    notifyTone: action.notifyTone,
  };
}

function isRangeMatch(
  range: AnalogRangeRule,
  value: number,
  wasInside: boolean,
): boolean {
  const lo = Math.min(range.minValue, range.maxValue);
  const hi = Math.max(range.minValue, range.maxValue);
  const h = Math.max(0, range.hysteresis ?? 0);

  if (wasInside) {
    return value >= lo - h && value <= hi + h;
  }

  return value >= lo && value <= hi;
}

function clearTimerEntry(entry: ActiveTimerEntry | undefined): void {
  if (!entry) return;

  if (entry.intervalId !== undefined) clearInterval(entry.intervalId);

  if (entry.timeoutId !== undefined) clearTimeout(entry.timeoutId);
}

/**
 * Executes Dashboard-only `notify` toast rule actions (immediate, delayed, and periodic)
 * on live digital/analog input state transitions. Hardware actions including periodic timers
 * run natively on the ESP32 firmware.
 */
export function useDashboardRuleRuntime({
  handleSetPinState,
  handleSetPinAnalogValue,
}: DashboardRuleRuntimeOptions): void {
  const handlersRef = useRef({ handleSetPinState, handleSetPinAnalogValue });

  useEffect(() => {
    handlersRef.current = { handleSetPinState, handleSetPinAnalogValue };
  }, [handleSetPinState, handleSetPinAnalogValue]);

  useEffect(() => {
    const prevDigitalByPin = new Map<string, boolean>();
    const prevAnalogRangeState = new Map<string, boolean>();
    const activeTimers = new Map<string, ActiveTimerEntry>();
    let isBootstrapped = false;

    const cancelTimer = (key: string): void => {
      const existing = activeTimers.get(key);

      if (!existing) return;
      clearTimerEntry(existing);
      activeTimers.delete(key);
    };

    const executeSingleAction = (action: EvaluableDashboardAction): void => {
      const store = useIoTStore.getState();

      if (action.actionKind === "notify") {
        const message = (action.notifyMessage ?? "").trim().slice(0, 200);

        if (message) {
          store.showToast(message, resolveNotifyTone(action.notifyTone));
        }

        return;
      }

      if (action.actionKind === "http") return;

      const targetPin = action.targetPin.trim();

      if (!targetPin) return;

      const user = getActiveAuthUserSnapshot();

      if (!canBridgeUserControlPin(user, targetPin, store.segments, store.compositeDevices)) {
        return;
      }

      const targetSeg = store.segments.find(
        (seg) => seg.type !== "placeholder" && seg.pin.trim() === targetPin,
      );

      if (!targetSeg || isReadOnlyInputSegment(targetSeg)) return;

      if (isAnalogOutputSegment(targetSeg)) {
        const resolution = clampPwmResolution(
          store.pinsPwmResolution[targetPin] ?? targetSeg.pwmResolution,
        );

        const maxDuty = getAnalogMaxDuty(resolution);
        const currentDuty = store.pinsAnalogValue[targetPin] ?? targetSeg.analogValue ?? 0;
        const currentOn = store.pinsState[targetPin] ?? currentDuty > 0;
        const mode = action.analogMode ?? (hasExplicitAnalogTargetValue(action.targetValue) ? "set" : "power");
        let nextDuty = currentDuty;

        if (mode === "set" && hasExplicitAnalogTargetValue(action.targetValue)) {
          nextDuty = clampAnalogValue(action.targetValue, resolution);
        } else if (mode === "step") {
          const deltaRaw =
            action.stepUnit === "raw"
              ? (action.stepDelta ?? 0)
              : Math.round(((action.stepDelta ?? 0) / 100) * maxDuty);

          nextDuty = clampAnalogValue(currentDuty + deltaRaw, resolution);
        } else if (mode === "power") {
          const desiredOn = action.powerToggle ? !currentOn : Boolean(action.actionOn);

          if (desiredOn) {
            const restored = targetSeg.lastNonZeroValue ?? percentToAnalogDuty(100, resolution);
            nextDuty = restored > 0 ? clampAnalogValue(restored, resolution) : maxDuty;
          } else {
            nextDuty = 0;
          }
        } else {
          return;
        }

        void handlersRef.current.handleSetPinAnalogValue(targetPin, nextDuty, "automation");

        return;
      }

      const currentState = Boolean(store.pinsState[targetPin]);
      const nextState = action.powerToggle ? !currentState : Boolean(action.actionOn);
      void handlersRef.current.handleSetPinState(targetPin, nextState, "automation");
    };

    const scheduleDashboardAction = (
      timerKey: string,
      action: EvaluableDashboardAction,
      sourceTitle: string,
      inheritedConditions?: readonly RuleGuardCondition[],
      inheritedLogic?: ConditionLogic,
    ): void => {
      if (!isDashboardHandledAction(action)) return;

      const store = useIoTStore.getState();
      const conditions = action.conditions ?? inheritedConditions;
      const logic = action.conditionLogic ?? inheritedLogic;

      if (conditions && conditions.length > 0) {
        const segmentByPin = buildSegmentByPinMap(store.segments);

        const result = evaluateMacroConditionList(
          conditions.map((c) => ({ ...c, failureMessage: "" })),
          logic,
          {
            segments: store.segments,
            pinsState: store.pinsState,
            pinsAnalogValue: store.pinsAnalogValue,
            pinsPwmResolution: store.pinsPwmResolution,
          },
          sourceTitle,
          segmentByPin,
        );

        if (!result.passed) return;
      }

      cancelTimer(timerKey);

      const actionType = action.actionType ?? 0;

      if (actionType === 3) {
        const intervalSec = clampPeriodicSec(
          action.periodicIntervalSec,
          DEFAULT_PERIODIC_INTERVAL_SEC,
        );

        const durationSec = Math.max(
          intervalSec,
          clampPeriodicSec(action.delay, DEFAULT_PERIODIC_DURATION_SEC),
        );

        const intervalMs = intervalSec * 1000;
        const maxTicks = Math.max(1, Math.ceil(durationSec / intervalSec));
        let ticksSent = 1;

        executeSingleAction(action);

        if (maxTicks <= 1) return;

        const entry: ActiveTimerEntry = {};
        entry.intervalId = setInterval(() => {
          ticksSent += 1;
          executeSingleAction(action);

          if (ticksSent >= maxTicks) {
            cancelTimer(timerKey);
          }
        }, intervalMs);

        entry.timeoutId = setTimeout(() => {
          cancelTimer(timerKey);
        }, durationSec * 1000 + 250);

        activeTimers.set(timerKey, entry);

        return;
      }

      if (action.actionKind === "notify" && actionType === 1) {
        const delaySec = Math.min(60, Math.max(1, Math.round(action.delay ?? 1)));

        const entry: ActiveTimerEntry = {
          timeoutId: setTimeout(() => {
            activeTimers.delete(timerKey);
            executeSingleAction(action);
          }, delaySec * 1000),
        };

        activeTimers.set(timerKey, entry);

        return;
      }

      executeSingleAction(action);
    };

    const evaluateStateSnapshot = (
      segments: readonly Segment[],
      pinsState: Readonly<Record<string, boolean>>,
      pinsAnalogValue: Readonly<Record<string, number>>,
    ): void => {
      const seenDigitalPins = new Set<string>();
      const seenRangeKeys = new Set<string>();

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];

        if (seg.type === "placeholder" || !isReadOnlyInputSegment(seg)) continue;

        const pin = seg.pin.trim();

        if (!pin) continue;

        if (isAnalogInputSegment(seg)) {
          const ranges = seg.rule?.analogRanges;

          if (!ranges?.length || !Object.hasOwn(pinsAnalogValue, pin)) continue;

          const currentVal = pinsAnalogValue[pin];

          for (let rIdx = 0; rIdx < ranges.length; rIdx++) {
            const range = ranges[rIdx];

            if (range.enabled === false) continue;

            const rangeKey = `${seg.id}:r:${rIdx}:${range.minValue}:${range.maxValue}`;
            seenRangeKeys.add(rangeKey);
            const wasInside = prevAnalogRangeState.get(rangeKey);
            const isInside = isRangeMatch(range, currentVal, wasInside === true);
            prevAnalogRangeState.set(rangeKey, isInside);

            if (!isBootstrapped || wasInside === undefined || wasInside === isInside) continue;

            const edge = isInside ? "enter" : "exit";
            const actions = getAnalogRangeActions(range, edge);

            for (let aIdx = 0; aIdx < actions.length; aIdx++) {
              const act = toEvaluableRangeAction(actions[aIdx]);

              if (!isDashboardHandledAction(act)) continue;

              scheduleDashboardAction(
                `${rangeKey}:${edge}:${aIdx}`,
                act,
                seg.title,
                range.conditions,
                range.conditionLogic,
              );
            }
          }

          continue;
        }

        if (!Object.hasOwn(pinsState, pin)) continue;

        seenDigitalPins.add(pin);
        const nextHigh = Boolean(pinsState[pin]);
        const prevHigh = prevDigitalByPin.get(pin);
        prevDigitalByPin.set(pin, nextHigh);

        if (!isBootstrapped || prevHigh === undefined || prevHigh === nextHigh) continue;

        recordDashboardInputTransition(
          pin,
          nextHigh,
          Date.now(),
          isDigitalSensorInput(seg.type, seg.digitalInputSource),
          seg.mode === "push",
        );

        const side = nextHigh ? "high" : "low";
        const actions = nextHigh ? seg.rule?.highActions : seg.rule?.lowActions;

        if (!actions?.length) continue;

        for (let aIdx = 0; aIdx < actions.length; aIdx++) {
          const act = toEvaluableAction(actions[aIdx]);

          if (!isDashboardHandledAction(act)) continue;

          scheduleDashboardAction(`${seg.id}:${side}:${aIdx}`, act, seg.title);
        }
      }

      for (const pin of prevDigitalByPin.keys()) {
        if (!seenDigitalPins.has(pin)) prevDigitalByPin.delete(pin);
      }

      for (const key of prevAnalogRangeState.keys()) {
        if (!seenRangeKeys.has(key)) prevAnalogRangeState.delete(key);
      }

      isBootstrapped = true;
    };

    const initial = useIoTStore.getState();
    evaluateStateSnapshot(initial.segments, initial.pinsState, initial.pinsAnalogValue);

    const unsubscribe = useIoTStore.subscribe((state, prevState) => {
      if (
        state.pinsState === prevState.pinsState &&
        state.pinsAnalogValue === prevState.pinsAnalogValue &&
        state.segments === prevState.segments
      ) {
        return;
      }

      evaluateStateSnapshot(state.segments, state.pinsState, state.pinsAnalogValue);
    });

    return () => {
      unsubscribe();
      clearDashboardInputEvents();

      for (const entry of activeTimers.values()) {
        clearTimerEntry(entry);
      }

      activeTimers.clear();
    };
  }, []);
}
