import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { deviceTelemetryTracker } from "@/lib/iot/safety-boundary/device-telemetry-tracker";
import { readKvSync } from "@/lib/localDb/indexedKv";
import { logicalOutput, logicalOutputSnapshot } from "../../utils/outputPolarity";
import { getSegmentByPin } from "../../utils/segmentPinIndex";
import {
  recordAnalogInputTelemetry,
  recordAnalogInputTelemetryValue,
  recordDigitalInputTelemetry,
  recordDigitalInputTelemetryValue,
} from "../../utils/sensorTelemetry";
import { getIoTStoreSnapshot, type IoTStoreBridge } from "../storeBridge";
import {
  getMqttClient,
  getMqttSettings,
  type StateChangeCallback,
  setMqttClient,
  stateCallbacks,
} from "./client";
import {
  type ParsedMqttStateMessage,
  type ParsedMqttStatusMessage,
  parseMqttStateMessage,
  parseMqttStatusMessage,
} from "./messageParser";
import { V2_PRESENCE_OFF_FRAME, V2_PRESENCE_ON_FRAME, V2_SYNC_REQ_FRAME } from "./wireV2";

let initPromise: Promise<void> | null = null;
let connectionGeneration = 0;

export const MAX_PENDING_PIN_UPDATES = 256;
export const MQTT_TELEMETRY_BATCH_WINDOW_MS = 85;

