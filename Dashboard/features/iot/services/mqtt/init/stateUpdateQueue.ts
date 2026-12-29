/**
 * @file features/iot/services/mqtt/init/stateUpdateQueue.ts
 * @description Thread-safe pending pin/telemetry update queue for incoming MQTT state batches.
 */

import {
  getIoTStoreSnapshot,
  type IoTStoreBridge,
} from "../../storeBridge";
import {
  type StateChangeCallback,
  stateCallbacks,
} from "../client";

export const MAX_PENDING_PIN_UPDATES = 256;
export const MQTT_TELEMETRY_BATCH_WINDOW_MS = 85;

export const logMqttDebug = (...args: Parameters<typeof console.log>) => {
  if (process.env.NODE_ENV !== "production") console.log(...args);
};

export interface PinTelemetryPatch {
  state: boolean;
  analogValue?: number;
  clearAnalogOnOff?: boolean;
  resolution?: number;
  clearAutoOffTimer?: boolean;
}

export interface StateUpdateQueueDeps {
  maxPending?: number;
  /** Coalescing buffer window (ms) for rapid ESP32 telemetry bursts when using default browser scheduling. */
  batchWindowMs?: number;
  scheduleFrame?: (cb: () => void) => number;
  cancelFrame?: (id: number) => void;
  applyPinsState?: IoTStoreBridge["setPinsState"];
  getSnapshot?: () => IoTStoreBridge;
  getCallbacks?: () => readonly StateChangeCallback[];
}

export interface StateUpdateQueue {
  queueStateUpdate: (
    pinId: string,
    state: boolean,
    telemetry?: Omit<PinTelemetryPatch, "state">,
  ) => void;
  flushStateUpdates: () => void;
  clear: () => void;
  getPendingCount: () => number;
}

/**
 * Bounded double-buffered pin state & telemetry update queue.
 * Coalesces high-frequency MQTT digital, analog PWM, resolution, and timer clears
 * into a single animation-frame flush while capping memory under pathological broker traffic.
 */
const TELEMETRY_ANALOG_BIT = 1;
const TELEMETRY_NONZERO_BIT = 2;
const TELEMETRY_RESOLUTION_BIT = 4;
const TELEMETRY_TIMER_CLEAR_BIT = 8;
const TELEMETRY_CLEAR_ANALOG_BIT = 16;

