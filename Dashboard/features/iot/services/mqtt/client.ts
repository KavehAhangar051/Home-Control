import type { MqttClient } from "mqtt";
import type { MqttConfig } from "@/features/iot/hooks/store/types";
import { type MqttQosLevel, readStoredMqttSettings } from "@/lib/contracts/storageContracts";
import { debugLog } from "@/lib/debug";
import { resolveKvStorage } from "@/lib/localDb/indexedKv";
import { getIoTStoreSnapshot } from "../storeBridge";

let client: MqttClient | null = null;

const clientChangeListeners = new Set<(nextClient: MqttClient | null) => void>();

export type StateChangeCallback = (pinId: string, state: boolean) => void;

export const stateCallbacks: StateChangeCallback[] = [];

export const onMqttStateChange = (cb: StateChangeCallback) => {
  stateCallbacks.push(cb);

  return () => {
    const idx = stateCallbacks.indexOf(cb);

    if (idx > -1) stateCallbacks.splice(idx, 1);
  };
};

export interface MqttResolvedSettings {
  brokerUrl: string;
  baseTopic: string;
  qos: 0 | 1 | 2;
  username: string;
  password: string;
}

export interface MqttSettingsDeps {
  storeConfig?: MqttConfig | null;
  storage?: Pick<Storage, "getItem"> | null;
}

export const getMqttSettings = (deps: MqttSettingsDeps = {}): MqttResolvedSettings => {
  const mqttConfig =
    deps.storeConfig !== undefined ? deps.storeConfig : getIoTStoreSnapshot().mqttConfig;

  let storedBrokerUrl: string | null = null;
  let storedBaseTopic: string | null = null;
  let storedQos: MqttQosLevel | null = null;

  try {
    const storage =
      deps.storage !== undefined
        ? deps.storage
        : typeof window !== "undefined"
          ? resolveKvStorage()
          : null;

    const stored = readStoredMqttSettings(storage);
    storedBrokerUrl = stored.brokerUrl;
    storedBaseTopic = stored.baseTopic;
    storedQos = stored.qos;
  } catch (error) {
    debugLog.warn("MQTT", "Could not read saved broker settings; using available defaults.", error);
  }

  const qosVal = mqttConfig?.qos ?? storedQos;
  const qos: MqttQosLevel = qosVal === 0 || qosVal === 1 || qosVal === 2 ? qosVal : 1;
  const configuredBrokerUrl = mqttConfig?.broker_ws_url?.trim() || "";
  const configuredBaseTopic = mqttConfig?.base_topic?.trim() || "";

  return {
    brokerUrl: configuredBrokerUrl || storedBrokerUrl || "wss://broker.mqtty.com:8884/mqtt",
    baseTopic: configuredBaseTopic || storedBaseTopic || "KamyarIoT/Achaemenid",
    qos,
    username: mqttConfig?.username ?? "",
    password: mqttConfig?.password ?? "",
  };
};

export const getMqttClient = () => client;

export const setMqttClient = (newClient: MqttClient | null) => {
  if (client === newClient) return;

  client = newClient;

  for (const listener of [...clientChangeListeners]) {
    try {
      listener(newClient);
    } catch (error) {
      debugLog.warn("MQTT", "Client change listener failed.", error);
    }
  }
};

/**
 * Notifies subscribers when the singleton MQTT client instance is attached or cleared.
 * Settings views use this instead of polling for a newly created client.
 */
export const subscribeMqttClientChange = (
  listener: (nextClient: MqttClient | null) => void,
): (() => void) => {
  clientChangeListeners.add(listener);

  return () => {
    clientChangeListeners.delete(listener);
  };
};

const MQTT_CONNECT_TIMEOUT_MS = 5000;

export async function waitForMqttConnection(timeoutMs = MQTT_CONNECT_TIMEOUT_MS): Promise<boolean> {
  if (client?.connected) return true;

  try {
    const { initMqtt } = await import("./init");
    await initMqtt();
  } catch (error) {
    debugLog.warn("MQTT", "Could not initialize the command transport.", error);

    return false;
  }

  const activeClient = client;

  if (!activeClient) return false;

  if (activeClient.connected) return true;

  return new Promise((resolve) => {
    let settled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const finish = (connected: boolean) => {
      if (settled) return;
      settled = true;

      if (timeoutId !== undefined) clearTimeout(timeoutId);

      activeClient.removeListener("connect", handleConnect);
      resolve(connected || activeClient.connected);
    };

    const handleConnect = () => finish(true);

    activeClient.once("connect", handleConnect);
    timeoutId = setTimeout(() => finish(false), Math.max(0, timeoutMs));

    if (activeClient.connected) finish(true);
  });
}

export interface PublishMqttCommandDeps {
  getClient?: () => Pick<MqttClient, "connected" | "publish"> | null;
  getSettings?: () => MqttResolvedSettings;
  initClient?: () => void;
  warn?: (message: string) => void;
  log?: (message: string) => void;
}

/**
 * Deep module command publisher:
 * Encapsulates client readiness check, lazy initialization, topic resolution,
 * binary buffer transmission, and diagnostic logging in one place.
 *
 * A true result means MQTT.js accepted the publish call locally. This function does not
 * await its publish callback/PUBACK and does not confirm ESP32 receipt or actuation.
 */
export const publishMqttCommand = (
  buf: Uint8Array,
  logLabel?: string,
  deps: PublishMqttCommandDeps = {},
): boolean => {
  const activeClient = deps.getClient ? deps.getClient() : getMqttClient();
  const warn = deps.warn ?? ((msg: string) => console.warn(msg));

  const log =
    deps.log ??
    ((msg: string) => {
      if (process.env.NODE_ENV !== "production") console.log(msg);
    });

  if (!activeClient) {
    // Lazy initialization on first command if not already started
    if (deps.initClient) {
      deps.initClient();
    } else {
      void import("./init").then(({ initMqtt }) => {
        void initMqtt();
      });
    }

    warn(`[MQTT] Client initializing. Cannot publish yet${logLabel ? ` (${logLabel})` : ""}.`);

    return false;
  }

  if (activeClient?.connected) {
    const settings = deps.getSettings ? deps.getSettings() : getMqttSettings();
    const commandTopic = `${settings.baseTopic}/Command`;

    // SAFETY: mqtt.js publish method accepts Uint8Array or Buffer as payload
    activeClient.publish(commandTopic, buf as Buffer, { qos: settings.qos });

    if (logLabel) {
      log(`[MQTT Binary] ${logLabel}`);
    }

    return true;
  }

  warn(`[MQTT] Client not connected. Cannot publish${logLabel ? ` (${logLabel})` : ""}.`);

  return false;
};