const logMqttDebug = (...args: Parameters<typeof console.log>) => {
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
          callbacks[i](pinId, patch.state);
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
          existing.analogValue = undefined;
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
        analogValue,
        clearAnalogOnOff: analogValue !== undefined ? false : clearAnalogOnOff,
        resolution,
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

const defaultStateQueue = createStateUpdateQueue();

function markMqttStatusUnknown(snapshot: IoTStoreBridge): void {
  snapshot.setIsMqttDeviceOnline?.(false);
  snapshot.setIsLocal(snapshot.isLocalWebSocketConnected === true);
  snapshot.setHasReceivedMqttStatus(false);
}

export interface MqttMessageHandlerDeps {
  commandTopic: string;
  stateTopic: string;
  statusTopic: string;
  qos: 0 | 1 | 2;
  isCurrentGeneration: () => boolean;
  getSnapshot: () => IoTStoreBridge;
  queueStateUpdate: (
    pinId: string,
    state: boolean,
    telemetry?: Omit<PinTelemetryPatch, "state">,
  ) => void;
  flushStateUpdates?: () => void;
  publishFrame: (topic: string, buf: Uint8Array, qos: 0 | 1 | 2) => void;
  scheduleMicrotask?: (fn: () => void) => void;
  parseStatusAsync?: (payload: Uint8Array) => Promise<ParsedMqttStatusMessage>;
  parseStateAsync?: (payload: Uint8Array) => Promise<ParsedMqttStateMessage>;
}

export function createMqttConnectHandler(deps: {
  brokerUrl: string;
  commandTopic: string;
  stateTopic: string;
  statusTopic: string;
  qos: 0 | 1 | 2;
  isCurrentGeneration: () => boolean;
  getSnapshot: () => IoTStoreBridge;
  subscribeTopic: (topic: string) => void;
  publishFrame: (topic: string, buf: Uint8Array, qos: 0 | 1 | 2) => void;
  scheduleMicrotask?: (fn: () => void) => void;
}): () => void {
  const schedule = deps.scheduleMicrotask ?? queueMicrotask;

  return () => {
    if (!deps.isCurrentGeneration()) return;

    logMqttDebug(`[MQTT] Connected to ${deps.brokerUrl}!`);
    markMqttStatusUnknown(deps.getSnapshot());
    deps.subscribeTopic(deps.stateTopic);
    deps.subscribeTopic(deps.statusTopic);

    schedule(() => {
      if (!deps.isCurrentGeneration()) return;

      const isPageVisible = deps.getSnapshot().isPageVisible;
      const presenceBuf = isPageVisible ? V2_PRESENCE_ON_FRAME : V2_PRESENCE_OFF_FRAME;
      deps.publishFrame(deps.commandTopic, presenceBuf, deps.qos);
      deps.publishFrame(deps.commandTopic, V2_SYNC_REQ_FRAME, deps.qos);
    });
  };
}

export function createMqttMessageHandler(
  deps: MqttMessageHandlerDeps,
): (topic: string, payload: Uint8Array, packet?: { retain?: boolean }) => void {
  const schedule = deps.scheduleMicrotask ?? queueMicrotask;

  const markEspStatus = (isOnline: boolean) => {
    const snapshot = deps.getSnapshot();
    snapshot.setIsMqttDeviceOnline?.(isOnline);
    snapshot.setIsLocal(isOnline || snapshot.isLocalWebSocketConnected === true);
    snapshot.setHasReceivedMqttStatus(true);

    if (isOnline) {
      logMqttDebug("[MQTT] ESP32 is ONLINE.");
    } else {
      deviceTelemetryTracker.clearSource("mqtt");
      console.warn("[MQTT] ESP32 is OFFLINE (LWT triggered).");
    }
  };

  const applyParsedStatus = (parsedStatus: ParsedMqttStatusMessage) => {
    if (!deps.isCurrentGeneration()) return;

    if (parsedStatus.kind === "online") {
      markEspStatus(true);

      const snapshot = deps.getSnapshot();

      if (parsedStatus.ip && snapshot.localIp !== parsedStatus.ip) {
        snapshot.setLocalIp(parsedStatus.ip);
      }
    } else if (parsedStatus.kind === "offline") {
      markEspStatus(false);
    } else if (parsedStatus.kind === "error") {
      console.error("[MQTT] Failed to parse status JSON", parsedStatus.error);
    }
  };

  const applyParsedState = (
    parsedState: ParsedMqttStateMessage,
    receivedAt: number,
    nonRetained: boolean,
    epoch: number,
  ) => {
    if (!deps.isCurrentGeneration()) return;

    const localWebSocketActive = deps.getSnapshot().isLocalWebSocketConnected === true;

    // Local WebSocket is authoritative for live state and auxiliary-node events.
    // Keep MQTT ping handling alive for presence.
    if (
      localWebSocketActive &&
      (parsedState.kind === "pin_update" ||
        parsedState.kind === "state_sync" ||
        parsedState.kind === "aux_node_ack")
    ) {
      return;
    }

    // MQTT retained packets and packet metadata with unknown retain status are not fresh evidence.
    const currentObservation = nonRetained && epoch === deviceTelemetryTracker.getEpoch("mqtt");

    if (currentObservation && parsedState.kind === "pin_update") {
      deviceTelemetryTracker.recordPin("mqtt", parsedState.pinId, parsedState.state, receivedAt);
    } else if (currentObservation && parsedState.kind === "state_sync") {
      for (const [pin, state] of Object.entries(parsedState.states)) {
        deviceTelemetryTracker.recordPin("mqtt", pin, state, receivedAt);
      }
    }

    if (parsedState.kind === "bus_sync") {
      void import("@/features/iot/hooks/useBusStore").then(({ useBusStore }) => {
        useBusStore.getState().applyBusSyncSnapshot(parsedState.snapshot);
      });
    } else if (parsedState.kind === "aux_node_ack") {
      logMqttDebug(
        `[MQTT] Received aux_node_ack: action=${parsedState.action} nodeId=${parsedState.nodeId}`,
      );
      const snapshot = deps.getSnapshot();

      const toastMsg =
        parsedState.action === "delete"
          ? `برد کمکی #${parsedState.nodeId} از حافظه برد مرکزی حذف شد.`
          : `برد کمکی #${parsedState.nodeId} در برد مرکزی ثبت و همگام‌سازی شد.`;

      snapshot.showToast(toastMsg, "success");
    } else if (parsedState.kind === "pin_update") {
      const label = parsedState.source === "binary" ? "state update" : "JSON state update";
      logMqttDebug(
        `[MQTT] Received ${label} from ESP32: pin=${parsedState.pinId} state=${parsedState.state}${parsedState.value !== undefined ? ` value=${parsedState.value}` : ""}`,
      );

      const snapshot = deps.getSnapshot();
      const segment = getSegmentByPin(snapshot.segments, parsedState.pinId);
      const logical = logicalOutput(
        segment,
        parsedState.state,
        parsedState.value,
        parsedState.resolution ?? snapshot.pinsPwmResolution?.[parsedState.pinId],
      );
      recordAnalogInputTelemetryValue(segment, logical.value);
      recordDigitalInputTelemetryValue(segment, logical.state);
      deps.queueStateUpdate(parsedState.pinId, logical.state, {
        analogValue: logical.value,
        clearAnalogOnOff: logical.value === undefined && !logical.state,
        resolution: parsedState.resolution,
        clearAutoOffTimer: true,
      });
    } else if (parsedState.kind === "state_sync") {
      const snapshot = deps.getSnapshot();
      logMqttDebug(`[MQTT] Received full state sync from ESP32:`, parsedState.states);

      const { states, values } = logicalOutputSnapshot(
        snapshot,
        parsedState.states,
        parsedState.values,
        parsedState.resolutions,
      );
      recordAnalogInputTelemetry(snapshot.segments, values);
      recordDigitalInputTelemetry(snapshot.segments, states);
      if (values && snapshot.setPinsStateAndAnalogValues) {
        snapshot.setPinsStateAndAnalogValues(states, values);
      } else {
        snapshot.setPinsState(states);

        if (values) {
          snapshot.setPinsAnalogValue(values);
        }
      }

      snapshot.setAutoOffRemaining(parsedState.timers);

      if (values) {
        const syncedValues = values;
        snapshot.setPinsLastNonZeroValue((prev) => {
          let changed = false;
          let next = prev;

          for (const pin in syncedValues) {
            const val = syncedValues[pin];

            if (val > 0 && prev[pin] !== val) {
              if (!changed) {
                next = { ...prev };
                changed = true;
              }

              next[pin] = val;
              changed = true;
            }
          }

          return changed ? next : prev;
        });
      }

      if (parsedState.resolutions) {
        snapshot.setPinsPwmResolution(parsedState.resolutions);
      }

      if (parsedState.nodes && parsedState.nodes.length > 0) {
        snapshot.updateAuxNodesOnlineStatus?.(parsedState.nodes);
      }

      if (parsedState.ids && Array.isArray(snapshot.segments)) {
        for (const segment of snapshot.segments) {
          if (segment.type === "placeholder" || !segment.pin) continue;
          const espId = parsedState.ids[String(segment.pin).trim()];

          if (espId && segment.id !== espId) {
            logMqttDebug(
              `[MQTT] Detected segment ID drift on GPIO ${segment.pin}: dashboard=${segment.id}, esp=${espId}`,
            );
          }
        }
      }

      // Commit telemetry received while this snapshot was in flight after the snapshot itself.
      deps.flushStateUpdates?.();
    } else if (parsedState.kind === "ping") {
      schedule(() => {
        if (!deps.isCurrentGeneration()) return;

        const isPageVisible = deps.getSnapshot().isPageVisible;
        const presenceBuf = isPageVisible ? V2_PRESENCE_ON_FRAME : V2_PRESENCE_OFF_FRAME;
        deps.publishFrame(deps.commandTopic, presenceBuf, deps.qos);
      });
    } else if (parsedState.kind === "error") {
      console.error("Failed to parse MQTT state message", parsedState.error);
    }
  };

  return (topic: string, payload: Uint8Array, packet?: { retain?: boolean }) => {
    if (!deps.isCurrentGeneration()) return;
    const receivedAt = Date.now();
    const observationEpoch = deviceTelemetryTracker.getEpoch("mqtt");

    if (topic === deps.statusTopic) {
      if (deps.parseStatusAsync) {
        void deps.parseStatusAsync(payload).then(applyParsedStatus);
      } else {
        applyParsedStatus(parseMqttStatusMessage(payload));
      }
    } else if (topic === deps.stateTopic) {
      if (deps.parseStateAsync) {
        void deps
          .parseStateAsync(payload)
          .then((state) =>
            applyParsedState(state, receivedAt, packet?.retain === false, observationEpoch),
          );
      } else {
        applyParsedState(
          parseMqttStateMessage(payload),
          receivedAt,
          packet?.retain === false,
          observationEpoch,
        );
      }
    }
  };
}

export function buildMqttClientId(randomFn: () => number = Math.random): string {
  return `dashboard_${randomFn().toString(16).substring(2, 10)}`;
}

export const initMqtt = (): Promise<void> => {
  if (getIoTStoreSnapshot().isLocalWebSocketConnected) {
    return Promise.resolve();
  }

  if (getMqttClient()) {
    return Promise.resolve();
  }

  if (initPromise) {
    return initPromise;
  }

  const generation = connectionGeneration;

  initPromise = (async () => {
    const [{ default: mqtt }, { parseMqttStateInWorker, parseMqttStatusInWorker }] =
      await Promise.all([import("mqtt"), import("@/features/iot/workers/iotWorkerClient")]);

    if (generation !== connectionGeneration) return;

    let client = getMqttClient();

    if (!client) {
      const settings = getMqttSettings();
      const commandTopic = `${settings.baseTopic}/Command`;
      const stateTopic = `${settings.baseTopic}/State`;
      const statusTopic = `${settings.baseTopic}/Status`;
      const qos = settings.qos;

      client = mqtt.connect(settings.brokerUrl, {
        clientId: buildMqttClientId(),
        reconnectPeriod: 5000,
        connectTimeout: 15_000,
        keepalive: 60,
        reschedulePings: true,
        clean: true,
        username: settings.username || undefined,
        password: settings.password || undefined,
      });
      setMqttClient(client);

      const isCurrentGeneration = () => generation === connectionGeneration;

      const publishFrame = (topic: string, buf: Uint8Array, targetQos: 0 | 1 | 2) => {
        // SAFETY: mqtt.js publish accepts Uint8Array or Buffer as binary payload
        client?.publish(topic, buf as Buffer, { qos: targetQos });
      };

      const onConnect = createMqttConnectHandler({
        brokerUrl: settings.brokerUrl,
        commandTopic,
        stateTopic,
        statusTopic,
        qos,
        isCurrentGeneration,
        getSnapshot: getIoTStoreSnapshot,
        subscribeTopic: (topic) => {
          client?.subscribe(topic);
        },
        publishFrame,
      });

      const onMessage = createMqttMessageHandler({
        commandTopic,
        stateTopic,
        statusTopic,
        qos,
        isCurrentGeneration,
        getSnapshot: getIoTStoreSnapshot,
        queueStateUpdate: defaultStateQueue.queueStateUpdate,
        flushStateUpdates: defaultStateQueue.flushStateUpdates,
        publishFrame,
        parseStatusAsync: parseMqttStatusInWorker,
        parseStateAsync: parseMqttStateInWorker,
      });

      client.on("connect", onConnect);
      client.on("message", onMessage);

      const markConnectionStatusUnknown = () => {
        if (!isCurrentGeneration()) return;
        deviceTelemetryTracker.clearSource("mqtt");
        markMqttStatusUnknown(getIoTStoreSnapshot());
      };

      client.on("close", markConnectionStatusUnknown);
      client.on("offline", markConnectionStatusUnknown);
      client.on("reconnect", markConnectionStatusUnknown);

      client.on("error", (err) => {
        if (!isCurrentGeneration()) return;

        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("Keepalive timeout")) {
          console.warn("[MQTT] Keepalive timed out; reconnecting.");
          markConnectionStatusUnknown();
          return;
        }

        console.error("[MQTT] Connection error:", err);
      });
    }
  })().finally(() => {
    initPromise = null;
  });

  return initPromise;
};

