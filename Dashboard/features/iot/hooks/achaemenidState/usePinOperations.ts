"use client";

import { finishPinFeedback, setPinFeedback } from "./pinFeedback";

import { useCallback, useEffect, useRef } from "react";
import type { Macro, UiToastAction, UiToastType } from "@/features/iot/hooks/store/types";
import type { MacroAction } from "@/features/iot/services/config/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { defaultDeviceSyncGateway } from "@/features/iot/services/deviceGatewayAdapter";
import { onMqttStateChange } from "@/features/iot/services/mqtt/client";
import type { IDeviceSyncPort } from "@/features/iot/services/ports";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";
import {
  analogDutyToPercent,
  clampAnalogValue,
  clampPwmResolution,
  getAnalogMaxDuty,
  isAnalogOutputSegment,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";
import { getCompositeDeviceMemberIds } from "@/features/iot/utils/compositeDevices.usage";
import { getDashboardInputEvents } from "@/features/iot/utils/dashboardInputEvents";
import { EFFECT_PEAK_CURRENT, normalizeRuleEffectConfig } from "@/features/iot/utils/outputDevice";
import { normalizeMacroHttpRequest } from "@/features/iot/utils/macroActionHelpers";
import type { MacroExecutionPlan } from "@/features/iot/utils/macroEngine";
import {
  canBridgeUserControlPin,
  canBridgeUserExecuteMacro,
  getActiveAuthUserSnapshot,
  reportAuthAuditEvent,
} from "@/lib/authSessionBridge";
import { isJsonNumber } from "@/lib/json";
import { notifyWhenBackgrounded } from "@/lib/permissions";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { readKvSync } from "@/lib/localDb/indexedKv";

import type { CommandOrigin } from "@/lib/iot/types";

type MacroTimerHandle = ReturnType<typeof setTimeout>;

interface DashboardMacroRun {
  id: string;
  cancelled: boolean;
  pendingTasks: number;
  timers: Set<MacroTimerHandle>;
  pins: Set<string>;
}

const activeDashboardMacroRuns = new Map<string, DashboardMacroRun>();
const activeDashboardMacroRunsByPin = new Map<string, DashboardMacroRun>();

function cleanupDashboardMacroRun(run: DashboardMacroRun): void {
  for (const timer of run.timers) clearTimeout(timer);
  run.timers.clear();

  if (activeDashboardMacroRuns.get(run.id) === run) {
    activeDashboardMacroRuns.delete(run.id);
  }

  for (const pin of run.pins) {
    if (activeDashboardMacroRunsByPin.get(pin) === run) {
      activeDashboardMacroRunsByPin.delete(pin);
    }
  }
}

function cancelDashboardMacroRun(run: DashboardMacroRun): void {
  if (run.cancelled) return;
  run.cancelled = true;
  cleanupDashboardMacroRun(run);
}

function cancelDashboardMacroRunForPin(pin: string, exceptRunId?: string): void {
  const run = activeDashboardMacroRunsByPin.get(pin);

  if (run && run.id !== exceptRunId) cancelDashboardMacroRun(run);
}

function createDashboardMacroRun(
  macroId: string,
  actions: readonly { action: MacroAction }[],
): DashboardMacroRun {
  const previous = activeDashboardMacroRuns.get(macroId);

  if (previous) cancelDashboardMacroRun(previous);

  const pins = new Set(
    actions.flatMap(({ action }) => {
      if (action.actionKind === "http" || action.actionKind === "notify") return [];

      const pin = String(action.targetPin ?? "").trim();

      return pin ? [pin] : [];
    }),
  );

  for (const pin of pins) cancelDashboardMacroRunForPin(pin);

  const run: DashboardMacroRun = {
    id: macroId,
    cancelled: false,
    pendingTasks: actions.length,
    timers: new Set(),
    pins,
  };

  activeDashboardMacroRuns.set(macroId, run);

  for (const pin of pins) activeDashboardMacroRunsByPin.set(pin, run);

  return run;
}

function completeDashboardMacroTask(run: DashboardMacroRun): void {
  if (run.cancelled) return;
  run.pendingTasks = Math.max(0, run.pendingTasks - 1);

  if (run.pendingTasks === 0) cleanupDashboardMacroRun(run);
}

function scheduleDashboardMacroTimeout(
  run: DashboardMacroRun,
  callback: () => void | Promise<void>,
  delayMs: number,
): void {
  if (run.cancelled) return;

  const timer = setTimeout(
    () => {
      run.timers.delete(timer);

      if (run.cancelled) return;
      void Promise.resolve(callback()).catch((error) => {
        console.error("[Dashboard macro] Scheduled action failed:", error);
        completeDashboardMacroTask(run);
      });
    },
    Math.max(0, delayMs),
  );

  run.timers.add(timer);
}

function cancelAllDashboardMacroRuns(): void {
  for (const run of activeDashboardMacroRuns.values()) cancelDashboardMacroRun(run);
}

type AudioModule = typeof import("@/lib/audio");

let cachedAudioModule: AudioModule | null = null;

function playPinToggleSound(isOn: boolean): void {
  if (cachedAudioModule) {
    // Defer to a microtask: no sound-module work runs synchronously inside the
    // calling execute path, the toggle keeps feeling instant to the caller.
    queueMicrotask(() => {
      if (isOn) cachedAudioModule?.soundManager.playToggleOn();
      else cachedAudioModule?.soundManager.playToggleOff();
    });

    return;
  }

  void import("@/lib/audio").then((mod) => {
    cachedAudioModule = mod;

    if (isOn) mod.soundManager.playToggleOn();
    else mod.soundManager.playToggleOff();
  });
}

// Prevent an older asynchronous send completion from overwriting a newer intent.
// Eviction fails closed: an evicted completion is no longer current and cannot update state.
const activePinAttempts = new Map<string, symbol>();
// Intent is distinct from the last locally accepted/observed state and expires with its attempt.
const pendingLightingSwitchIntents = new Map<
  string,
  { token: symbol; target: boolean; observed: boolean | undefined }
>();
// Pre-optimistic values for each pin's in-flight optimistic streak. The UI flips on
// the press itself; a failed dispatch rolls back to what the screen showed before the
// streak began, so rapid re-clicks never strand an undelivered requested state.
interface OptimisticStreak {
  depth: number;
  baseState: boolean | undefined;
  baseAnalog: number | undefined;
}
const optimisticStreaks = new Map<string, OptimisticStreak>();

function beginPinAttempt(pin: string, showFeedback = false): symbol {
  if (!activePinAttempts.has(pin) && activePinAttempts.size >= 512) {
    const oldest = activePinAttempts.keys().next().value;

    if (oldest !== undefined) {
      activePinAttempts.delete(oldest);
      pendingLightingSwitchIntents.delete(oldest);
      setPinFeedback(oldest, null);
    }
  }

  const token = Symbol(pin);
  pendingLightingSwitchIntents.delete(pin);
  activePinAttempts.set(pin, token);
  setPinFeedback(pin, showFeedback ? token : null);

  const streak = optimisticStreaks.get(pin);

  if (streak) {
    streak.depth += 1;
  } else {
    const snapshot = useIoTStore.getState();
    optimisticStreaks.set(pin, {
      depth: 1,
      baseState: snapshot.pinsState[pin],
      baseAnalog: snapshot.pinsAnalogValue[pin],
    });
  }

  return token;
}

function endPinAttempt(pin: string, token: symbol): void {
  if (activePinAttempts.get(pin) === token) activePinAttempts.delete(pin);
  if (pendingLightingSwitchIntents.get(pin)?.token === token)
    pendingLightingSwitchIntents.delete(pin);
  const streak = optimisticStreaks.get(pin);

  if (streak) {
    streak.depth -= 1;

    if (streak.depth <= 0) optimisticStreaks.delete(pin);
  }

  finishPinFeedback(pin, token);
}

type SetPinsStateFn = (
  updater: Record<string, boolean> | ((prev: Record<string, boolean>) => Record<string, boolean>),
) => void;

/**
 * Restores a pin's pre-optimistic value after a failed dispatch, but only while this
 * attempt is still the newest and its requested value is what the UI currently shows.
 * An intervening observed/device state always wins; acceptance is not proof of actuation.
 */
function rollbackSinglePinState(
  pin: string,
  attempt: symbol,
  expectedState: boolean,
  expectedAnalog: number | undefined,
  setPinsState: SetPinsStateFn,
): void {
  if (activePinAttempts.get(pin) !== attempt) return;

  const streak = optimisticStreaks.get(pin);
  if (!streak) return;

  const store = useIoTStore.getState();

  if (streak.baseState !== expectedState && store.pinsState[pin] === expectedState) {
    const baseState = streak.baseState;
    setPinsState((prev) => {
      if (prev[pin] !== expectedState) return prev;

      if (baseState === undefined) {
        const next = { ...prev };
        delete next[pin];
        return next;
      }

      return { ...prev, [pin]: baseState };
    });
  }

  if (
    expectedAnalog !== undefined &&
    streak.baseAnalog !== expectedAnalog &&
    store.pinsAnalogValue[pin] === expectedAnalog
  ) {
    const baseAnalog = streak.baseAnalog;
    store.setPinsAnalogValue((prev) => {
      if (prev[pin] !== expectedAnalog) return prev;

      if (baseAnalog === undefined) {
        const next = { ...prev };
        delete next[pin];
        return next;
      }

      return { ...prev, [pin]: baseAnalog };
    });
  }
}

/** Rolls back every pin of a failed batch to its pre-streak value. */
function rollbackBatchPinState(
  attempts: ReadonlyMap<string, symbol>,
  stateUpdates: Readonly<Record<string, boolean>>,
  analogUpdates: Readonly<Record<string, number>>,
  setPinsState: SetPinsStateFn,
): void {
  for (const [pin, token] of attempts) {
    const prevState = stateUpdates[pin];
    if (prevState === undefined) continue;
    rollbackSinglePinState(pin, token, prevState, analogUpdates[pin], setPinsState);
  }
}

type ShowToastFn = (message: string, type: UiToastType, action?: UiToastAction) => void;

type IotWorkerClientModule = typeof import("@/features/iot/workers/iotWorkerClient");

let cachedIotWorkerClient: IotWorkerClientModule | null = null;

function findSegmentByPin(
  segments: readonly import("@/features/iot/hooks/store/types").Segment[],
  pin: string,
): import("@/features/iot/hooks/store/types").Segment | undefined {
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    if (segment && segment.pin === pin) return segment;
  }

  return undefined;
}

