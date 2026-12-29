/**
 * @file features/iot/services/mqtt/init/mqttResumeController.ts
 * @description Throttled MQTT resume controller and default resume notifier.
 */

import {
  getMqttClient,
  getMqttSettings,
} from "../client";
import {
  V2_PRESENCE_ON_FRAME,
  V2_SYNC_REQ_FRAME,
} from "../wireV2";
import {
  reconnectMqtt,
} from "./mqttLifecycle";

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
  onReconnect: () => reconnectMqtt(),
});

export const notifyMqttResume = (forceSync = false): MqttResumeOutcome =>
  defaultMqttResume(forceSync);
