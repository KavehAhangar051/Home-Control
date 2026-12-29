/**
 * @file features/iot/services/mqtt/init/mqttMessageHandlers.ts
 * @description MQTT connect and message handlers that translate parsed frames into store updates.
 */

import {
  logicalOutput,
  logicalOutputSnapshot,
} from "../../../utils/outputPolarity";
import {
  getSegmentByPin,
} from "../../../utils/segmentPinIndex";
import {
  recordAnalogInputTelemetry,
  recordAnalogInputTelemetryValue,
  recordDigitalInputTelemetry,
  recordDigitalInputTelemetryValue,
} from "../../../utils/sensorTelemetry";
import type {
  IoTStoreBridge,
} from "../../storeBridge";
import {
  type ParsedMqttStateMessage,
  type ParsedMqttStatusMessage,
  parseMqttStateMessage,
  parseMqttStatusMessage,
} from "../messageParser";
import {
  V2_PRESENCE_OFF_FRAME,
  V2_PRESENCE_ON_FRAME,
  V2_SYNC_REQ_FRAME,
} from "../wireV2";
import {
  logMqttDebug,
} from "./stateUpdateQueue";
import type {
  PinTelemetryPatch,
} from "./stateUpdateQueue";

export function markMqttStatusUnknown(snapshot: IoTStoreBridge): void {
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

  const applyParsedState = (parsedState: ParsedMqttStateMessage) => {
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
        ...(logical.value !== undefined ? { analogValue: logical.value } : {}),
        clearAnalogOnOff: logical.value === undefined && !logical.state,
        ...(parsedState.resolution !== undefined ? { resolution: parsedState.resolution } : {}),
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

            if (val !== undefined && val > 0 && prev[pin] !== val) {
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

  return (topic: string, payload: Uint8Array, _packet?: { retain?: boolean }) => {
    if (!deps.isCurrentGeneration()) return;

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
          .then((state) => applyParsedState(state));
      } else {
        applyParsedState(parseMqttStateMessage(payload));
      }
    }
  };
}