function clearSingleTimerOverride(pin: string): void {
  const store = useIoTStore.getState();
  const current = store.autoOffRemaining;

  if (!Object.hasOwn(current, pin)) return;
  const next = { ...current };
  delete next[pin];
  store.setAutoOffRemaining(next);
}

function clearActionTimerOverrides(actions: ReadonlyArray<{ targetPin: string }>): void {
  const store = useIoTStore.getState();
  const current = store.autoOffRemaining;
  let hasAny = false;

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    if (action && Object.hasOwn(current, action.targetPin)) {
      hasAny = true;
      break;
    }
  }

  if (!hasAny) return;
  const next = { ...current };

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    if (action) delete next[action.targetPin];
  }

  store.setAutoOffRemaining(next);
}

function resolveAnalogPinResolution(
  pin: string,
  segment?: import("@/features/iot/hooks/store/types").Segment,
  store = useIoTStore.getState(),
): number {
  const liveRes = store.pinsPwmResolution[pin];

  if (liveRes !== undefined) return clampPwmResolution(liveRes);

  const resolvedSegment = segment ?? findSegmentByPin(store.segments, pin);

  return clampPwmResolution(resolvedSegment?.pwmResolution);
}

function resolveRestoredAnalogDuty(
  pin: string,
  segment?: import("@/features/iot/hooks/store/types").Segment,
  store = useIoTStore.getState(),
): number {
  const resolution = resolveAnalogPinResolution(pin, segment, store);
  const lastNonZero = store.pinsLastNonZeroValue[pin];

  if (lastNonZero !== undefined && lastNonZero > 0) {
    return clampAnalogValue(lastNonZero, resolution);
  }

  const resolvedSegment = segment ?? findSegmentByPin(store.segments, pin);

  if (resolvedSegment?.lastNonZeroValue !== undefined && resolvedSegment.lastNonZeroValue > 0) {
    return clampAnalogValue(resolvedSegment.lastNonZeroValue, resolution);
  }

  return getAnalogMaxDuty(resolution);
}