export const reconnectMqtt = () => {
  markMqttStatusUnknown(getIoTStoreSnapshot());
  connectionGeneration += 1;
  initPromise = null;
  defaultStateQueue.clear();

  const client = getMqttClient();

  if (client) {
    client.end(true);
    setMqttClient(null);
  }

  if (getIoTStoreSnapshot().isLocalWebSocketConnected) {
    return;
  }

  void initMqtt();
};

/**
 * Suspends the global MQTT connection while the Local WebSocket transport is active on the same LAN.
 */
export const suspendMqttForLocalWebSocket = () => {
  connectionGeneration += 1;
  initPromise = null;
  defaultStateQueue.clear();

  const client = getMqttClient();

  if (client) {
    client.end(true);
    setMqttClient(null);
  }

  markMqttStatusUnknown(getIoTStoreSnapshot());
};

/**
 * Starts or resumes MQTT fallback when Local WebSocket is unavailable and broker settings/segments exist.
 */
export const ensureMqttFallbackStarted = () => {
  const snapshot = getIoTStoreSnapshot();

  if (snapshot.isLocalWebSocketConnected) {
    return;
  }

  if (getMqttClient()) {
    notifyMqttResume(true);

    return;
  }

  let hasStoredBroker = false;

  try {
    hasStoredBroker =
      typeof window !== "undefined" && Boolean(readKvSync(STORAGE_KEYS.MQTT_BROKER_URL));
  } catch {
    hasStoredBroker = false;
  }

  if (snapshot.segments.length > 0 || snapshot.mqttConfig?.broker_ws_url || hasStoredBroker) {
    void initMqtt();
  }
};

