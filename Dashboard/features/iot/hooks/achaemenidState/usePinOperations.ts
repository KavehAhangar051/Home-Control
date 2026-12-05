"use client";

import { useCallback, useEffect, useRef } from "react";
import type { Macro, UiToastAction, UiToastType } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  appendActivityEvent,
  type ActivityCategory,
  type ActivityOutcome,
} from "@/features/iot/services/activityHistory";
import {
  LiveDeviceSyncAdapter,
  defaultDeviceSyncGateway,
} from "@/features/iot/services/deviceGatewayAdapter";
import { onMqttStateChange } from "@/features/iot/services/mqtt/client";
import type { AckResponse, IDeviceSyncPort } from "@/features/iot/services/ports";
import {
  createPinCommandMonitor,
  type PinCommandExpectation,
  type PinCommandMonitor,
  type PinCommandOutcome,
} from "@/features/iot/services/pinAckBus";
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

type ShowToastFn = (message: string, type: UiToastType, action?: UiToastAction) => void;

const DEVICE_CONFIRMATION_TIMEOUT_MS = 2500;

function createRetryAction(retryAttempt: number, retry: () => void): UiToastAction | undefined {
  return retryAttempt < 1 ? { label: "تلاش دوباره", onPress: retry } : undefined;
}

function getCloudflareFailureMessage(result: AckResponse | null): string {
  if (result === null) return "ارتباط با فضای ابری برقرار نشد.";

  return "ذخیره‌سازی در فضای ابری انجام نشد.";
}

function getUnconfirmedMessage(title: string, outcome: PinCommandOutcome): string {
  if (outcome === "acknowledged")
    return `فرمان به «${title}» رسید، اما وضعیت جدید دستگاه هنوز گزارش نشده است.`;

  if (outcome === "state-only")
    return `وضعیت «${title}» تغییر کرد، اما مقدار خروجی به‌طور کامل تأیید نشد.`;

  if (outcome === "mismatch") return `دستگاه «${title}» به وضعیت درخواستی نرسید.`;

  return `پاسخی از «${title}» دریافت نشد؛ وضعیت فعلی دستگاه نامشخص است.`;
}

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

  if (segment?.mode === "push") return `فرمان «${title}» به دستگاه رسید.`;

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

function recordActivity(
  segment: { title: string } | undefined,
  outcome: ActivityOutcome,
  description: string,
  activityContext: string,
  category: ActivityCategory,
): void {
  appendActivityEvent({
    category,
    outcome,
    title: segment?.title.trim() || "دستگاه",
    description: activityContext ? `${activityContext} · ${description}` : description,
  });
}

function formatPinCommandActivityDescription(
  segment:
    | {
        title: string;
        mode?: "switch" | "push";
        stateLabels?: { active?: string; inactive?: string };
      }
    | undefined,
  state: boolean,
): string {
  if (segment?.mode === "push") return "فرمان لحظه‌ای ارسال شد.";

  const stateLabel = (
    state ? segment?.stateLabels?.active : segment?.stateLabels?.inactive
  )?.trim();

  const label = stateLabel || (state ? "روشن" : "خاموش");

  return `فرمان تغییر وضعیت به «${label}» ارسال شد.`;
}