export async function executeSinglePinUpdate(
  pin: string,
  pinState: boolean,
  origin: CommandOrigin,
  preventMqtt: boolean,
  timer: number | undefined,
  setPinsState: SetPinsStateFn,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort = defaultDeviceSyncGateway,
  macroRunId?: string,
): Promise<boolean> {
  if (!pin) return false;

  const store = useIoTStore.getState();
  const segment = findSegmentByPin(store.segments, pin);

  if (isReadOnlyInputSegment(segment)) return false;

  const bridgeUser = getActiveAuthUserSnapshot();

  if (!canBridgeUserControlPin(bridgeUser, pin, store.segments, store.compositeDevices)) {
    const targetLabel = segment?.title.trim() || `GPIO ${pin}`;
    reportAuthAuditEvent({
      action: "access.denied",
      target: targetLabel,
      allowed: false,
      detail: `تلاش برای تغییر وضعیت «${targetLabel}» بدون مجوز`,
    });
    store.showToast("مجوز کنترل این تجهیز را نداری.", "error");

    return false;
  }

  cancelDashboardMacroRunForPin(pin, macroRunId);

  const isAnalog = isAnalogOutputSegment(segment);

  const nextAnalogDuty = isAnalog
    ? pinState
      ? resolveRestoredAnalogDuty(pin, segment, store)
      : 0
    : undefined;

  const initialState = store.pinsState[pin];
  const initialAnalog = store.pinsAnalogValue[pin];
  const attempt = beginPinAttempt(pin, origin === "ui" && !preventMqtt);
  beginLoading();

  try {
    // Flip the control on the press itself. The transport result below only confirms
    // the requested state or rolls it back; acceptance is never proof of actuation.
    if (!preventMqtt) {
      setPinsState((prev) => (prev[pin] === pinState ? prev : { ...prev, [pin]: pinState }));

      if (isAnalog && nextAnalogDuty !== undefined) {
        store.setPinsAnalogValue((prev) =>
          prev[pin] === nextAnalogDuty ? prev : { ...prev, [pin]: nextAnalogDuty },
        );
      }
    }

    const effectiveTimer = timer !== undefined ? timer : segment?.auto_off;

    const operationSucceeded =
      isAnalog && nextAnalogDuty !== undefined
        ? await syncGateway.syncAnalogPin(pin, nextAnalogDuty, origin, {
            persistenceOnly: preventMqtt,
            ...(effectiveTimer !== undefined ? { autoOff: effectiveTimer } : {}),
            notifyPersistence: true,
          })
        : await syncGateway.syncSinglePin(pin, pinState, origin, {
            persistenceOnly: preventMqtt,
            ...(effectiveTimer !== undefined ? { autoOff: effectiveTimer } : {}),
            isPushMode: segment?.mode === "push",
            notifyPersistence: true,
          });

    if (preventMqtt) {
      if (!operationSucceeded) {
        store.showToast(`ذخیره تنظیمات «${segment?.title.trim() || "دستگاه"}» انجام نشد.`, "error");

        return false;
      }

      clearSingleTimerOverride(pin);
      store.showToast(`تنظیمات «${segment?.title.trim() || "دستگاه"}» ذخیره شد.`, "success");

      return true;
    }

    if (operationSucceeded) {
      const current = useIoTStore.getState();

      // The optimistic flip already applied the target; finish bookkeeping only while
      // this attempt is still the newest and no observed state displaced the value.
      if (
        activePinAttempts.get(pin) === attempt &&
        (current.pinsState[pin] === pinState || current.pinsState[pin] === initialState) &&
        (!isAnalog ||
          nextAnalogDuty === undefined ||
          current.pinsAnalogValue[pin] === nextAnalogDuty ||
          current.pinsAnalogValue[pin] === initialAnalog)
      ) {
        setPinsState((prev) => (prev[pin] === pinState ? prev : { ...prev, [pin]: pinState }));

        if (isAnalog && nextAnalogDuty !== undefined) {
          current.setPinsAnalogValue((prev) =>
            prev[pin] === nextAnalogDuty ? prev : { ...prev, [pin]: nextAnalogDuty },
          );

          if (nextAnalogDuty > 0) {
            current.setPinsLastNonZeroValue((prev) =>
              prev[pin] === nextAnalogDuty ? prev : { ...prev, [pin]: nextAnalogDuty },
            );
          }
        }

        clearSingleTimerOverride(pin);
      }

      reportAuthAuditEvent({
        action: "device.pin_updated",
        target: segment?.title.trim() || `GPIO ${pin}`,
        allowed: true,
        detail: pinState ? "روشن شد" : "خاموش شد",
      });
    } else {
      rollbackSinglePinState(pin, attempt, pinState, nextAnalogDuty, setPinsState);
      store.showToast(
        `تغییر وضعیت «${segment?.title.trim() || `GPIO ${pin}`}» انجام نشد؛ دوباره تلاش کن.`,
        "error",
      );
    }

    return operationSucceeded;
  } catch (error) {
    console.error("Failed to update pin value:", error);

    if (preventMqtt) {
      store.showToast(`ذخیره تنظیمات «${segment?.title.trim() || "دستگاه"}» انجام نشد.`, "error");
    } else {
      rollbackSinglePinState(pin, attempt, pinState, nextAnalogDuty, setPinsState);
      store.showToast(
        `تغییر وضعیت «${segment?.title.trim() || `GPIO ${pin}`}» انجام نشد؛ دوباره تلاش کن.`,
        "error",
      );
    }

    return false;
  } finally {
    endPinAttempt(pin, attempt);
    endLoading();
  }
}

export interface SetPinAnalogOptions {
  persistToCloud?: boolean;
  preventMqtt?: boolean;
  timer?: number;
  /** Keeps a Dashboard macro's own scheduled pin updates from cancelling that macro. */
  macroRunId?: string;
}

/**
 * Applies the requested state optimistically, then dispatches Opcode `0x0A` / Local WS
 * and rolls the local state back when the send is not accepted. Acceptance is not proof
 * that the device applied the value.
 */

async function executeAnalogPinUpdate(
  pin: string,
  value: number,
  origin: CommandOrigin,
  options: SetPinAnalogOptions | undefined,
  setPinsState: SetPinsStateFn,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort = defaultDeviceSyncGateway,
): Promise<boolean> {
  if (!pin) return false;

  const store = useIoTStore.getState();
  const segment = findSegmentByPin(store.segments, pin);

  if (isReadOnlyInputSegment(segment)) return false;

  const bridgeUser = getActiveAuthUserSnapshot();

  if (!canBridgeUserControlPin(bridgeUser, pin, store.segments, store.compositeDevices)) {
    const targetLabel = segment?.title.trim() || `GPIO ${pin}`;
    reportAuthAuditEvent({
      action: "access.denied",
      target: targetLabel,
      allowed: false,
      detail: `تلاش برای تغییر مقدار آنالوگ «${targetLabel}» بدون مجوز`,
    });
    store.showToast("مجوز کنترل این تجهیز را نداری.", "error");

    return false;
  }

  cancelDashboardMacroRunForPin(pin, options?.macroRunId);

  const resolution = resolveAnalogPinResolution(pin, segment, store);

  if (!Number.isFinite(value) || value < 0 || value > getAnalogMaxDuty(resolution)) return false;
  const clampedValue = clampAnalogValue(value, resolution);
  const nextBoolState = clampedValue > 0;
  const persistToCloud = options?.persistToCloud !== false;

  const initialState = store.pinsState[pin];
  const initialAnalog = store.pinsAnalogValue[pin];
  const attempt = beginPinAttempt(pin);

  if (persistToCloud) beginLoading();

  try {
    // Flip the control on the press itself. The transport result below only confirms
    // the requested value or rolls it back; acceptance is never proof of actuation.
    if (!options?.preventMqtt) {
      setPinsState((prev) =>
        prev[pin] === nextBoolState ? prev : { ...prev, [pin]: nextBoolState },
      );
      store.setPinsAnalogValue((prev) =>
        prev[pin] === clampedValue ? prev : { ...prev, [pin]: clampedValue },
      );
    }

    const effectiveTimer =
      options?.timer !== undefined ? options.timer : nextBoolState ? segment?.auto_off : 0;

    const operationSucceeded = await syncGateway.syncAnalogPin(pin, clampedValue, origin, {
      ...(options?.preventMqtt !== undefined ? { persistenceOnly: options.preventMqtt } : {}),
      ...(effectiveTimer !== undefined ? { autoOff: effectiveTimer } : {}),
      persist: persistToCloud,
      notifyPersistence: true,
    });

    if (options?.preventMqtt) {
      if (!operationSucceeded) {
        store.showToast(`ذخیره تنظیمات «${segment?.title.trim() || "خروجی"}» انجام نشد.`, "error");

        return false;
      }

      clearSingleTimerOverride(pin);
      store.showToast(`تنظیمات «${segment?.title.trim() || "خروجی"}» ذخیره شد.`, "success");

      return true;
    }

    if (operationSucceeded) {
      const current = useIoTStore.getState();

      // The optimistic flip already applied the target; finish bookkeeping only while
      // this attempt is still the newest and no observed state displaced the value.
      if (
        activePinAttempts.get(pin) === attempt &&
        (current.pinsState[pin] === nextBoolState || current.pinsState[pin] === initialState) &&
        (current.pinsAnalogValue[pin] === clampedValue ||
          current.pinsAnalogValue[pin] === initialAnalog)
      ) {
        current.setPinsAnalogValue((prev) =>
          prev[pin] === clampedValue ? prev : { ...prev, [pin]: clampedValue },
        );

        if (clampedValue > 0) {
          current.setPinsLastNonZeroValue((prev) =>
            prev[pin] === clampedValue ? prev : { ...prev, [pin]: clampedValue },
          );
        }

        setPinsState((prev) =>
          prev[pin] === nextBoolState ? prev : { ...prev, [pin]: nextBoolState },
        );
        clearSingleTimerOverride(pin);
      }

      if (!options?.preventMqtt) {
        reportAuthAuditEvent({
          action: "device.pin_updated",
          target: segment?.title.trim() || `GPIO ${pin}`,
          allowed: true,
          detail: `تنظیم مقدار PWM به ${clampedValue}`,
        });
      }
    } else {
      rollbackSinglePinState(pin, attempt, nextBoolState, clampedValue, setPinsState);
      store.showToast(
        `تغییر مقدار «${segment?.title.trim() || `GPIO ${pin}`}» انجام نشد؛ دوباره تلاش کن.`,
        "error",
      );
    }

    return operationSucceeded;
  } catch (error) {
    console.error("Failed to update analog pin value:", error);

    if (options?.preventMqtt) {
      store.showToast(`ذخیره تنظیمات «${segment?.title.trim() || "خروجی"}» انجام نشد.`, "error");
    } else {
      rollbackSinglePinState(pin, attempt, nextBoolState, clampedValue, setPinsState);
      store.showToast(
        `تغییر مقدار «${segment?.title.trim() || `GPIO ${pin}`}» انجام نشد؛ دوباره تلاش کن.`,
        "error",
      );
    }

    return false;
  } finally {
    endPinAttempt(pin, attempt);

    if (persistToCloud) endLoading();
  }
}