const MIN_RESUME_SYNC_INTERVAL_MS = 3000;

export type MqttResumeOutcome = "noop" | "throttled" | "synced" | "reconnected";

export interface MqttResumeClientLike {
  connected: boolean;
  publish: (topic: string, payload: Buffer, options: { qos: 0 | 1 | 2 }) => void;
  reconnect?: () => void;
}

export interface MqttResumeControllerDeps {
  getClient: () => MqttResumeClientLike | null;
  getSettings: () => { baseTopic: string; qos: 0 | 1 | 2 };
  now?: () => number;
  minSyncIntervalMs?: number;
  onReconnect?: () => void;
}

/**
 * Coordinates instant MQTT state resynchronization or immediate reconnect
 * when the browser tab wakes up or regains network connectivity.
 */
export function createMqttResumeController(
  deps: MqttResumeControllerDeps,
): (forceSync?: boolean) => MqttResumeOutcome {
  const now = deps.now ?? (() => Date.now());
  const minSyncIntervalMs = deps.minSyncIntervalMs ?? MIN_RESUME_SYNC_INTERVAL_MS;
  let lastSyncAt = Number.NEGATIVE_INFINITY;
  let lastReconnectAt = Number.NEGATIVE_INFINITY;
  let lastReconnectClient: MqttResumeClientLike | null = null;

  return (forceSync = false) => {
    const activeClient = deps.getClient();

    if (!activeClient) {
      return "noop";
    }

    if (!activeClient.connected) {
      const currentNow = now();

      // Native and browser lifecycle events can report the same resume together.
      // Avoid restarting the same disconnected client repeatedly during that burst.
      if (
        activeClient === lastReconnectClient &&
        currentNow - lastReconnectAt < minSyncIntervalMs
      ) {
        return "throttled";
      }

      lastReconnectClient = activeClient;
      lastReconnectAt = currentNow;

      if (activeClient.reconnect instanceof Function) {
        activeClient.reconnect();
      } else {
        deps.onReconnect?.();
      }

      return "reconnected";
    }

    lastReconnectClient = null;
    const currentNow = now();

    if (!forceSync && currentNow - lastSyncAt < minSyncIntervalMs) {
      return "throttled";
    }

    lastSyncAt = currentNow;
    const settings = deps.getSettings();
    const commandTopic = `${settings.baseTopic}/Command`;

    // SAFETY: mqtt.js publish accepts Uint8Array or Buffer as binary payload
    activeClient.publish(commandTopic, V2_PRESENCE_ON_FRAME as Buffer, { qos: settings.qos });

    // SAFETY: mqtt.js publish accepts Uint8Array or Buffer as binary payload
    activeClient.publish(commandTopic, V2_SYNC_REQ_FRAME as Buffer, { qos: settings.qos });

    return "synced";
  };
}

const defaultMqttResume = createMqttResumeController({
  // SAFETY: MqttClient structurally implements connected, publish, and optional reconnect
  getClient: () => getMqttClient() as MqttResumeClientLike | null,
  getSettings: getMqttSettings,
  onReconnect: reconnectMqtt,
});

export const notifyMqttResume = (forceSync = false): MqttResumeOutcome =>
  defaultMqttResume(forceSync);