export function createStateUpdateQueue(deps: StateUpdateQueueDeps = {}): StateUpdateQueue {
  const maxPending = Math.max(1, deps.maxPending ?? MAX_PENDING_PIN_UPDATES);
  const batchWindowMs = Math.max(0, deps.batchWindowMs ?? MQTT_TELEMETRY_BATCH_WINDOW_MS);
  const canScheduleFrame = Boolean(deps.scheduleFrame || typeof window !== "undefined");

  const scheduleFrame =
    deps.scheduleFrame ??
    ((cb: () => void) => {
      if (typeof window === "undefined") return 0;

      return batchWindowMs > 0
        ? window.setTimeout(cb, batchWindowMs)
        : window.requestAnimationFrame(cb);
    });

  const cancelFrame =
    deps.cancelFrame ??
    ((id: number) => {
      if (typeof window === "undefined") return;

      if (batchWindowMs > 0) {
        window.clearTimeout(id);
      } else {
        window.cancelAnimationFrame(id);
      }
    });

  const getSnapshot = deps.getSnapshot ?? getIoTStoreSnapshot;

  const applyPinsState = deps.applyPinsState ?? ((updater) => getSnapshot().setPinsState(updater));

  const getCallbacks = deps.getCallbacks ?? (() => stateCallbacks);

  let pendingStateUpdates = new Map<string, PinTelemetryPatch>();
  let processingStateUpdates = new Map<string, PinTelemetryPatch>();
  let pendingTelemetryMask = 0;
  let updateRafId: number | null = null;

  const applyDigitalBatch = (prev: Record<string, boolean>): Record<string, boolean> => {
    let next = prev;
    let changed = false;

    for (const [pinId, patch] of processingStateUpdates) {
      if (prev[pinId] !== patch.state) {
        if (!changed) {
          next = { ...prev };
          changed = true;
        }

        next[pinId] = patch.state;
      }
    }

    return changed ? next : prev;
  };

  const applyAnalogBatch = (prev: Record<string, number>): Record<string, number> => {
    let changed = false;
    let next = prev;

    for (const [pinId, patch] of processingStateUpdates) {
      const targetVal =
        patch.analogValue !== undefined
          ? patch.analogValue
          : patch.clearAnalogOnOff && Object.hasOwn(prev, pinId)
            ? 0
            : undefined;

      if (targetVal !== undefined && prev[pinId] !== targetVal) {
        if (!changed) {
          next = { ...prev };
          changed = true;
        }

        next[pinId] = targetVal;
      }
    }

    return changed ? next : prev;
  };

  const applyNonZeroBatch = (prev: Record<string, number>): Record<string, number> => {
    let changed = false;
    let next = prev;

    for (const [pinId, patch] of processingStateUpdates) {
      const val = patch.analogValue;

      if (val !== undefined && val > 0 && prev[pinId] !== val) {
        if (!changed) {
          next = { ...prev };
          changed = true;
        }

        next[pinId] = val;
      }
    }

    return changed ? next : prev;
  };

  const applyResolutionBatch = (prev: Record<string, number>): Record<string, number> => {
    let changed = false;
    let next = prev;

    for (const [pinId, patch] of processingStateUpdates) {
      const res = patch.resolution;

      if (res !== undefined && prev[pinId] !== res) {
        if (!changed) {
          next = { ...prev };
          changed = true;
        }

        next[pinId] = res;
      }
    }

    return changed ? next : prev;
  };

  const flushStateUpdates = () => {
    if (updateRafId !== null) {
      cancelFrame(updateRafId);
      updateRafId = null;
    }

    if (pendingStateUpdates.size === 0) return;

    // Swap buffers: zero Map allocation per frame
    const temp = pendingStateUpdates;
    pendingStateUpdates = processingStateUpdates;
    processingStateUpdates = temp;
    pendingStateUpdates.clear();

    const telemetryMask = pendingTelemetryMask;
    pendingTelemetryMask = 0;

    const hasAnalogUpdates =
      (telemetryMask & (TELEMETRY_ANALOG_BIT | TELEMETRY_CLEAR_ANALOG_BIT)) !== 0;

    const snapshot = telemetryMask !== 0 || !deps.applyPinsState ? getSnapshot() : null;

    // 1. Commit digital + analog updates atomically in a single store notification when supported
    if (hasAnalogUpdates && !deps.applyPinsState && snapshot?.setPinsStateAndAnalogValues) {
      const digitalPatch: Record<string, boolean> = {};
      const analogPatch: Record<string, number> = {};
      const prevAnalog = snapshot.pinsAnalogValue;

      for (const [pinId, patch] of processingStateUpdates) {
        digitalPatch[pinId] = patch.state;

        if (patch.analogValue !== undefined) {
          analogPatch[pinId] = patch.analogValue;
        } else if (patch.clearAnalogOnOff && Object.hasOwn(prevAnalog, pinId)) {
          analogPatch[pinId] = 0;
        }
      }

      snapshot.setPinsStateAndAnalogValues(digitalPatch, analogPatch);
    } else {
      // Fallback: batch digital pin states separately (also preserves custom applyPinsState injection)
      applyPinsState(applyDigitalBatch);

      if (hasAnalogUpdates && snapshot) {
        snapshot.setPinsAnalogValue(applyAnalogBatch);
      }
    }

    // 2. Batch last non-zero, resolution, and timer clears in the same flush
    if (telemetryMask !== 0 && snapshot) {
      if ((telemetryMask & TELEMETRY_TIMER_CLEAR_BIT) !== 0) {
        let nextTimers: Record<string, number> | null = null;
        const currentTimers = snapshot.autoOffRemaining;

        for (const [pinId, patch] of processingStateUpdates) {
          if (patch.clearAutoOffTimer && (currentTimers[pinId] ?? 0) !== 0) {
            if (!nextTimers) nextTimers = { ...currentTimers };
            nextTimers[pinId] = 0;
          }
        }

        if (nextTimers) {
          snapshot.setAutoOffRemaining(nextTimers);
        }
      }

      if ((telemetryMask & TELEMETRY_NONZERO_BIT) !== 0) {
        snapshot.setPinsLastNonZeroValue(applyNonZeroBatch);
      }

      if ((telemetryMask & TELEMETRY_RESOLUTION_BIT) !== 0) {
        snapshot.setPinsPwmResolution(applyResolutionBatch);
      }
    }

    const callbacks = getCallbacks();
    const cbLen = callbacks.length;

    if (cbLen > 0) {
      for (const [pinId, patch] of processingStateUpdates) {
        for (let i = 0; i < cbLen; i++) {
          callbacks[i]?.(pinId, patch.state);
        }
      }
    }

    processingStateUpdates.clear();
  };

  const handleScheduledFlush = () => {
    updateRafId = null;
    flushStateUpdates();
  };

  const queueStateUpdate = (
    pinId: string,
    state: boolean,
    telemetry?: Omit<PinTelemetryPatch, "state">,
  ) => {
    const analogValue = telemetry?.analogValue;
    const clearAnalogOnOff = telemetry?.clearAnalogOnOff;
    const resolution = telemetry?.resolution;
    const clearAutoOffTimer = telemetry?.clearAutoOffTimer;

    if (analogValue !== undefined) {
      pendingTelemetryMask |= TELEMETRY_ANALOG_BIT;

      if (analogValue > 0) pendingTelemetryMask |= TELEMETRY_NONZERO_BIT;
    } else if (clearAnalogOnOff) {
      pendingTelemetryMask |= TELEMETRY_CLEAR_ANALOG_BIT;
    }

    if (resolution !== undefined) {
      pendingTelemetryMask |= TELEMETRY_RESOLUTION_BIT;
    }

    if (clearAutoOffTimer) {
      pendingTelemetryMask |= TELEMETRY_TIMER_CLEAR_BIT;
    }

    const existing = pendingStateUpdates.get(pinId);

    if (existing) {
      existing.state = state;

      if (analogValue !== undefined) {
        existing.analogValue = analogValue;
        existing.clearAnalogOnOff = false;
      } else if (clearAnalogOnOff !== undefined) {
        existing.clearAnalogOnOff = clearAnalogOnOff;

        if (clearAnalogOnOff) {
          delete existing.analogValue;
        }
      }

      if (resolution !== undefined) {
        existing.resolution = resolution;
      }

      if (clearAutoOffTimer) {
        existing.clearAutoOffTimer = true;
      }
    } else {
      if (pendingStateUpdates.size >= maxPending) {
        const oldestKey = pendingStateUpdates.keys().next().value;

        if (oldestKey !== undefined) {
          pendingStateUpdates.delete(oldestKey);
        }
      }

      pendingStateUpdates.set(pinId, {
        state,
        ...(analogValue !== undefined ? { analogValue } : {}),
        ...(analogValue !== undefined
          ? { clearAnalogOnOff: false }
          : clearAnalogOnOff !== undefined
            ? { clearAnalogOnOff }
            : {}),
        ...(resolution !== undefined ? { resolution } : {}),
        clearAutoOffTimer: Boolean(clearAutoOffTimer),
      });
    }

    if (updateRafId === null && canScheduleFrame) {
      updateRafId = scheduleFrame(handleScheduledFlush);
    }
  };

  const clear = () => {
    if (updateRafId !== null) {
      cancelFrame(updateRafId);
      updateRafId = null;
    }

    pendingTelemetryMask = 0;
    pendingStateUpdates.clear();
    processingStateUpdates.clear();
  };

  return {
    queueStateUpdate,
    flushStateUpdates,
    clear,
    getPendingCount: () => pendingStateUpdates.size,
  };
}

export const defaultStateQueue = createStateUpdateQueue();