export async function executeBatchPinUpdate(
  actions: Array<{ targetPin: string; actionOn: boolean }>,
  origin: CommandOrigin,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort = defaultDeviceSyncGateway,
  macroRunId?: string,
  persistToCloud = true,
  playSound = true,
): Promise<boolean> {
  const actionCount = actions.length;

  if (actionCount === 0) return false;

  const attempts = new Map<string, symbol>();
  // Declared outside `try` so a mid-flight exception can still roll the optimistic
  // flip back from the catch block.
  const stateUpdates: Record<string, boolean> = {};
  const analogUpdates: Record<string, number> = {};

  if (persistToCloud) beginLoading();

  try {
    const store = useIoTStore.getState();
    const segments = store.segments;
    const segmentByPin = new Map<string, (typeof segments)[number]>();

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg) segmentByPin.set(seg.pin, seg);
    }

    const finalActions = new Map<string, { targetPin: string; actionOn: boolean }>();
    const currentPinsState = store.pinsState;
    let soundPlayed = false;

    const bridgeUser = getActiveAuthUserSnapshot();
    const deniedTitles: string[] = [];

    for (let i = 0; i < actionCount; i++) {
      const action = actions[i];
      if (!action) continue;
      const pin = action.targetPin;
      const segment = segmentByPin.get(pin);

      if (!canBridgeUserControlPin(bridgeUser, pin, segments, store.compositeDevices)) {
        deniedTitles.push(segment?.title.trim() || `GPIO ${pin}`);
        continue;
      }

      finalActions.set(pin, action);
      stateUpdates[pin] = action.actionOn;

      if (action.actionOn !== currentPinsState[pin]) soundPlayed = true;

      if (isAnalogOutputSegment(segment)) {
        analogUpdates[pin] = action.actionOn ? resolveRestoredAnalogDuty(pin, segment, store) : 0;
      }
    }

    for (const pin of finalActions.keys()) {
      cancelDashboardMacroRunForPin(pin, macroRunId);
    }

    if (deniedTitles.length > 0) {
      reportAuthAuditEvent({
        action: "access.denied",
        target: deniedTitles.join("، "),
        allowed: false,
        detail: "تلاش برای اجرای دسته‌ای روی تجهیزات غیرمجاز",
      });
      store.showToast("به بعضی از تجهیزات این فرمان دسترسی نداری.", "error");
    }

    if (finalActions.size === 0) {
      return false;
    }

    if (soundPlayed && playSound) playPinToggleSound(true);

    const initialStates = { ...store.pinsState };
    const initialAnalog = { ...store.pinsAnalogValue };

    for (const pin of finalActions.keys()) attempts.set(pin, beginPinAttempt(pin));

    // Flip every affected control on the press itself; a failed dispatch below rolls
    // the batch back to the values the screen showed before this streak began.
    store.setPinsStateAndAnalogValues(stateUpdates, analogUpdates);

    const applyAcceptedBatch = () => {
      const current = useIoTStore.getState();

      for (const [pin, token] of attempts) {
        // The optimistic flip already applied the target; accept it unless a newer
        // attempt or an observed state displaced the value while dispatching.
        if (
          activePinAttempts.get(pin) !== token ||
          (current.pinsState[pin] !== stateUpdates[pin] &&
            current.pinsState[pin] !== initialStates[pin]) ||
          (Object.hasOwn(analogUpdates, pin) &&
            current.pinsAnalogValue[pin] !== analogUpdates[pin] &&
            current.pinsAnalogValue[pin] !== initialAnalog[pin])
        )
          return false;
      }

      current.setPinsStateAndAnalogValues(stateUpdates, analogUpdates);

      return true;
    };

    const digitalActions: Array<{ targetPin: string; actionOn: boolean }> = [];
    const analogActions: Array<{ targetPin: string; actionOn: boolean }> = [];

    for (const action of finalActions.values()) {
      if (isAnalogOutputSegment(segmentByPin.get(action.targetPin))) {
        analogActions.push(action);
      } else {
        digitalActions.push(action);
      }
    }

    // Fast path: purely digital batch avoids Promise.all wrapper and result arrays.
    if (analogActions.length === 0) {
      if (digitalActions.length === 0) return true;

      const ok = await syncGateway.syncBatchPins(digitalActions, origin, {
        notifyPersistence: persistToCloud,
        persist: persistToCloud,
      });

      if (ok) {
        if (applyAcceptedBatch()) clearActionTimerOverrides(digitalActions);
      } else {
        rollbackBatchPinState(attempts, stateUpdates, analogUpdates, store.setPinsState);
        store.showToast("تغییر وضعیت تجهیزات انجام نشد؛ دوباره تلاش کن.", "error");
      }

      return ok;
    }

    const dispatches: Promise<boolean>[] = [];

    if (digitalActions.length > 0) {
      dispatches.push(
        syncGateway.syncBatchPins(digitalActions, origin, {
          notifyPersistence: persistToCloud,
          persist: persistToCloud,
        }),
      );
    }

    for (let i = 0; i < analogActions.length; i++) {
      const action = analogActions[i];
      if (!action) continue;
      const segment = segmentByPin.get(action.targetPin);

      const nextAutoOff = action.actionOn ? segment?.auto_off : 0;
      dispatches.push(
        syncGateway.syncAnalogPin(action.targetPin, analogUpdates[action.targetPin] ?? 0, origin, {
          ...(nextAutoOff !== undefined ? { autoOff: nextAutoOff } : {}),
          notifyPersistence: persistToCloud,
          persist: persistToCloud,
        }),
      );
    }

    const results = await Promise.all(dispatches);
    const allSucceeded = results.every(Boolean);

    if (allSucceeded) {
      if (applyAcceptedBatch()) clearActionTimerOverrides([...finalActions.values()]);
    } else {
      rollbackBatchPinState(attempts, stateUpdates, analogUpdates, store.setPinsState);
      store.showToast("تغییر وضعیت تجهیزات انجام نشد؛ دوباره تلاش کن.", "error");
    }

    return allSucceeded;
  } catch (error) {
    console.error("Failed to update batch pin values:", error);

    rollbackBatchPinState(
      attempts,
      stateUpdates,
      analogUpdates,
      useIoTStore.getState().setPinsState,
    );
    useIoTStore.getState().showToast("تغییر وضعیت تجهیزات انجام نشد؛ دوباره تلاش کن.", "error");

    return false;
  } finally {
    for (const [pin, token] of attempts) endPinAttempt(pin, token);

    if (persistToCloud) endLoading();
  }
}

