/**
 * @file features/iot/services/mqtt/init/mqttLifecycle.ts
 * @description MQTT client lifecycle: init, reconnect, suspend for local WS and fallback start.
 */

import {
  STORAGE_KEYS,
} from "@/lib/contracts/storageContracts";
import {
  readKvSync,
} from "@/lib/localDb/indexedKv";
import {
  getIoTStoreSnapshot,
} from "../../storeBridge";
import {
  getMqttClient,
  getMqttSettings,
  setMqttClient,
} from "../client";
import {
  defaultStateQueue,
} from "./stateUpdateQueue";
import {
  markMqttStatusUnknown,
  createMqttConnectHandler,
  createMqttMessageHandler,
} from "./mqttMessageHandlers";
import {
  notifyMqttResume,
} from "./mqttResumeController";

let initPromise: Promise<void> | null = null;
let connectionGeneration = 0;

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
        ...(settings.username ? { username: settings.username } : {}),
        ...(settings.password ? { password: settings.password } : {}),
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