function formatAnalogCommandActivityDescription(value: number, max: number): string {
  if (value <= 0) return "فرمان خاموش کردن خروجی ارسال شد.";

  const percent = Math.round((value / max) * 100);
  const formattedPercent = new Intl.NumberFormat("fa-IR").format(percent);

  return `فرمان تنظیم خروجی روی ${formattedPercent}٪ ارسال شد.`;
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

function rollbackBatchAnalogValues(
  prev: Record<string, number>,
  previousSnapshots: ReadonlyMap<string, number | undefined>,
  attemptedUpdates: Readonly<Record<string, number>>,
): Record<string, number> {
  let changed = false;
  const next = { ...prev };

  for (const [pin, attemptedValue] of Object.entries(attemptedUpdates)) {
    if (!previousSnapshots.has(pin) || prev[pin] !== attemptedValue) continue;
    const previousValue = previousSnapshots.get(pin);

    if (previousValue === undefined) delete next[pin];
    else next[pin] = previousValue;
    changed = true;
  }

  return changed ? next : prev;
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
  retryAttempt = 0,
  activityContext = "کنترل مستقیم",
  activityCategory: ActivityCategory = "device",
): Promise<boolean> {
  if (!pin) return false;

  const initialStore = useIoTStore.getState();
  const prevState = initialStore.pinsState[pin];
  const segment = initialStore.segments.find((item) => item.pin === pin);

  if (isReadOnlyInputSegment(segment)) return false;

  const isAnalog = isAnalogOutputSegment(segment);
  const prevAnalogValue = initialStore.pinsAnalogValue[pin];
  const nextAnalogDuty = isAnalog ? (pinState ? resolveRestoredAnalogDuty(pin) : 0) : undefined;
  const requiresConfirmation = !preventMqtt && syncGateway instanceof LiveDeviceSyncAdapter;
  const monitor = requiresConfirmation ? createPinCommandMonitor(pin) : null;

  if (requiresConfirmation && !monitor) {
    recordActivity(
      segment,
      "failed",
      "فرمان قبلی هنوز در حال تأیید است و فرمان جدید ارسال نشد.",
      activityContext,
      activityCategory,
    );
    showToast(
      `فرمان قبلی برای «${segment?.title.trim() || "دستگاه"}» هنوز در حال بررسی است.`,
      "warning",
    );

    return false;
  }

  let hardwareSent: boolean | undefined;
  let cloudflareResult: AckResponse | null | undefined;

  const restoreAnalogRollback = () => {
    if (!isAnalog || nextAnalogDuty === undefined) return;

    useIoTStore.getState().setPinsAnalogValue((prev) => {
      if (prev[pin] !== nextAnalogDuty) return prev;

      if (prevAnalogValue === undefined) {
        const next = { ...prev };
        delete next[pin];

        return next;
      }

      return { ...prev, [pin]: prevAnalogValue };
    });
  };

  const rollback = () => {
    setPinsState((prev) => rollbackSinglePinState(prev, pin, pinState, prevState));
    restoreAnalogRollback();
  };

  const retryAction = createRetryAction(retryAttempt, () => {
    void executeSinglePinUpdate(
      pin,
      pinState,
      preventMqtt,
      timer,
      setPinsState,
      showToast,
      beginLoading,
      endLoading,
      syncGateway,
      retryAttempt + 1,
      activityContext,
      activityCategory,
    );
  });

  beginLoading();

  try {
    setPinsState((prev) => (prev[pin] === pinState ? prev : { ...prev, [pin]: pinState }));

    if (isAnalog && nextAnalogDuty !== undefined) {
      useIoTStore
        .getState()
        .setPinsAnalogValue((prev) =>
          prev[pin] === nextAnalogDuty ? prev : { ...prev, [pin]: nextAnalogDuty },
        );
    }

    const effectiveTimer = timer !== undefined ? timer : segment?.auto_off;

    const syncOptions = {
      preventMqtt,
      autoOff: effectiveTimer,
      showToast: () => undefined,
      onHardwareDispatch: (sent: boolean) => {
        hardwareSent = sent;
      },
      onCloudflareResult: (result: AckResponse | null) => {
        cloudflareResult = result;
      },
    };

    const delivered =
      isAnalog && nextAnalogDuty !== undefined
        ? await syncGateway.syncAnalogPin(pin, nextAnalogDuty, {
            ...syncOptions,
            persistToCloud: true,
          })
        : await syncGateway.syncSinglePin(pin, pinState, {
            ...syncOptions,
            isPushMode: segment?.mode === "push",
          });

    if (preventMqtt) {
      if (!delivered) {
        rollback();
        recordActivity(
          segment,
          "failed",
          "ذخیره تنظیمات دستگاه ناموفق بود.",
          activityContext,
          activityCategory,
        );
        showToast(
          "ذخیره تنظیمات «" +
            (segment?.title.trim() || "دستگاه") +
            "» انجام نشد. " +
            getCloudflareFailureMessage(cloudflareResult ?? null),
          "error",
          segment?.mode === "push" ? undefined : retryAction,
        );

        return false;
      }

      clearTimerOverrides([pin]);
      recordActivity(
        segment,
        "saved",
        "تنظیمات دستگاه ذخیره شد.",
        activityContext,
        activityCategory,
      );
      showToast(`تنظیمات «${segment?.title.trim() || "دستگاه"}» ذخیره شد.`, "success");

      return true;
    }

    const hardwareWasSent = hardwareSent ?? delivered;

    if (!hardwareWasSent) {
      monitor?.dispose();
      rollback();
      recordActivity(
        segment,
        "failed",
        "فرمان به دستگاه ارسال نشد.",
        activityContext,
        activityCategory,
      );

      const cloudflareDetail =
        cloudflareResult?.success === true
          ? "تغییرات در فضای ابری ذخیره شد، اما فرمان به دستگاه ارسال نشد."
          : cloudflareResult !== undefined
            ? getCloudflareFailureMessage(cloudflareResult)
            : "ارتباط با دستگاه برقرار نیست؛ فرمان ارسال نشد.";

      showToast(
        `فرمان «${segment?.title.trim() || "دستگاه"}» ارسال نشد. ${cloudflareDetail}`,
        "error",
        segment?.mode === "push" ? undefined : retryAction,
      );

      return false;
    }

    if (monitor) {
      const expectation: PinCommandExpectation =
        segment?.mode === "push" ? null : { state: pinState, value: nextAnalogDuty };

      const outcome = await monitor.waitForOutcome(expectation, DEVICE_CONFIRMATION_TIMEOUT_MS);
      monitor.dispose();

      const confirmed = outcome === "confirmed";

      if (!confirmed) {
        if (outcome === "state-only") restoreAnalogRollback();
        else rollback();

        recordActivity(
          segment,
          outcome,
          getUnconfirmedMessage(segment?.title.trim() || "دستگاه", outcome),
          activityContext,
          activityCategory,
        );
        showToast(
          getUnconfirmedMessage(segment?.title.trim() || "دستگاه", outcome),
          outcome === "acknowledged" || outcome === "state-only" ? "warning" : "error",
          segment?.mode === "push" ? undefined : retryAction,
        );

        return false;
      }
    }

    clearTimerOverrides([pin]);

    const successMessage =
      isAnalog && nextAnalogDuty !== undefined
        ? formatAnalogOutputNotification(
            segment,
            nextAnalogDuty,
            getAnalogMaxDuty(resolveAnalogPinResolution(pin)),
          )
        : formatPinStateNotification(segment, pinState);

    const historyDescription = monitor
      ? successMessage
      : formatPinCommandActivityDescription(segment, pinState);

    const cloudflareHistoryWarning =
      cloudflareResult !== undefined && cloudflareResult?.success !== true
        ? ` ${getCloudflareFailureMessage(cloudflareResult)}`
        : "";

    recordActivity(
      segment,
      monitor ? "confirmed" : "sent",
      historyDescription + cloudflareHistoryWarning,
      activityContext,
      activityCategory,
    );

    if (cloudflareResult !== undefined && cloudflareResult?.success !== true) {
      showToast(
        `${successMessage} ${getCloudflareFailureMessage(cloudflareResult)}`,
        "warning",
        segment?.mode === "push" ? undefined : retryAction,
      );
    } else {
      showToast(successMessage, "success");
    }

    return true;
  } catch (error) {
    console.error("Failed to update pin value:", error);
    recordActivity(
      segment,
      "failed",
      "ارسال فرمان تغییر وضعیت با خطا مواجه شد.",
      activityContext,
      activityCategory,
    );
    monitor?.dispose();
    rollback();

    showToast(
      `تغییر وضعیت «${segment?.title.trim() || "دستگاه"}» انجام نشد. دوباره تلاش کنید.`,
      "error",
      segment?.mode === "push" ? undefined : retryAction,
    );

    return false;
  } finally {
    monitor?.dispose();
    endLoading();
  }
}

export interface SetPinAnalogOptions {
  persistToCloud?: boolean;
  preventMqtt?: boolean;
  timer?: number;
  activityContext?: string;
  activityCategory?: ActivityCategory;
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
  retryAttempt = 0,
): Promise<boolean> {
  if (!pin) return false;

  const store = useIoTStore.getState();
  const segment = store.segments.find((item) => item.pin === pin);

  if (isReadOnlyInputSegment(segment)) return false;

  const resolution = resolveAnalogPinResolution(pin);
  const clampedValue = clampAnalogValue(value, resolution);
  const nextBoolState = clampedValue > 0;
  const persistToCloud = options?.persistToCloud !== false;
  const activityContext = options?.activityContext ?? "کنترل مستقیم";
  const activityCategory = options?.activityCategory ?? "device";
  const prevState = store.pinsState[pin];
  const prevAnalogValue = store.pinsAnalogValue[pin];
  const requiresConfirmation = persistToCloud && syncGateway instanceof LiveDeviceSyncAdapter;
  const monitor = requiresConfirmation ? createPinCommandMonitor(pin) : null;

  if (requiresConfirmation && !monitor) {
    recordActivity(
      segment,
      "failed",
      "فرمان قبلی هنوز در حال تأیید است و فرمان جدید ارسال نشد.",
      activityContext,
      activityCategory,
    );
    showToast(
      `فرمان قبلی برای «${segment?.title.trim() || "خروجی"}» هنوز در حال بررسی است.`,
      "warning",
    );

    return false;
  }

  let hardwareSent: boolean | undefined;
  let cloudflareResult: AckResponse | null | undefined;

  const rollbackAnalog = () => {
    useIoTStore.getState().setPinsAnalogValue((prev) => {
      if (prev[pin] !== clampedValue) return prev;

      if (prevAnalogValue === undefined) {
        const next = { ...prev };
        delete next[pin];

        return next;
      }

      return { ...prev, [pin]: prevAnalogValue };
    });
  };

  const rollback = () => {
    setPinsState((prev) => rollbackSinglePinState(prev, pin, nextBoolState, prevState));
    rollbackAnalog();
  };

  const retryAction = createRetryAction(retryAttempt, () => {
    void executeAnalogPinUpdate(
      pin,
      clampedValue,
      options,
      setPinsState,
      showToast,
      beginLoading,
      endLoading,
      syncGateway,
      retryAttempt + 1,
    );
  });

  if (persistToCloud) beginLoading();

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
      showToast: () => undefined,
      onHardwareDispatch: (sent) => {
        hardwareSent = sent;
      },
      onCloudflareResult: (result) => {
        cloudflareResult = result;
      },
    });

    if (!persistToCloud) return hardwareSent ?? delivered;

    const hardwareWasSent = hardwareSent ?? delivered;

    if (!hardwareWasSent) {
      monitor?.dispose();
      rollback();
      recordActivity(
        segment,
        "failed",
        "فرمان تنظیم خروجی به دستگاه ارسال نشد.",
        activityContext,
        activityCategory,
      );

      const cloudflareDetail =
        cloudflareResult?.success === true
          ? "مقدار جدید در فضای ابری ذخیره شد، اما فرمان به دستگاه ارسال نشد."
          : cloudflareResult !== undefined
            ? getCloudflareFailureMessage(cloudflareResult)
            : "ارتباط با دستگاه برقرار نیست؛ فرمان ارسال نشد.";

      showToast(
        `تنظیم خروجی «${segment?.title.trim() || "خروجی"}» انجام نشد. ${cloudflareDetail}`,
        "error",
        retryAction,
      );

      return false;
    }

    if (monitor) {
      const outcome = await monitor.waitForOutcome(
        { state: nextBoolState, value: clampedValue },
        DEVICE_CONFIRMATION_TIMEOUT_MS,
      );

      monitor.dispose();

      if (outcome !== "confirmed") {
        if (outcome === "state-only") rollbackAnalog();
        else rollback();

        recordActivity(
          segment,
          outcome,
          getUnconfirmedMessage(segment?.title.trim() || "خروجی", outcome),
          activityContext,
          activityCategory,
        );
        showToast(
          getUnconfirmedMessage(segment?.title.trim() || "خروجی", outcome),
          outcome === "acknowledged" || outcome === "state-only" ? "warning" : "error",
          retryAction,
        );

        return false;
      }
    }

    clearTimerOverrides([pin]);

    const successMessage = formatAnalogOutputNotification(
      segment,
      clampedValue,
      getAnalogMaxDuty(resolution),
    );

    const historyDescription = monitor
      ? successMessage
      : formatAnalogCommandActivityDescription(clampedValue, getAnalogMaxDuty(resolution));

    const cloudflareHistoryWarning =
      cloudflareResult !== undefined && cloudflareResult?.success !== true
        ? ` ${getCloudflareFailureMessage(cloudflareResult)}`
        : "";

    recordActivity(
      segment,
      monitor ? "confirmed" : "sent",
      historyDescription + cloudflareHistoryWarning,
      activityContext,
      activityCategory,
    );

    if (cloudflareResult !== undefined && cloudflareResult?.success !== true) {
      showToast(
        `${successMessage} ${getCloudflareFailureMessage(cloudflareResult)}`,
        "warning",
        retryAction,
      );
    } else {
      showToast(successMessage, "success");
    }

    return true;
  } catch (error) {
    console.error("Failed to update analog pin value:", error);

    if (persistToCloud) {
      recordActivity(
        segment,
        "failed",
        "ارسال فرمان تنظیم خروجی با خطا مواجه شد.",
        activityContext,
        activityCategory,
      );
    }

    monitor?.dispose();
    rollback();

    showToast(
      `تنظیم خروجی «${segment?.title.trim() || "خروجی"}» انجام نشد. دوباره تلاش کنید.`,
      "error",
      retryAction,
    );

    return false;
  } finally {
    monitor?.dispose();

    if (persistToCloud) endLoading();
  }
}