async function executeHttpMacroRequests(
  httpActions: MacroExecutionPlan["httpActions"],
  showToast: ShowToastFn,
): Promise<boolean> {
  const results = await Promise.all(
    httpActions.map(async ({ request }) => {
      const controller = new AbortController();
      const timeoutMs = request.timeoutMs ?? 5000;
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const headers = new Headers();

        if (request.contentType && request.method !== "GET" && request.body) {
          headers.set("Content-Type", request.contentType);
        }

        const reqHeaders = request.headers;

        if (reqHeaders) {
          for (let i = 0; i < reqHeaders.length; i++) {
            const header = reqHeaders[i];
            if (!header) continue;
            const key = header.key.trim();

            if (key) {
              headers.set(key, header.value);
            }
          }
        }

        const response = await fetch(request.url, {
          method: request.method,
          headers,
          ...(request.method !== "GET" && request.body ? { body: request.body } : {}),
          signal: controller.signal,
        });

        if (!response.ok) {
          const label = request.label || request.url;
          showToast(`درخواست HTTP (${label}) با خطای ${response.status} مواجه شد.`, "error");

          return false;
        }

        return true;
      } catch (error) {
        const label = request.label || request.url;
        const isAbort = error instanceof Error && error.name === "AbortError";
        showToast(
          isAbort
            ? `مهلت زمانی درخواست HTTP (${label}) به پایان رسید.`
            : `خطا در ارسال درخواست HTTP (${label}).`,
          "error",
        );

        return false;
      } finally {
        clearTimeout(timer);
      }
    }),
  );

  for (let i = 0; i < results.length; i++) {
    if (results[i]) return true;
  }

  return false;
}

interface MacroOutputSnapshot {
  pin: string;
  analog: boolean;
  beforeState: boolean;
  beforeDuty: number;
  afterState: boolean;
  afterDuty: number;
}

async function executeMacroActionNow(
  action: MacroAction,
  index: number,
  origin: CommandOrigin,
  run: DashboardMacroRun,
  setPinsState: SetPinsStateFn,
  showToast: ShowToastFn,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort,
): Promise<{ delivered: boolean; snapshot?: MacroOutputSnapshot }> {
  if (run.cancelled) return { delivered: false };

  if (action.actionKind === "notify") {
    const message = String(action.notifyMessage ?? "")
      .trim()
      .slice(0, 200);

    if (!message) return { delivered: false };
    useIoTStore.getState().showToast(message, action.notifyTone ?? "info");
    notifyWhenBackgrounded("اعلان سیستم", message);

    return { delivered: true };
  }

  if (action.actionKind === "http") {
    const request = normalizeMacroHttpRequest(action.httpRequest);

    if (!request?.url) return { delivered: false };
    const delivered = await executeHttpMacroRequests([{ index, request }], showToast);

    return { delivered };
  }

  const pin = String(action.targetPin ?? "").trim();

  if (!pin) return { delivered: false };

  const store = useIoTStore.getState();
  const segment = findSegmentByPin(store.segments, pin);

  if (!segment || isReadOnlyInputSegment(segment)) return { delivered: false };

  const currentState = Boolean(store.pinsState[pin] ?? segment.state);

  const currentDuty = clampAnalogValue(
    store.pinsAnalogValue[pin] ?? segment.analogValue ?? 0,
    clampPwmResolution(store.pinsPwmResolution[pin] ?? segment.pwmResolution),
  );

  const analog = isAnalogOutputSegment(segment);

  const explicitTargetValue = isJsonNumber(action.targetValue) ? action.targetValue : undefined;

  let nextState = action.powerToggle ? !currentState : Boolean(action.actionOn);
  let nextDuty = currentDuty;

  if (analog) {
    const resolution = clampPwmResolution(store.pinsPwmResolution[pin] ?? segment.pwmResolution);
    const maxDuty = getAnalogMaxDuty(resolution);
    const mode = action.analogMode ?? (explicitTargetValue !== undefined ? "set" : "power");

    if (mode === "set" && explicitTargetValue !== undefined) {
      nextDuty = clampAnalogValue(explicitTargetValue, resolution);
    } else if (mode === "step") {
      if (action.stepUnit === "raw") {
        nextDuty = clampAnalogValue(currentDuty + (action.stepDelta ?? 0), resolution);
      } else {
        const currentPercent = analogDutyToPercent(currentDuty, resolution);
        const nextPercent = Math.min(100, Math.max(0, currentPercent + (action.stepDelta ?? 0)));
        nextDuty = percentToAnalogDuty(nextPercent, resolution);
      }
    } else if (mode === "power") {
      nextState = action.powerToggle ? !currentState : Boolean(action.actionOn);

      const restoredDuty = store.pinsLastNonZeroValue[pin] ?? segment.lastNonZeroValue ?? maxDuty;

      nextDuty = nextState ? clampAnalogValue(restoredDuty, resolution) : 0;
    } else if (explicitTargetValue !== undefined) {
      nextDuty = clampAnalogValue(explicitTargetValue, resolution);
    } else {
      nextDuty = action.actionOn ? maxDuty : 0;
    }

    nextState = nextDuty > 0;
  }

  const delivered = analog
    ? await executeAnalogPinUpdate(
        pin,
        nextDuty,
        origin,
        { persistToCloud: true, macroRunId: run.id },
        setPinsState,
        beginLoading,
        endLoading,
        syncGateway,
      )
    : await executeBatchPinUpdate(
        [{ targetPin: pin, actionOn: nextState }],
        origin,
        beginLoading,
        endLoading,
        syncGateway,
        run.id,
      );

  if (!delivered) return { delivered: false };

  return {
    delivered: true,
    snapshot: {
      pin,
      analog,
      beforeState: currentState,
      beforeDuty: currentDuty,
      afterState: nextState,
      afterDuty: analog ? nextDuty : 0,
    },
  };
}

