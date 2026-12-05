"use client";

import { useCallback, useEffect, useRef } from "react";
import type { Macro } from "@/features/iot/hooks/store/types";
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

type SetPinsStateFn = (
  updater: Record<string, boolean> | ((prev: Record<string, boolean>) => Record<string, boolean>),
) => void;

type ShowToastFn = (message: string, type: "success" | "error") => void;

function formatPinStateNotification(
  segment:
    | {
        title: string;
        mode?: "switch" | "push";
        stateLabels?: { active?: string; inactive?: string };
      }
    | undefined,
  state: boolean,
): string {
  const title = segment?.title.trim() || "دستگاه";

  if (segment?.mode === "push") return `فرمان «${title}» اجرا شد.`;

  const stateLabel = (
    state ? segment?.stateLabels?.active : segment?.stateLabels?.inactive
  )?.trim();

  if (stateLabel) return `وضعیت «${title}» به «${stateLabel}» تغییر کرد.`;

  return `${title} ${state ? "روشن" : "خاموش"} شد.`;
}

function formatAnalogOutputNotification(
  segment: { title: string } | undefined,
  value: number,
  max: number,
): string {
  const title = segment?.title.trim() || "خروجی";

  if (value <= 0) return `${title} خاموش شد.`;

  const percent = Math.round((value / max) * 100);
  const formattedPercent = new Intl.NumberFormat("fa-IR").format(percent);

  return `میزان خروجی «${title}» روی ${formattedPercent}٪ تنظیم شد.`;
}

export interface PinsStateMap {
  [pin: string]: boolean;
}

function clearTimerOverrides(pins: string[]): void {
  const store = useIoTStore.getState();
  const next = { ...store.autoOffRemaining };
  let changed = false;

  for (const pin of pins) {
    if (Object.hasOwn(next, pin)) {
      delete next[pin];
      changed = true;
    }
  }

  if (changed) store.setAutoOffRemaining(next);
}

function rollbackSinglePinState(
  prev: PinsStateMap,
  pin: string,
  attemptedState: boolean,
  prevState: boolean | undefined,
): PinsStateMap {
  if (prev[pin] !== attemptedState) return prev;

  if (prevState === undefined) {
    const next: PinsStateMap = {};

    for (const key in prev) {
      if (Object.hasOwn(prev, key) && key !== pin) {
        next[key] = prev[key];
      }
    }

    return next;
  }

  return { ...prev, [pin]: prevState };
}

function rollbackBatchPinState(
  prev: PinsStateMap,
  previousSnapshots: ReadonlyMap<string, boolean | undefined>,
  attemptedUpdates: Readonly<Record<string, boolean>>,
): PinsStateMap {
  let changed = false;

  for (const [pinKey] of previousSnapshots) {
    if (prev[pinKey] === attemptedUpdates[pinKey]) {
      changed = true;
      break;
    }
  }

  if (!changed) return prev;

  const next: PinsStateMap = {};

  for (const key in prev) {
    if (!Object.hasOwn(prev, key)) continue;

    if (previousSnapshots.has(key) && prev[key] === attemptedUpdates[key]) {
      const prevVal = previousSnapshots.get(key);

      if (prevVal !== undefined) {
        next[key] = prevVal;
      }
    } else {
      next[key] = prev[key];
    }
  }

  return next;
}

function resolveAnalogPinResolution(pin: string): number {
  const store = useIoTStore.getState();
  const liveRes = store.pinsPwmResolution[pin];

  if (liveRes !== undefined) return clampPwmResolution(liveRes);

  const segment = store.segments.find((s) => s.pin === pin);

  return clampPwmResolution(segment?.pwmResolution);
}

function resolveRestoredAnalogDuty(pin: string): number {
  const store = useIoTStore.getState();
  const resolution = resolveAnalogPinResolution(pin);
  const lastNonZero = store.pinsLastNonZeroValue[pin];

  if (lastNonZero !== undefined && lastNonZero > 0) {
    return clampAnalogValue(lastNonZero, resolution);
  }

  const segment = store.segments.find((s) => s.pin === pin);

  if (segment?.lastNonZeroValue !== undefined && segment.lastNonZeroValue > 0) {
    return clampAnalogValue(segment.lastNonZeroValue, resolution);
  }

  return getAnalogMaxDuty(resolution);
}