export async function executeBatchPinUpdate(
  actions: Array<{ targetPin: string; actionOn: boolean }>,
  beginLoading: () => void,
  endLoading: () => void,
  syncGateway: IDeviceSyncPort = defaultDeviceSyncGateway,
  showToast?: ShowToastFn,
  retryAttempt = 0,
  activityContext = "کنترل گروهی",
  activityCategory: ActivityCategory = "device",
): Promise<boolean> {
  if (actions.length === 0) return false;

  beginLoading();
  const initialStore = useIoTStore.getState();
  const previousSnapshots = new Map<string, boolean | undefined>();
  const previousAnalogSnapshots = new Map<string, number | undefined>();
  const stateUpdates: Record<string, boolean> = {};
  const analogUpdates: Record<string, number> = {};
  const segmentByPin = new Map(initialStore.segments.map((segment) => [segment.pin, segment]));
  const finalActions = new Map<string, { targetPin: string; actionOn: boolean }>();
  const expectations = new Map<string, PinCommandExpectation>();
  const monitors = new Map<string, PinCommandMonitor>();
  const deliveryFailures = new Set<string>();
  let digitalHardwareSent: boolean | undefined;
  let digitalDelivered = false;
  const cloudflareResults: Array<AckResponse | null> = [];
  const analogHardwareSent = new Map<string, boolean>();
  const analogDelivered = new Map<string, boolean>();

  const retryableActions = actions.filter(
    (action) => segmentByPin.get(action.targetPin)?.mode !== "push",
  );

  const retryAction =
    showToast && retryableActions.length > 0
      ? createRetryAction(retryAttempt, () => {
          void executeBatchPinUpdate(
            retryableActions,
            beginLoading,
            endLoading,
            syncGateway,
            showToast,
            retryAttempt + 1,
            activityContext,
            activityCategory,
          );
        })
      : undefined;

  const disposeMonitors = () => {
    for (const monitor of monitors.values()) monitor.dispose();
    monitors.clear();
  };

  try {
    let soundPlayed = false;

    for (const action of actions) {
      const pin = action.targetPin;
      const segment = segmentByPin.get(pin);

      if (!previousSnapshots.has(pin)) previousSnapshots.set(pin, initialStore.pinsState[pin]);
      finalActions.set(pin, action);

      if (action.actionOn !== initialStore.pinsState[pin]) soundPlayed = true;
      stateUpdates[pin] = action.actionOn;

      if (isAnalogOutputSegment(segment)) {
        const nextValue = action.actionOn ? resolveRestoredAnalogDuty(pin) : 0;

        if (!previousAnalogSnapshots.has(pin)) {
          previousAnalogSnapshots.set(pin, initialStore.pinsAnalogValue[pin]);
        }

        analogUpdates[pin] = nextValue;
        expectations.set(pin, { state: action.actionOn, value: nextValue });
      } else {
        expectations.set(pin, segment?.mode === "push" ? null : { state: action.actionOn });
      }
    }

    if (soundPlayed) playPinToggleSound(true);

    if (syncGateway instanceof LiveDeviceSyncAdapter) {
      for (const pin of finalActions.keys()) {
        const monitor = createPinCommandMonitor(pin);

        if (!monitor) {
          disposeMonitors();
          recordActivity(
            undefined,
            "failed",
            "عملیات گروهی به دلیل در حال تأیید بودن فرمان قبلی ارسال نشد.",
            activityContext,
            activityCategory,
          );

          if (showToast) {
            showToast("یکی از دستگاه‌ها هنوز در حال تأیید فرمان قبلی است. کمی صبر کنید.", "warning");
          }

          return false;
        }

        monitors.set(pin, monitor);
      }
    }

    initialStore.setPinsStateAndAnalogValues(stateUpdates, analogUpdates);

    const digitalActions = Array.from(finalActions.values()).filter(
      (action) => !isAnalogOutputSegment(segmentByPin.get(action.targetPin)),
    );

    const analogActions = Array.from(finalActions.values()).filter((action) =>
      isAnalogOutputSegment(segmentByPin.get(action.targetPin)),
    );

    const dispatches: Promise<void>[] = [];

    if (digitalActions.length > 0) {
      dispatches.push(
        syncGateway
          .syncBatchPins(digitalActions, {
            showToast: () => undefined,
            onHardwareDispatch: (sent) => {
              digitalHardwareSent = sent;
            },
            onCloudflareResult: (result) => {
              cloudflareResults.push(result);
            },
          })
          .then((delivered) => {
            digitalDelivered = delivered;
          }),
      );
    }

    for (const action of analogActions) {
      const pin = action.targetPin;
      const value = analogUpdates[pin] ?? 0;
      const segment = segmentByPin.get(pin);

      dispatches.push(
        syncGateway
          .syncAnalogPin(pin, value, {
            autoOff: action.actionOn ? segment?.auto_off : 0,
            persistToCloud: true,
            showToast: () => undefined,
            onHardwareDispatch: (sent) => {
              analogHardwareSent.set(pin, sent);
            },
            onCloudflareResult: (result) => {
              cloudflareResults.push(result);
            },
          })
          .then((delivered) => {
            analogDelivered.set(pin, delivered);
          }),
      );
    }

    await Promise.all(dispatches);

    for (const action of digitalActions) {
      const sent = digitalHardwareSent ?? digitalDelivered;

      if (!sent) deliveryFailures.add(action.targetPin);
    }

    for (const action of analogActions) {
      const pin = action.targetPin;
      const sent = analogHardwareSent.get(pin) ?? analogDelivered.get(pin) ?? false;

      if (!sent) deliveryFailures.add(pin);
    }

    const outcomes = new Map<string, PinCommandOutcome>();

    const observedOutcomes = await Promise.all(
      Array.from(finalActions.keys()).map(async (pin) => {
        if (deliveryFailures.has(pin)) return [pin, "timeout"] as const;

        const monitor = monitors.get(pin);

        if (!monitor) return [pin, "confirmed"] as const;

        const outcome = await monitor.waitForOutcome(
          expectations.get(pin) ?? null,
          DEVICE_CONFIRMATION_TIMEOUT_MS,
        );

        return [pin, outcome] as const;
      }),
    );

    for (const [pin, outcome] of observedOutcomes) outcomes.set(pin, outcome);
    const monitoredPins = new Set(monitors.keys());
    disposeMonitors();

    const confirmedPins = new Set<string>();
    const stateOnlyPins = new Set<string>();
    const acknowledgedPins = new Set<string>();
    const failedPins = new Set<string>(deliveryFailures);

    for (const [pin, outcome] of outcomes) {
      if (deliveryFailures.has(pin)) continue;

      if (outcome === "confirmed") {
        confirmedPins.add(pin);
      } else if (outcome === "state-only") {
        stateOnlyPins.add(pin);
      } else if (expectations.get(pin) === null && outcome === "acknowledged") {
        acknowledgedPins.add(pin);
        failedPins.add(pin);
      } else {
        failedPins.add(pin);
      }
    }

    const failedSnapshots = new Map<string, boolean | undefined>();
    const failedUpdates: Record<string, boolean> = {};
    const unresolvedAnalogSnapshots = new Map<string, number | undefined>();
    const unresolvedAnalogUpdates: Record<string, number> = {};

    for (const pin of failedPins) {
      failedSnapshots.set(pin, previousSnapshots.get(pin));
      failedUpdates[pin] = stateUpdates[pin];

      if (Object.hasOwn(analogUpdates, pin)) {
        unresolvedAnalogSnapshots.set(pin, previousAnalogSnapshots.get(pin));
        unresolvedAnalogUpdates[pin] = analogUpdates[pin];
      }
    }

    for (const pin of stateOnlyPins) {
      if (Object.hasOwn(analogUpdates, pin)) {
        unresolvedAnalogSnapshots.set(pin, previousAnalogSnapshots.get(pin));
        unresolvedAnalogUpdates[pin] = analogUpdates[pin];
      }
    }

    if (failedPins.size > 0) {
      useIoTStore
        .getState()
        .setPinsState((prev) => rollbackBatchPinState(prev, failedSnapshots, failedUpdates));
    }

    if (unresolvedAnalogSnapshots.size > 0) {
      useIoTStore
        .getState()
        .setPinsAnalogValue((prev) =>
          rollbackBatchAnalogValues(prev, unresolvedAnalogSnapshots, unresolvedAnalogUpdates),
        );
    }

    clearTimerOverrides(Array.from(confirmedPins));

    const describeAction = (pin: string) => {
      const action = finalActions.get(pin);
      const segment = segmentByPin.get(pin);

      if (!action) return "";

      if (isAnalogOutputSegment(segment)) {
        const duty = analogUpdates[pin] ?? 0;

        return formatAnalogOutputNotification(
          segment,
          duty,
          getAnalogMaxDuty(resolveAnalogPinResolution(pin)),
        );
      }

      return formatPinStateNotification(segment, action.actionOn);
    };

    const confirmedDescriptions = Array.from(confirmedPins).flatMap((pin) => {
      const description = describeAction(pin);

      return description ? [description] : [];
    });

    const cloudflareFailures = Array.from(
      new Set(
        cloudflareResults.flatMap((result) =>
          result === null || result.success !== true ? [getCloudflareFailureMessage(result)] : [],
        ),
      ),
    );

    const cloudflareWarning = cloudflareFailures.length > 0 ? cloudflareFailures.join("؛ ") : "";

    for (const [pin, action] of finalActions) {
      const segment = segmentByPin.get(pin);
      const title = segment?.title.trim() || "دستگاه";
      const outcome = outcomes.get(pin) ?? "timeout";
      const deliveredFailure = deliveryFailures.has(pin);
      let historyOutcome: ActivityOutcome;
      let historyDescription: string;

      if (deliveredFailure) {
        historyOutcome = "failed";
        historyDescription = `فرمان به «${title}» ارسال نشد.`;
      } else if (!monitoredPins.has(pin)) {
        historyOutcome = "sent";
        historyDescription = isAnalogOutputSegment(segment)
          ? formatAnalogCommandActivityDescription(
              analogUpdates[pin] ?? 0,
              getAnalogMaxDuty(resolveAnalogPinResolution(pin)),
            )
          : formatPinCommandActivityDescription(segment, action.actionOn);
      } else if (outcome === "confirmed") {
        historyOutcome = "confirmed";
        historyDescription = describeAction(pin);
      } else {
        historyOutcome = outcome;
        historyDescription = getUnconfirmedMessage(title, outcome);
      }

      if (historyOutcome === "confirmed" && cloudflareWarning) {
        historyDescription = `${historyDescription} ${cloudflareWarning}`;
      }

      recordActivity(
        segment,
        historyOutcome,
        historyDescription,
        activityContext,
        activityCategory,
      );
    }

    if (failedPins.size > 0 || stateOnlyPins.size > 0) {
      if (showToast) {
        const unresolvedPins = [...failedPins, ...stateOnlyPins];

        const unresolvedDescriptions = unresolvedPins.map((pin) => {
          const title = segmentByPin.get(pin)?.title.trim() || "دستگاه";

          if (deliveryFailures.has(pin)) {
            return `فرمان به «${title}» ارسال نشد. ارتباط دستگاه را بررسی کنید.`;
          }

          return getUnconfirmedMessage(title, outcomes.get(pin) ?? "timeout");
        });

        const successPrefix =
          confirmedDescriptions.length > 0
            ? new Intl.NumberFormat("fa-IR").format(confirmedDescriptions.length) +
              " دستگاه تأیید شدند: " +
              new Intl.ListFormat("fa-IR", { style: "long", type: "conjunction" }).format(
                confirmedDescriptions.slice(0, 2),
              ) +
              ". "
            : "";

        const unresolvedSummary = new Intl.ListFormat("fa-IR", {
          style: "long",
          type: "conjunction",
        }).format(unresolvedDescriptions.slice(0, 3));

        const remaining =
          unresolvedDescriptions.length > 3
            ? " و " +
              new Intl.NumberFormat("fa-IR").format(unresolvedDescriptions.length - 3) +
              " مورد دیگر"
            : "";

        const cloudDetail = cloudflareWarning ? ` ${cloudflareWarning}` : "";

        showToast(
          successPrefix + unresolvedSummary + remaining + cloudDetail,
          confirmedPins.size > 0 || stateOnlyPins.size > 0 || acknowledgedPins.size > 0
            ? "warning"
            : "error",
          retryAction,
        );
      }

      return false;
    }

    const firstThree = confirmedDescriptions.slice(0, 3);

    const successSummary =
      confirmedDescriptions.length <= 3
        ? new Intl.ListFormat("fa-IR", { style: "long", type: "conjunction" }).format(
            confirmedDescriptions,
          )
        : new Intl.ListFormat("fa-IR", { style: "long", type: "conjunction" }).format(firstThree) +
          " و " +
          new Intl.NumberFormat("fa-IR").format(confirmedDescriptions.length - 3) +
          " دستگاه دیگر";

    if (showToast) {
      if (cloudflareWarning) {
        showToast(`${successSummary}. ${cloudflareWarning}`, "warning", retryAction);
      } else {
        showToast(successSummary, "success");
      }
    }

    return true;
  } catch (error) {
    console.error("Failed to update batch pin values:", error);

    for (const pin of finalActions.keys()) {
      recordActivity(
        segmentByPin.get(pin),
        "failed",
        "اجرای فرمان گروهی با خطا مواجه شد.",
        activityContext,
        activityCategory,
      );
    }

    disposeMonitors();
    useIoTStore
      .getState()
      .setPinsState((prev) => rollbackBatchPinState(prev, previousSnapshots, stateUpdates));
    useIoTStore
      .getState()
      .setPinsAnalogValue((prev) =>
        rollbackBatchAnalogValues(prev, previousAnalogSnapshots, analogUpdates),
      );

    if (showToast) {
      showToast("اجرای عملیات گروهی انجام نشد. دوباره تلاش کنید.", "error", retryAction);
    }

    return false;
  } finally {
    disposeMonitors();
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
  const activityContext = `دکمه سفارشی «${macro.title}»`;

  if (plan.digitalActions.length > 0) {
    dispatchPromises.push(
      executeBatchPinUpdate(
        plan.digitalActions,
        beginLoading,
        endLoading,
        syncGateway,
        showToast,
        0,
        activityContext,
        "automation",
      ),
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
          {
            persistToCloud: true,
            activityContext,
            activityCategory: "automation",
          },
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
      appendActivityEvent({
        category: "automation",
        outcome: "failed",
        title: macro.title,
        description: uniqueMessages.join(" • "),
      });
      showToast(uniqueMessages.join(" • "), "error");
    }
  }

  if (dispatchPromises.length === 0) {
    if (plan.blockedActions.length === 0) {
      appendActivityEvent({
        category: "automation",
        outcome: "failed",
        title: macro.title,
        description: "هیچ عملیاتی برای اجرا آماده نبود.",
      });
    }

    return { plan, delivered: false };
  }

  const results = await Promise.all(dispatchPromises);
  const delivered = results.some(Boolean);

  if (plan.digitalActions.length === 0 && plan.analogActions.length === 0) {
    appendActivityEvent({
      category: "automation",
      outcome: delivered ? "sent" : "failed",
      title: macro.title,
      description: delivered ? "درخواست‌های HTTP ارسال شدند." : "ارسال درخواست‌های HTTP ناموفق بود.",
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

      const segment = useIoTStore.getState().segments.find((item) => item.pin === pin);
      const title = segment?.title.trim() || "ورودی";

      const sendReadRequest = (retryAttempt = 0): boolean => {
        const monitor = createPinCommandMonitor(pin);

        if (!monitor) {
          recordActivity(
            segment,
            "failed",
            "درخواست قبلی خواندن سنسور هنوز در حال بررسی است.",
            "خواندن سنسور",
            "device",
          );
          showToast(`درخواست قبلی برای خواندن «${title}» هنوز در حال بررسی است.`, "warning");

          return false;
        }

        const delivered = defaultDeviceSyncGateway.readAnalogInput(pin);

        if (!delivered) {
          monitor.dispose();
          recordActivity(
            segment,
            "failed",
            "درخواست خواندن مقدار سنسور ارسال نشد.",
            "خواندن سنسور",
            "device",
          );
          showToast(
            `درخواست خواندن مقدار «${title}» ارسال نشد. اتصال دستگاه را بررسی کنید.`,
            "error",
            createRetryAction(retryAttempt, () => {
              sendReadRequest(retryAttempt + 1);
            }),
          );

          return false;
        }

        void monitor
          .waitForStateUpdate(
            DEVICE_CONFIRMATION_TIMEOUT_MS,
            (update) => update.value !== undefined,
          )
          .then((update) => {
            monitor.dispose();

            if (update?.value !== undefined) {
              recordActivity(
                segment,
                "received",
                "مقدار جدید سنسور از دستگاه دریافت شد.",
                "خواندن سنسور",
                "device",
              );
              showToast(`مقدار جدید «${title}» از دستگاه دریافت شد.`, "success");
            } else {
              recordActivity(
                segment,
                "timeout",
                "پاسخی برای خواندن مقدار سنسور دریافت نشد.",
                "خواندن سنسور",
                "device",
              );
              showToast(
                `پاسخی برای خواندن مقدار «${title}» دریافت نشد.`,
                "error",
                createRetryAction(retryAttempt, () => {
                  sendReadRequest(retryAttempt + 1);
                }),
              );
            }
          });

        return true;
      };

      return sendReadRequest();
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