async function restoreMacroOutputIfUnchanged(
  snapshot: MacroOutputSnapshot,
  origin: CommandOrigin,
  run: DashboardMacroRun,
  setPinsState: SetPinsStateFn,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort,
): Promise<boolean> {
  if (run.cancelled) return false;
  const store = useIoTStore.getState();
  const currentState = Boolean(store.pinsState[snapshot.pin]);
  const currentDuty = store.pinsAnalogValue[snapshot.pin] ?? 0;

  // Respect user/manual or remote changes made while the timed action was active.
  if (
    currentState !== snapshot.afterState ||
    (snapshot.analog && currentDuty !== snapshot.afterDuty)
  ) {
    return false;
  }

  if (snapshot.analog) {
    return executeAnalogPinUpdate(
      snapshot.pin,
      snapshot.beforeDuty,
      origin,
      { persistToCloud: true, macroRunId: run.id },
      setPinsState,
      beginLoading,
      endLoading,
      syncGateway,
    );
  }

  return executeBatchPinUpdate(
    [{ targetPin: snapshot.pin, actionOn: snapshot.beforeState }],
    origin,
    beginLoading,
    endLoading,
    syncGateway,
    run.id,
  );
}

async function runMacroLightingEffect(
  action: MacroAction,
  origin: CommandOrigin,
  run: DashboardMacroRun,
  setPinsState: SetPinsStateFn,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort,
): Promise<boolean> {
  const pin = String(action.targetPin ?? "").trim();
  const store = useIoTStore.getState();

  if (!pin) {
    completeDashboardMacroTask(run);

    return false;
  }

  const segment = findSegmentByPin(store.segments, pin);

  if (!segment || isReadOnlyInputSegment(segment)) {
    completeDashboardMacroTask(run);

    return false;
  }

  const analog = isAnalogOutputSegment(segment);
  const resolution = clampPwmResolution(store.pinsPwmResolution[pin] ?? segment.pwmResolution);
  const maxDuty = getAnalogMaxDuty(resolution);
  const initialState = Boolean(store.pinsState[pin] ?? segment.state);
  const initialDuty = store.pinsAnalogValue[pin] ?? segment.analogValue ?? 0;
  const fx = normalizeRuleEffectConfig(action.effectConfig, analog);
  const currentPeak = initialDuty > 0 ? initialDuty : percentToAnalogDuty(50, resolution);

  const maxPercent =
    fx.maxPercent === EFFECT_PEAK_CURRENT
      ? analogDutyToPercent(currentPeak, resolution)
      : fx.maxPercent;

  const minDuty = analog ? percentToAnalogDuty(fx.minPercent, resolution) : 0;
  const maxEffectDuty = analog ? percentToAnalogDuty(maxPercent, resolution) : maxDuty;
  const startAt = Date.now();
  const effectCycleMs = fx.effectType === "fade" && analog ? fx.intervalMs : fx.intervalMs * 2;
  const repeatLimit =
    fx.repeatCount > 0 ? effectCycleMs * fx.repeatCount : Number.POSITIVE_INFINITY;

  const durationLimit =
    action.actionType === 2 ? Math.max(1, action.delay ?? 1) * 1000 : Number.POSITIVE_INFINITY;

  const stopAtMs = Math.min(repeatLimit, durationLimit);

  const tickMs =
    fx.effectType === "fade" && analog
      ? Math.max(100, Math.min(250, Math.floor(fx.intervalMs / 10)))
      : fx.intervalMs;

  let lastState: boolean | undefined;
  let lastDuty: number | undefined;

  const applyEndBehavior = async (): Promise<void> => {
    if (run.cancelled) return;

    const restoreOriginalState = action.actionType === 2;

    const finalState = restoreOriginalState
      ? initialState
      : fx.endBehavior === "off"
        ? false
        : fx.endBehavior === "on"
          ? true
          : initialState;

    const finalDuty = restoreOriginalState
      ? initialDuty
      : fx.endBehavior === "off"
        ? 0
        : fx.endBehavior === "on"
          ? initialDuty > 0
            ? initialDuty
            : maxEffectDuty
          : initialDuty;

    if (analog) {
      await executeAnalogPinUpdate(
        pin,
        finalDuty,
        origin,
        { persistToCloud: true, macroRunId: run.id },
        setPinsState,
        beginLoading,
        endLoading,
        syncGateway,
      );
    } else {
      await executeBatchPinUpdate(
        [{ targetPin: pin, actionOn: finalState }],
        origin,
        beginLoading,
        endLoading,
        syncGateway,
        run.id,
      );
    }
  };

  const tick = async (): Promise<void> => {
    if (run.cancelled) return;

    const now = Date.now();
    const elapsed = now - startAt;

    if (elapsed >= stopAtMs) {
      const live = useIoTStore.getState();

      const stillOwnsOutput =
        lastState === undefined ||
        (Boolean(live.pinsState[pin]) === lastState &&
          (!analog || (live.pinsAnalogValue[pin] ?? 0) === lastDuty));

      if (stillOwnsOutput) await applyEndBehavior();
      completeDashboardMacroTask(run);

      return;
    }

    const live = useIoTStore.getState();

    if (
      lastState !== undefined &&
      (Boolean(live.pinsState[pin]) !== lastState ||
        (analog && (live.pinsAnalogValue[pin] ?? 0) !== lastDuty))
    ) {
      completeDashboardMacroTask(run);

      return;
    }

    let targetState = true;
    let targetDuty = maxEffectDuty;

    if (fx.effectType === "fade" && analog) {
      const phase = (elapsed % fx.intervalMs) / fx.intervalMs;
      const progress = phase <= 0.5 ? phase * 2 : (1 - phase) * 2;
      targetDuty = clampAnalogValue(
        minDuty + Math.round((maxEffectDuty - minDuty) * progress),
        resolution,
      );
      targetState = targetDuty > 0;
    } else {
      const isHighPhase = Math.floor(elapsed / fx.intervalMs) % 2 === 0;
      targetState = isHighPhase;
      targetDuty = isHighPhase ? maxEffectDuty : minDuty;
    }

    const delivered = analog
      ? await executeAnalogPinUpdate(
          pin,
          targetDuty,
          origin,
          { persistToCloud: false, macroRunId: run.id },
          setPinsState,
          beginLoading,
          endLoading,
          syncGateway,
        )
      : await executeBatchPinUpdate(
          [{ targetPin: pin, actionOn: targetState }],
          origin,
          beginLoading,
          endLoading,
          syncGateway,
          run.id,
          false,
          false,
        );

    if (!delivered || run.cancelled) {
      completeDashboardMacroTask(run);

      return;
    }

    lastState = targetState;
    lastDuty = analog ? targetDuty : undefined;
    scheduleDashboardMacroTimeout(run, () => tick(), tickMs);
  };

  await tick();

  return !run.cancelled;
}