export async function executeSinglePinUpdate(
  pin: string,
  pinState: boolean,
  preventMqtt: boolean,
  timer: number | undefined,
  setPinsState: SetPinsStateFn,
  showToast: ShowToastFn,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort = defaultDeviceSyncGateway,
): Promise<boolean> {
  if (!pin) return false;

  const initialStore = useIoTStore.getState();
  const prevState = initialStore.pinsState[pin];
  const segment = initialStore.segments.find((s) => s.pin === pin);

  if (isReadOnlyInputSegment(segment)) return false;

  let failureNotified = false;

  const contextualToast: ShowToastFn = (message, type) => {
    if (type === "success") return;

    failureNotified = true;
    const title = segment?.title.trim() || "دستگاه";
    showToast(`تغییر وضعیت «${title}» انجام نشد. ${message}`, "error");
  };

  beginLoading();
  const isAnalog = isAnalogOutputSegment(segment);
  const prevAnalogValue = initialStore.pinsAnalogValue[pin];

  const restoreAnalogRollback = () => {
    if (!isAnalog) return;

    useIoTStore.getState().setPinsAnalogValue((prev) => {
      if (prevAnalogValue === undefined) {
        if (!Object.hasOwn(prev, pin)) return prev;
        const next = { ...prev };
        delete next[pin];

        return next;
      }

      return prev[pin] === prevAnalogValue ? prev : { ...prev, [pin]: prevAnalogValue };
    });
  };

  try {
    setPinsState((prev) => (prev[pin] === pinState ? prev : { ...prev, [pin]: pinState }));

    if (isAnalog) {
      const nextAnalogDuty = pinState ? resolveRestoredAnalogDuty(pin) : 0;
      useIoTStore
        .getState()
        .setPinsAnalogValue((prev) =>
          prev[pin] === nextAnalogDuty ? prev : { ...prev, [pin]: nextAnalogDuty },
        );
    }

    const effectiveTimer = timer !== undefined ? timer : segment?.auto_off;

    const delivered = await syncGateway.syncSinglePin(pin, pinState, {
      preventMqtt,
      autoOff: effectiveTimer,
      isPushMode: segment?.mode === "push",
      showToast: contextualToast,
    });

    if (delivered === false) {
      if (!failureNotified) {
        showToast(
          `تغییر وضعیت «${segment?.title.trim() || "دستگاه"}» انجام نشد. ارتباط با دستگاه برقرار نیست؛ اتصال را بررسی کنید.`,
          "error",
        );
      }

      setPinsState((prev) => rollbackSinglePinState(prev, pin, pinState, prevState));
      restoreAnalogRollback();

      return false;
    }

    clearTimerOverrides([pin]);
    showToast(formatPinStateNotification(segment, pinState), "success");

    return true;
  } catch (error) {
    console.error("Failed to update pin value:", error);

    if (!failureNotified) {
      showToast(
        `تغییر وضعیت «${segment?.title.trim() || "دستگاه"}» انجام نشد. دوباره تلاش کنید.`,
        "error",
      );
    }

    setPinsState((prev) => rollbackSinglePinState(prev, pin, pinState, prevState));
    restoreAnalogRollback();

    return false;
  } finally {
    endLoading();
  }
}

export interface SetPinAnalogOptions {
  persistToCloud?: boolean;
  preventMqtt?: boolean;
  timer?: number;
}

/**
 * Updates an `analog_output` PWM pin optimistically (updating `pinsAnalogValue`,
 * `pinsLastNonZeroValue` when > 0, and `pinsState`) and dispatches Opcode `0x0A` / Local WS.
 */
