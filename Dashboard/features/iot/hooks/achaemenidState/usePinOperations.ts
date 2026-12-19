"use client";

import { useCallback, useEffect, useRef } from "react";
import type { Macro, UiToastAction, UiToastType } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { defaultDeviceSyncGateway } from "@/features/iot/services/deviceGatewayAdapter";
import { onMqttStateChange } from "@/features/iot/services/mqtt/client";
import type { IDeviceSyncPort } from "@/features/iot/services/ports";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";
import {
  clampAnalogValue,
  clampPwmResolution,
  getAnalogMaxDuty,
  isAnalogOutputSegment,
} from "@/features/iot/utils/analogOutput";
import type { MacroExecutionPlan } from "@/features/iot/utils/macroEngine";
import {
  canBridgeUserControlPin,
  canBridgeUserExecuteMacro,
  getActiveAuthUserSnapshot,
  reportAuthAuditEvent,
} from "@/lib/authSessionBridge";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { readKvSync } from "@/lib/localDb/indexedKv";

import type { CommandOrigin } from "@/lib/iot/safety-boundary/types";

type AudioModule = typeof import("@/lib/audio");

let cachedAudioModule: AudioModule | null = null;

function playPinToggleSound(isOn: boolean): void {
  if (cachedAudioModule) {
    if (isOn) cachedAudioModule.soundManager.playToggleOn();
    else cachedAudioModule.soundManager.playToggleOff();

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

function beginPinAttempt(pin: string): symbol {
  if (!activePinAttempts.has(pin) && activePinAttempts.size >= 512) {
    const oldest = activePinAttempts.keys().next().value;

    if (oldest !== undefined) activePinAttempts.delete(oldest);
  }

  const token = Symbol(pin);
  activePinAttempts.set(pin, token);

  return token;
}

function endPinAttempt(pin: string, token: symbol): void {
  if (activePinAttempts.get(pin) === token) activePinAttempts.delete(pin);
}

type SetPinsStateFn = (
  updater: Record<string, boolean> | ((prev: Record<string, boolean>) => Record<string, boolean>),
) => void;

type ShowToastFn = (message: string, type: UiToastType, action?: UiToastAction) => void;

type IotWorkerClientModule = typeof import("@/features/iot/workers/iotWorkerClient");

let cachedIotWorkerClient: IotWorkerClientModule | null = null;

function findSegmentByPin(
  segments: readonly import("@/features/iot/hooks/store/types").Segment[],
  pin: string,
): import("@/features/iot/hooks/store/types").Segment | undefined {
  for (let i = 0; i < segments.length; i++) {
    if (segments[i].pin === pin) return segments[i];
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
    if (Object.hasOwn(current, actions[i].targetPin)) {
      hasAny = true;
      break;
    }
  }

  if (!hasAny) return;
  const next = { ...current };

  for (let i = 0; i < actions.length; i++) {
    delete next[actions[i].targetPin];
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

  const isAnalog = isAnalogOutputSegment(segment);

  const nextAnalogDuty = isAnalog
    ? pinState
      ? resolveRestoredAnalogDuty(pin, segment, store)
      : 0
    : undefined;

  const initialState = store.pinsState[pin];
  const initialAnalog = store.pinsAnalogValue[pin];
  const attempt = beginPinAttempt(pin);
  beginLoading();

  try {
    const effectiveTimer = timer !== undefined ? timer : segment?.auto_off;

    const operationSucceeded =
      isAnalog && nextAnalogDuty !== undefined
        ? await syncGateway.syncAnalogPin(pin, nextAnalogDuty, origin, {
            persistenceOnly: preventMqtt,
            autoOff: effectiveTimer,
            notifyPersistence: true,
          })
        : await syncGateway.syncSinglePin(pin, pinState, origin, {
            persistenceOnly: preventMqtt,
            autoOff: effectiveTimer,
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

      if (
        activePinAttempts.get(pin) === attempt &&
        current.pinsState[pin] === initialState &&
        (!isAnalog || current.pinsAnalogValue[pin] === initialAnalog)
      ) {
        setPinsState((prev) => (prev[pin] === pinState ? prev : { ...prev, [pin]: pinState }));

        if (isAnalog && nextAnalogDuty !== undefined) {
          current.setPinsAnalogValue((prev) =>
            prev[pin] === nextAnalogDuty ? prev : { ...prev, [pin]: nextAnalogDuty },
          );
        }

        clearSingleTimerOverride(pin);
      }

      reportAuthAuditEvent({
        action: "device.pin_updated",
        target: segment?.title.trim() || `GPIO ${pin}`,
        allowed: true,
        detail: pinState ? "روشن شد" : "خاموش شد",
      });
    }

    return operationSucceeded;
  } catch (error) {
    console.error("Failed to update pin value:", error);

    if (preventMqtt) {
      store.showToast(`ذخیره تنظیمات «${segment?.title.trim() || "دستگاه"}» انجام نشد.`, "error");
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
}

/**
 * Dispatches Opcode `0x0A` / Local WS, then updates local requested state only if accepted.
 * This is not proof that the device applied the value.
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
    const effectiveTimer =
      options?.timer !== undefined ? options.timer : nextBoolState ? segment?.auto_off : 0;

    const operationSucceeded = await syncGateway.syncAnalogPin(pin, clampedValue, origin, {
      persistenceOnly: options?.preventMqtt,
      autoOff: effectiveTimer,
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

      if (
        activePinAttempts.get(pin) === attempt &&
        current.pinsState[pin] === initialState &&
        current.pinsAnalogValue[pin] === initialAnalog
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
    }

    return operationSucceeded;
  } catch (error) {
    console.error("Failed to update analog pin value:", error);

    if (options?.preventMqtt) {
      store.showToast(`ذخیره تنظیمات «${segment?.title.trim() || "خروجی"}» انجام نشد.`, "error");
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
): Promise<boolean> {
  const actionCount = actions.length;

  if (actionCount === 0) return false;

  const attempts = new Map<string, symbol>();
  beginLoading();

  try {
    const store = useIoTStore.getState();
    const segments = store.segments;
    const segmentByPin = new Map<string, (typeof segments)[number]>();

    for (let i = 0; i < segments.length; i++) {
      segmentByPin.set(segments[i].pin, segments[i]);
    }

    const finalActions = new Map<string, { targetPin: string; actionOn: boolean }>();
    const stateUpdates: Record<string, boolean> = {};
    const analogUpdates: Record<string, number> = {};
    const currentPinsState = store.pinsState;
    let soundPlayed = false;

    const bridgeUser = getActiveAuthUserSnapshot();
    const deniedTitles: string[] = [];

    for (let i = 0; i < actionCount; i++) {
      const action = actions[i];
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

    if (soundPlayed) playPinToggleSound(true);

    const initialStates = { ...store.pinsState };
    const initialAnalog = { ...store.pinsAnalogValue };

    for (const pin of finalActions.keys()) attempts.set(pin, beginPinAttempt(pin));

    const applyAcceptedBatch = () => {
      const current = useIoTStore.getState();

      for (const [pin, token] of attempts) {
        if (
          activePinAttempts.get(pin) !== token ||
          current.pinsState[pin] !== initialStates[pin] ||
          current.pinsAnalogValue[pin] !== initialAnalog[pin]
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
        notifyPersistence: true,
      });

      if (ok && applyAcceptedBatch()) clearActionTimerOverrides(digitalActions);

      return ok;
    }

    const dispatches: Promise<boolean>[] = [];

    if (digitalActions.length > 0) {
      dispatches.push(
        syncGateway.syncBatchPins(digitalActions, origin, {
          notifyPersistence: true,
        }),
      );
    }

    for (let i = 0; i < analogActions.length; i++) {
      const action = analogActions[i];
      const segment = segmentByPin.get(action.targetPin);

      dispatches.push(
        syncGateway.syncAnalogPin(action.targetPin, analogUpdates[action.targetPin] ?? 0, origin, {
          autoOff: action.actionOn ? segment?.auto_off : 0,
          notifyPersistence: true,
        }),
      );
    }

    const results = await Promise.all(dispatches);
    const allSucceeded = results.every(Boolean);

    if (allSucceeded && applyAcceptedBatch()) clearActionTimerOverrides([...finalActions.values()]);

    return allSucceeded;
  } catch (error) {
    console.error("Failed to update batch pin values:", error);

    return false;
  } finally {
    for (const [pin, token] of attempts) endPinAttempt(pin, token);
    endLoading();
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
            const key = reqHeaders[i].key.trim();

            if (key) {
              headers.set(key, reqHeaders[i].value);
            }
          }
        }

        const response = await fetch(request.url, {
          method: request.method,
          headers,
          body: request.method !== "GET" && request.body ? request.body : undefined,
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

  if (plan.blockedActions.length === 1) {
    const msg = plan.blockedActions[0].message.trim();

    if (msg) showToast(msg, "error");
  } else if (plan.blockedActions.length > 1) {
    const seen = new Set<string>();
    const uniqueMessages: string[] = [];

    for (let i = 0; i < plan.blockedActions.length; i++) {
      const msg = plan.blockedActions[i].message.trim();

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
    return { plan, delivered: false };
  }

  const results = await Promise.all(dispatchPromises);
  let delivered = false;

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

export function usePinOperations() {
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
      const currentState = useIoTStore.getState().pinsState[pin];
      const nextState = !currentState;

      playPinToggleSound(nextState);

      return updatePinOnServer(pin, nextState, origin, false);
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