async function scheduleDashboardMacroAction(
  action: MacroAction,
  index: number,
  origin: CommandOrigin,
  run: DashboardMacroRun,
  setPinsState: SetPinsStateFn,
  showToast: ShowToastFn,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort,
): Promise<boolean> {
  const finish = () => completeDashboardMacroTask(run);
  const actionType = action.actionType ?? 0;
  const delayMs = Math.min(3600, Math.max(1, action.delay ?? 1)) * 1000;

  const runEffect = async () =>
    runMacroLightingEffect(
      action,
      origin,
      run,
      setPinsState,
      beginLoading,
      endLoading,
      syncGateway,
    );

  if (actionType === 1) {
    scheduleDashboardMacroTimeout(
      run,
      async () => {
        if (action.analogMode === "effect") {
          await runEffect();

          return;
        }

        const result = await executeMacroActionNow(
          action,
          index,
          origin,
          run,
          setPinsState,
          showToast,
          beginLoading,
          endLoading,
          syncGateway,
        );

        finish();

        if (!result.delivered) showToast("اجرای زمان‌بندی‌شدهٔ عملیات انجام نشد.", "error");
      },
      delayMs,
    );

    return true;
  }

  if (action.analogMode === "effect") {
    return runEffect();
  }

  if (actionType === 3) {
    const intervalSec = Math.min(3600, Math.max(1, action.periodicIntervalSec ?? 1));
    const durationSec = Math.min(3600, Math.max(intervalSec, action.delay ?? 10));
    const maxTicks = Math.max(1, Math.ceil(durationSec / intervalSec));
    let ticksSent = 0;

    const tick = async (): Promise<void> => {
      if (run.cancelled) return;

      const result = await executeMacroActionNow(
        action,
        index,
        origin,
        run,
        setPinsState,
        showToast,
        beginLoading,
        endLoading,
        syncGateway,
      );

      ticksSent += 1;

      if (!result.delivered) {
        finish();

        return;
      }

      if (ticksSent >= maxTicks) {
        finish();

        return;
      }

      scheduleDashboardMacroTimeout(run, () => tick(), intervalSec * 1000);
    };

    await tick();

    return true;
  }

  const result = await executeMacroActionNow(
    action,
    index,
    origin,
    run,
    setPinsState,
    showToast,
    beginLoading,
    endLoading,
    syncGateway,
  );

  if (actionType === 2 && result.delivered && result.snapshot) {
    scheduleDashboardMacroTimeout(
      run,
      async () => {
        const restored = await restoreMacroOutputIfUnchanged(
          result.snapshot!,
          origin,
          run,
          setPinsState,
          beginLoading,
          endLoading,
          syncGateway,
        );

        if (!restored && !run.cancelled) {
          showToast(
            "وضعیت خروجی در مدت اجرا تغییر کرده است؛ بازگشت خودکار برای جلوگیری از بازنویسی تغییر جدید انجام نشد.",
            "warning",
          );
        }

        finish();
      },
      delayMs,
    );

    return true;
  }

  finish();

  return result.delivered;
}

export interface MacroExecutionOutcome {
  plan: MacroExecutionPlan;
  delivered: boolean;
}

/**
 * Evaluates all per-action dashboard conditions on a custom button (macro),
 * dispatches only the passing digital (`0x08`) and analog PWM (`0x0A`) commands to ESP32,
 * and displays user-defined failure messages for any blocked action.
 */
async function executeMacroActions(
  macro: Macro,
  origin: CommandOrigin,
  setPinsState: SetPinsStateFn,
  showToast: ShowToastFn,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort = defaultDeviceSyncGateway,
): Promise<MacroExecutionOutcome> {
  const store = useIoTStore.getState();
  const bridgeUser = getActiveAuthUserSnapshot();

  if (!canBridgeUserExecuteMacro(bridgeUser, macro, store.segments, store.compositeDevices)) {
    reportAuthAuditEvent({
      action: "access.denied",
      target: `macro:${macro.title}`,
      allowed: false,
      detail: `تلاش برای اجرای ماکرو «${macro.title}» بدون مجوز کافی`,
    });
    showToast("مجوز اجرای این دکمهٔ سفارشی یا کنترل یکی از تجهیزاتش را نداری.", "error");

    return {
      plan: {
        digitalActions: [],
        analogActions: [],
        httpActions: [],
        blockedActions: [],
        passedCount: 0,
        blockedCount: 0,
      },
      delivered: false,
    };
  }

  if (!cachedIotWorkerClient) {
    cachedIotWorkerClient = await import("@/features/iot/workers/iotWorkerClient");
  }

  const plan = await cachedIotWorkerClient.evaluateMacroExecutionInWorker(macro, {
    segments: store.segments,
    pinsState: store.pinsState,
    pinsAnalogValue: store.pinsAnalogValue,
    pinsPwmResolution: store.pinsPwmResolution,
    inputEvents: getDashboardInputEvents(),
    now: new Date(),
  });

  const dispatchPromises: Array<Promise<boolean>> = [];

  if (plan.digitalActions.length > 0) {
    dispatchPromises.push(
      executeBatchPinUpdate(plan.digitalActions, origin, beginLoading, endLoading, syncGateway),
    );
  }

  if (plan.analogActions.length > 0) {
    if (plan.digitalActions.length === 0) {
      playPinToggleSound(true);
    }

    for (let i = 0; i < plan.analogActions.length; i++) {
      const act = plan.analogActions[i];
      if (!act) continue;
      dispatchPromises.push(
        executeAnalogPinUpdate(
          act.targetPin,
          act.targetValue,
          origin,
          { persistToCloud: true },
          setPinsState,
          beginLoading,
          endLoading,
          syncGateway,
        ),
      );
    }
  }

  if (plan.httpActions.length > 0) {
    if (plan.digitalActions.length === 0 && plan.analogActions.length === 0) {
      playPinToggleSound(true);
    }

    dispatchPromises.push(executeHttpMacroRequests(plan.httpActions, showToast));
  }

  const scheduledActions = plan.scheduledActions ?? [];
  let scheduleDelivered = false;

  if (scheduledActions.length > 0) {
    const run = createDashboardMacroRun(macro.id, scheduledActions);

    const scheduledResults = await Promise.all(
      scheduledActions.map(({ action, index }) =>
        scheduleDashboardMacroAction(
          action,
          index,
          origin,
          run,
          setPinsState,
          showToast,
          beginLoading,
          endLoading,
          syncGateway,
        ),
      ),
    );

    scheduleDelivered = scheduledResults.some(Boolean);

    if (!scheduleDelivered && !run.cancelled) cancelDashboardMacroRun(run);
  }

  if (plan.blockedActions.length === 1) {
    const msg = plan.blockedActions[0]?.message.trim() ?? "";

    if (msg) showToast(msg, "error");
  } else if (plan.blockedActions.length > 1) {
    const seen = new Set<string>();
    const uniqueMessages: string[] = [];

    for (let i = 0; i < plan.blockedActions.length; i++) {
      const msg = plan.blockedActions[i]?.message.trim() ?? "";

      if (msg && !seen.has(msg)) {
        seen.add(msg);
        uniqueMessages.push(msg);
      }
    }

    if (uniqueMessages.length > 0) {
      showToast(uniqueMessages.join(" • "), "error");
    }
  }

  if (dispatchPromises.length === 0) {
    const delivered = scheduleDelivered;

    if (delivered) {
      reportAuthAuditEvent({
        action: "device.macro_executed",
        target: macro.title,
        allowed: true,
        detail: `اجرای دکمه سفارشی «${macro.title}» (${plan.passedCount} عملیات)`,
      });
    }

    return { plan, delivered };
  }

  const results = await Promise.all(dispatchPromises);
  let delivered = scheduleDelivered;

  for (let i = 0; i < results.length; i++) {
    if (results[i]) {
      delivered = true;
      break;
    }
  }

  if (delivered) {
    reportAuthAuditEvent({
      action: "device.macro_executed",
      target: macro.title,
      allowed: true,
      detail: `اجرای دکمه سفارشی «${macro.title}» (${plan.passedCount} عملیات)`,
    });
  }

  return { plan, delivered };
}