async function executeAnalogPinUpdate(
  pin: string,
  value: number,
  options: SetPinAnalogOptions | undefined,
  setPinsState: SetPinsStateFn,
  showToast: ShowToastFn,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort = defaultDeviceSyncGateway,
): Promise<boolean> {
  if (!pin) return false;

  const store = useIoTStore.getState();
  const segment = store.segments.find((s) => s.pin === pin);

  if (isReadOnlyInputSegment(segment)) return false;

  let failureNotified = false;

  const contextualToast: ShowToastFn = (message, type) => {
    if (type === "success") return;

    failureNotified = true;
    const title = segment?.title.trim() || "خروجی";
    showToast(`تنظیم خروجی «${title}» انجام نشد. ${message}`, "error");
  };

  const resolution = resolveAnalogPinResolution(pin);
  const clampedValue = clampAnalogValue(value, resolution);
  const nextBoolState = clampedValue > 0;
  const persistToCloud = options?.persistToCloud !== false;

  if (persistToCloud) beginLoading();

  const prevState = store.pinsState[pin];
  const prevAnalogValue = store.pinsAnalogValue[pin];

  try {
    store.setPinsAnalogValue((prev) =>
      prev[pin] === clampedValue ? prev : { ...prev, [pin]: clampedValue },
    );

    if (clampedValue > 0) {
      store.setPinsLastNonZeroValue((prev) =>
        prev[pin] === clampedValue ? prev : { ...prev, [pin]: clampedValue },
      );
    }

    setPinsState((prev) =>
      prev[pin] === nextBoolState ? prev : { ...prev, [pin]: nextBoolState },
    );

    const effectiveTimer =
      options?.timer !== undefined ? options.timer : nextBoolState ? segment?.auto_off : 0;

    const delivered = await syncGateway.syncAnalogPin(pin, clampedValue, {
      preventMqtt: options?.preventMqtt,
      autoOff: effectiveTimer,
      persistToCloud,
      showToast: contextualToast,
    });

    if (delivered === false && persistToCloud) {
      if (!failureNotified) {
        showToast(
          `تنظیم خروجی «${segment?.title.trim() || "خروجی"}» انجام نشد. اتصال را بررسی کنید و دوباره تلاش کنید.`,
          "error",
        );
      }

      setPinsState((prev) => rollbackSinglePinState(prev, pin, nextBoolState, prevState));
      useIoTStore.getState().setPinsAnalogValue((prev) => {
        if (prevAnalogValue === undefined) {
          if (!Object.hasOwn(prev, pin)) return prev;
          const next = { ...prev };
          delete next[pin];

          return next;
        }

        return prev[pin] === prevAnalogValue ? prev : { ...prev, [pin]: prevAnalogValue };
      });

      return false;
    }

    if (persistToCloud || clampedValue === 0) {
      clearTimerOverrides([pin]);
    }

    if (persistToCloud && delivered !== false) {
      showToast(
        formatAnalogOutputNotification(segment, clampedValue, getAnalogMaxDuty(resolution)),
        "success",
      );
    }

    return delivered;
  } catch (error) {
    console.error("Failed to update analog pin value:", error);

    if (persistToCloud && !failureNotified) {
      showToast(
        `تنظیم خروجی «${segment?.title.trim() || "خروجی"}» انجام نشد. دوباره تلاش کنید.`,
        "error",
      );
    }

    return false;
  } finally {
    if (persistToCloud) endLoading();
  }
}