export function resolveEffectiveToggleBase(
  segment: { type?: string } | undefined,
  currentState: boolean | undefined,
  analogValue: number | undefined,
): boolean | undefined {
  if (isAnalogOutputSegment(segment)) {
    return Boolean(currentState) || (analogValue !== undefined && analogValue > 0);
  }

  return currentState;
}

export function usePinOperations() {
  useEffect(() => () => cancelAllDashboardMacroRuns(), []);
  const setPinsState = useIoTStore((state) => state.setPinsState);
  const showToast = useIoTStore((state) => state.showToast);
  const hasSegments = useIoTStore((state) => state.segments.length > 0);
  const hasConfiguredBroker = useIoTStore((state) => Boolean(state.mqttConfig?.broker_ws_url));
  const isSettingsView = useIoTStore((state) => state.activeWorkspaceView === "settings");
  // Keep in-flight tracking off React state so rapid relay clicks and PWM slider drags
  // never recreate DashboardContext and re-render the entire workspace tree twice per command.
  const inFlightCountRef = useRef(0);

  const beginLoading = useCallback(() => {
    inFlightCountRef.current += 1;
  }, []);

  const endLoading = useCallback(() => {
    inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
  }, []);

  useEffect(() => {
    const unsubscribe = onMqttStateChange((pin, state) => {
      setPinsState((prev) => (prev[pin] === state ? prev : { ...prev, [pin]: state }));
    });

    return unsubscribe;
  }, [setPinsState]);

  useEffect(() => {
    let hasStoredBroker = false;

    try {
      hasStoredBroker = Boolean(readKvSync(STORAGE_KEYS.MQTT_BROKER_URL));
    } catch {
      hasStoredBroker = false;
    }

    if (!hasSegments && !hasConfiguredBroker && !hasStoredBroker && !isSettingsView) {
      return;
    }

    let cancelled = false;
    let idleId: number | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const loadMqtt = () => {
      if (cancelled || useIoTStore.getState().isLocalWebSocketConnected) return;
      void import("@/features/iot/services/mqtt/init").then(({ initMqtt }) => {
        if (!cancelled && !useIoTStore.getState().isLocalWebSocketConnected) {
          void initMqtt();
        }
      });
    };

    timeoutId = globalThis.setTimeout(() => {
      if (cancelled) return;

      if ("requestIdleCallback" in window) {
        idleId = window.requestIdleCallback(loadMqtt, { timeout: 1000 });
      } else {
        loadMqtt();
      }
    }, 1500);

    return () => {
      cancelled = true;

      if (idleId !== null && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleId);
      }

      if (timeoutId !== null) {
        globalThis.clearTimeout(timeoutId);
      }
    };
  }, [hasSegments, hasConfiguredBroker, isSettingsView]);

  const updatePinOnServer = useCallback(
    async (
      pin: string,
      pinState: boolean,
      origin: CommandOrigin,
      preventMqtt: boolean = false,
      timer?: number,
    ) => {
      return executeSinglePinUpdate(
        pin,
        pinState,
        origin,
        preventMqtt,
        timer,
        setPinsState,
        beginLoading,
        endLoading,
      );
    },
    [setPinsState, beginLoading, endLoading],
  );

  const handleTogglePin = useCallback(
    async (pin: string, origin: CommandOrigin) => {
      const store = useIoTStore.getState();
      const currentState = store.pinsState[pin];
      const matches = store.segments.filter((segment) => segment.pin === pin);
      const segment = matches[0];
      const effectiveCurrentState = resolveEffectiveToggleBase(
        segment,
        currentState,
        store.pinsAnalogValue[pin],
      );
      // Do not infer safety for unclassified outputs, push buttons, timers, or composite members.
      const isOrdinaryLightingSwitch =
        origin === "ui" &&
        matches.length === 1 &&
        segment?.type === "gpio_toggle" &&
        segment.mode !== "push" &&
        segment.outputCategory === "lighting" &&
        !segment.auto_off &&
        !store.compositeDevices.some((device) =>
          getCompositeDeviceMemberIds(device).includes(segment.id),
        );
      const intent = isOrdinaryLightingSwitch ? pendingLightingSwitchIntents.get(pin) : undefined;
      const base =
        intent && activePinAttempts.get(pin) === intent.token && intent.observed === currentState
          ? intent.target
          : effectiveCurrentState;
      const nextState = !base;

      playPinToggleSound(nextState);
      const previousAttempt = activePinAttempts.get(pin);
      const result = updatePinOnServer(pin, nextState, origin, false);
      const attempt = activePinAttempts.get(pin);
      if (isOrdinaryLightingSwitch && attempt && attempt !== previousAttempt) {
        pendingLightingSwitchIntents.set(pin, {
          token: attempt,
          target: nextState,
          observed: currentState,
        });
      }
      return result;
    },
    [updatePinOnServer],
  );

  const handleSetPinState = useCallback(
    async (pin: string, state: boolean, origin: CommandOrigin, preventMqtt: boolean = false) => {
      const currentState = useIoTStore.getState().pinsState[pin];

      if (state !== currentState) {
        playPinToggleSound(state);
      }

      return updatePinOnServer(pin, state, origin, preventMqtt);
    },
    [updatePinOnServer],
  );

  const handleSetPinAnalogValue = useCallback(
    async (pin: string, value: number, origin: CommandOrigin, options?: SetPinAnalogOptions) => {
      return executeAnalogPinUpdate(
        pin,
        value,
        origin,
        options,
        setPinsState,
        beginLoading,
        endLoading,
      );
    },
    [setPinsState, showToast, beginLoading, endLoading],
  );

  const handleBatchPinState = useCallback(
    async (actions: Array<{ targetPin: string; actionOn: boolean }>, origin: CommandOrigin) => {
      return executeBatchPinUpdate(
        actions,
        origin,
        beginLoading,
        endLoading,
        defaultDeviceSyncGateway,
      );
    },
    [beginLoading, endLoading],
  );

  const handleExecuteMacro = useCallback(
    async (macro: Macro, origin: CommandOrigin) => {
      return executeMacroActions(macro, origin, setPinsState, showToast, beginLoading, endLoading);
    },
    [setPinsState, showToast, beginLoading, endLoading],
  );

  const handleReadAnalogInput = useCallback((pin: string): boolean => {
    if (!pin) return false;

    return defaultDeviceSyncGateway.readAnalogInput(pin);
  }, []);

  return {
    isLoadingIoT: false,
    updatePinOnServer,
    handleTogglePin,
    handleSetPinState,
    handleSetPinAnalogValue,
    handleBatchPinState,
    handleExecuteMacro,
    handleReadAnalogInput,
  };
}