export async function executeBatchPinUpdate(
  actions: Array<{ targetPin: string; actionOn: boolean }>,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort = defaultDeviceSyncGateway,
  showToast?: ShowToastFn,
): Promise<boolean> {
  if (actions.length === 0) return false;

  beginLoading();
  const initialStore = useIoTStore.getState();
  const initialPinsState = initialStore.pinsState;
  const previousSnapshots = new Map<string, boolean | undefined>();
  const stateUpdates: Record<string, boolean> = {};
  const analogUpdates: Record<string, number> = {};

  try {
    let soundPlayed = false;

    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];

      if (!previousSnapshots.has(action.targetPin)) {
        previousSnapshots.set(action.targetPin, initialPinsState[action.targetPin]);
      }

      if (action.actionOn !== initialPinsState[action.targetPin]) {
        soundPlayed = true;
      }

      stateUpdates[action.targetPin] = action.actionOn;

      const segment = initialStore.segments.find((s) => s.pin === action.targetPin);

      if (isAnalogOutputSegment(segment)) {
        analogUpdates[action.targetPin] = action.actionOn
          ? resolveRestoredAnalogDuty(action.targetPin)
          : 0;
      }
    }

    if (soundPlayed) playPinToggleSound(true);

    initialStore.setPinsStateAndAnalogValues(stateUpdates, analogUpdates);

    const segmentByPin = new Map(initialStore.segments.map((segment) => [segment.pin, segment]));
    let failureNotified = false;

    const contextualToast: ShowToastFn | undefined = showToast
      ? (message, type) => {
          if (type === "success") return;
          failureNotified = true;
          showToast(`اجرای عملیات گروهی انجام نشد. ${message}`, "error");
        }
      : undefined;

    const delivered = await syncGateway.syncBatchPins(actions, { showToast: contextualToast });

    if (delivered === false) {
      if (showToast && !failureNotified) {
        showToast("اجرای عملیات گروهی انجام نشد. اتصال به دستگاه را بررسی کنید.", "error");
      }

      useIoTStore
        .getState()
        .setPinsState((prev) => rollbackBatchPinState(prev, previousSnapshots, stateUpdates));

      return false;
    }

    clearTimerOverrides(Object.keys(stateUpdates));

    if (showToast) {
      if (actions.length === 1) {
        const action = actions[0];
        showToast(
          formatPinStateNotification(segmentByPin.get(action.targetPin), action.actionOn),
          "success",
        );
      } else {
        const titles = actions.flatMap((action) => {
          const title = segmentByPin.get(action.targetPin)?.title.trim();

          return title ? [title] : [];
        });

        const uniqueTitles = Array.from(new Set(titles));

        const devices = new Intl.ListFormat("fa-IR", {
          style: "long",
          type: "conjunction",
        }).format(uniqueTitles);

        showToast(
          uniqueTitles.length > 0
            ? `وضعیت ${devices} به‌روزرسانی شد.`
            : `وضعیت ${actions.length} دستگاه به‌روزرسانی شد.`,
          "success",
        );
      }
    }

    return true;
  } catch (error) {
    console.error("Failed to update batch pin values:", error);

    useIoTStore
      .getState()
      .setPinsState((prev) => rollbackBatchPinState(prev, previousSnapshots, stateUpdates));

    return false;
  } finally {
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

        for (const header of request.headers ?? []) {
          if (header.key.trim()) {
            headers.set(header.key.trim(), header.value);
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

  return results.some(Boolean);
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
  setPinsState: SetPinsStateFn,
  showToast: ShowToastFn,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort = defaultDeviceSyncGateway,
): Promise<MacroExecutionOutcome> {
  const store = useIoTStore.getState();
  const { evaluateMacroExecution } = await import("@/features/iot/utils/macroEngine");

  const plan = evaluateMacroExecution(macro, {
    segments: store.segments,
    pinsState: store.pinsState,
    pinsAnalogValue: store.pinsAnalogValue,
    pinsPwmResolution: store.pinsPwmResolution,
    now: new Date(),
  });

  const dispatchPromises: Array<Promise<boolean>> = [];

  if (plan.digitalActions.length > 0) {
    dispatchPromises.push(
      executeBatchPinUpdate(plan.digitalActions, beginLoading, endLoading, syncGateway, showToast),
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
          { persistToCloud: true },
          setPinsState,
          showToast,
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

  if (plan.blockedActions.length > 0) {
    const uniqueMessages = Array.from(
      new Set(plan.blockedActions.map((item) => item.message.trim()).filter(Boolean)),
    );

    if (uniqueMessages.length > 0) {
      showToast(uniqueMessages.join(" • "), "error");
    }
  }

  if (dispatchPromises.length === 0) {
    return { plan, delivered: false };
  }

  const results = await Promise.all(dispatchPromises);
  const delivered = results.some(Boolean);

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
      hasStoredBroker = Boolean(window.localStorage.getItem("mqtt_broker_url"));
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
    async (pin: string, pinState: boolean, preventMqtt: boolean = false, timer?: number) => {
      return executeSinglePinUpdate(
        pin,
        pinState,
        preventMqtt,
        timer,
        setPinsState,
        showToast,
        beginLoading,
        endLoading,
      );
    },
    [setPinsState, showToast, beginLoading, endLoading],
  );

  const handleTogglePin = useCallback(
    async (pin: string) => {
      const currentState = useIoTStore.getState().pinsState[pin];
      const nextState = !currentState;

      playPinToggleSound(nextState);

      return updatePinOnServer(pin, nextState, false);
    },
    [updatePinOnServer],
  );

  const handleSetPinState = useCallback(
    async (pin: string, state: boolean, preventMqtt: boolean = false) => {
      const currentState = useIoTStore.getState().pinsState[pin];

      if (state !== currentState) {
        playPinToggleSound(state);
      }

      return updatePinOnServer(pin, state, preventMqtt);
    },
    [updatePinOnServer],
  );

  const handleSetPinAnalogValue = useCallback(
    async (pin: string, value: number, options?: SetPinAnalogOptions) => {
      return executeAnalogPinUpdate(
        pin,
        value,
        options,
        setPinsState,
        showToast,
        beginLoading,
        endLoading,
      );
    },
    [setPinsState, showToast, beginLoading, endLoading],
  );

  const handleBatchPinState = useCallback(
    async (actions: Array<{ targetPin: string; actionOn: boolean }>) => {
      return executeBatchPinUpdate(
        actions,
        beginLoading,
        endLoading,
        defaultDeviceSyncGateway,
        showToast,
      );
    },
    [showToast, beginLoading, endLoading],
  );

  const handleExecuteMacro = useCallback(
    async (macro: Macro) => {
      return executeMacroActions(macro, setPinsState, showToast, beginLoading, endLoading);
    },
    [setPinsState, showToast, beginLoading, endLoading],
  );

  const handleReadAnalogInput = useCallback(
    (pin: string): boolean => {
      if (!pin) return false;

      const delivered = defaultDeviceSyncGateway.readAnalogInput(pin);

      const segment = useIoTStore.getState().segments.find((item) => item.pin === pin);

      if (!delivered) {
        showToast(
          `خواندن مقدار «${segment?.title.trim() || "ورودی"}» انجام نشد. اتصال به دستگاه را بررسی کنید.`,
          "error",
        );
      } else {
        showToast(
          `درخواست خواندن مقدار «${segment?.title.trim() || "ورودی"}» ارسال شد.`,
          "success",
        );
      }

      return delivered;
    },
    [showToast],
  );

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
