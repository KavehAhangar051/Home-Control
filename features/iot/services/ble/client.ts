import {
  type DecodedJson,
  isJsonFiniteNumber,
  isJsonRecord,
  type JsonRecord,
} from "../jsonBoundary";
import type { HardwareCommandPayload } from "../deviceGatewayAdapter";
import { getIoTStoreSnapshot } from "../storeBridge";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";

const BLE_SERVICE_UUID = "6f7d0001-7a2b-4f5a-9c31-4a434841454d";
const BLE_COMMAND_UUID = "6f7d0002-7a2b-4f5a-9c31-4a434841454d";
const BLE_DATA_UUID = "6f7d0003-7a2b-4f5a-9c31-4a434841454d";
const MAX_COMMAND_BYTES = 244;

export interface BleConnectionSnapshot {
  connected: boolean;
  deviceName: string | null;
}

type BleConnectionListener = (snapshot: BleConnectionSnapshot) => void;

let deviceId: string | null = null;
let connection: BleConnectionSnapshot = { connected: false, deviceName: null };
let initialized = false;
const listeners = new Set<BleConnectionListener>();
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function publishConnection(next: BleConnectionSnapshot): void {
  connection = next;

  for (const listener of listeners) listener(connection);
}

export function getBleConnectionSnapshot(): BleConnectionSnapshot {
  return connection;
}

export function isBleConnected(): boolean {
  return connection.connected && deviceId !== null;
}

export function subscribeBleConnection(listener: BleConnectionListener): () => void {
  listeners.add(listener);
  listener(connection);

  return () => listeners.delete(listener);
}

function normalizeManagedPin(rawPin: string): string | null {
  if (!/^(0|[1-9]\d{0,2})$/.test(rawPin)) return null;
  const pin = Number(rawPin);

  return Number.isInteger(pin) && pin >= 0 && pin <= 127 ? String(pin) : null;
}

/** Decodes one GATT notification body into the JSON boundary; non-JSON throws and is dropped. */
function decodeBleNotification(value: DataView): DecodedJson {
  const parsed: DecodedJson = JSON.parse(decoder.decode(value));

  return parsed;
}

/** ACK for a command the dashboard sent; `accepted === false` means the ESP32 refused it. */
interface BleAckNotification {
  kind: "ack";
  accepted: boolean;
}

/** Single-pin state change pushed by the ESP32. */
interface BlePinUpdateNotification {
  kind: "pin_update";
  pin: string;
  state: boolean | null;
  value: number | null;
  resolution: number | null;
}

/** Full state snapshot pushed after reconnect. */
interface BleStateSyncNotification {
  kind: "state_sync";
  states: Record<string, boolean>;
  values: Record<string, number>;
  timers: Record<string, number>;
}

type BleStateNotification =
  | BleAckNotification
  | BlePinUpdateNotification
  | BleStateSyncNotification;

const ANALOG_MAX = 4095;

function readPinValue(value: DecodedJson): number | null {
  if (!isJsonFiniteNumber(value)) return null;

  return Math.min(ANALOG_MAX, Math.max(0, Math.round(value)));
}

function readBooleanFlag(value: DecodedJson): boolean | null {
  if (value === true || value === 1) return true;

  if (value === false || value === 0) return false;

  return null;
}

function readPinStates(value: DecodedJson): Record<string, boolean> | null {
  if (!isJsonRecord(value)) return null;

  const states: Record<string, boolean> = {};

  for (const [rawPin, rawState] of Object.entries(value)) {
    const pin = normalizeManagedPin(rawPin);
    const state = readBooleanFlag(rawState);

    if (pin !== null && state !== null) states[pin] = state;
  }

  return Object.keys(states).length > 0 ? states : null;
}

function readPinValues(
  value: DecodedJson,
  field: "analog" | "timers",
): Record<string, number> | null {
  if (!isJsonRecord(value)) return null;

  const values: Record<string, number> = {};

  for (const [rawPin, rawValue] of Object.entries(value)) {
    const pin = normalizeManagedPin(rawPin);
    const numeric = readPinValue(rawValue);

    if (pin === null || numeric === null) continue;

    values[pin] = field === "timers" ? Math.ceil(numeric) : numeric;
  }

  return Object.keys(values).length > 0 ? values : null;
}

function readPinUpdateNotification(data: JsonRecord): BlePinUpdateNotification | null {
  const pin = normalizeManagedPin(String(data.pin ?? ""));

  if (pin === null) return null;

  const value = readPinValue(data.value ?? null);
  const rawResolution = data.resolution ?? null;

  const resolution =
    isJsonFiniteNumber(rawResolution) && rawResolution >= 8 && rawResolution <= 12
      ? Math.round(rawResolution)
      : null;

  let state: boolean | null = null;

  if (data.state !== undefined) {
    state =
      data.state === 1 || data.state === true ? true : data.state === 0 || data.state === false;
  } else if (value !== null) {
    state = value > 0;
  }

  return { kind: "pin_update", pin, state, value, resolution };
}

/**
 * Decodes one BLE notification.
 *
 * The ESP32 wire format is JSON, so the payload is decoded at this boundary into a named
 * notification union. Anything that does not match a known message is dropped, which keeps the
 * GATT callback path total: callers never see a partially understood message.
 */
function readBleStateNotification(message: DecodedJson): BleStateNotification | null {
  if (!isJsonRecord(message)) return null;

  if (message.type === "ble_ack") {
    return { kind: "ack", accepted: message.accepted !== false };
  }

  if (message.type === undefined || message.type === "pin_update") {
    if (message.state === undefined && message.value === undefined) return null;

    return readPinUpdateNotification(message);
  }

  if (message.type !== "state_sync") return null;

  return {
    kind: "state_sync",
    states: readPinStates(message.states ?? null) ?? {},
    values: readPinValues(message.values ?? null, "analog") ?? {},
    timers: readPinValues(message.timers ?? null, "timers") ?? {},
  };
}

function applyStateNotification(notification: BleStateNotification): void {
  const store = getIoTStoreSnapshot();

  if (notification.kind === "ack") {
    if (!notification.accepted) store.showToast("ESP32 فرمان بلوتوث را نپذیرفت.", "error");

    return;
  }

  if (notification.kind === "pin_update") {
    const { pin, state, value, resolution } = notification;

    if (state !== null) store.setPinsState({ [pin]: state });

    if (value !== null) {
      store.setPinsAnalogValue({ [pin]: value });

      if (value > 0) store.setPinsLastNonZeroValue({ [pin]: value });
    }

    if (resolution !== null) store.setPinsPwmResolution({ [pin]: resolution });

    return;
  }

  if (Object.keys(notification.states).length > 0) store.setPinsState(notification.states);

  if (Object.keys(notification.values).length > 0) {
    store.setPinsAnalogValue(notification.values);
    store.setPinsLastNonZeroValue((previous) => {
      const next = { ...previous };

      for (const [pin, value] of Object.entries(notification.values)) {
        if (value > 0) next[pin] = value;
      }

      return next;
    });
  }

  if (Object.keys(notification.timers).length > 0) store.setAutoOffRemaining(notification.timers);
}

function handleNotification(value: DataView): void {
  try {
    const notification = readBleStateNotification(decodeBleNotification(value));

    if (notification) applyStateNotification(notification);
  } catch {
    // Ignore partial or non-JSON notifications without blocking GATT callbacks.
  }
}

export async function connectToEsp32Ble(): Promise<string> {
  const { BleClient } = await import("@capacitor-community/bluetooth-le");

  if (!initialized) {
    await BleClient.initialize({ androidNeverForLocation: true });
    initialized = true;
  }

  const device = await BleClient.requestDevice({
    services: [BLE_SERVICE_UUID],
  });

  if (deviceId) {
    try {
      await BleClient.disconnect(deviceId);
    } catch {
      // A stale native GATT handle can remain after Android suspends the WebView.
    }

    deviceId = null;
    publishConnection({ connected: false, deviceName: null });
  }

  try {
    await BleClient.disconnect(device.deviceId);
  } catch {
    // Android may retain a stale GATT connection after a previous WebView process.
  }

  await BleClient.connect(device.deviceId, (disconnectedDeviceId) => {
    if (deviceId !== disconnectedDeviceId) return;
    deviceId = null;
    publishConnection({ connected: false, deviceName: null });
  });

  deviceId = device.deviceId;

  try {
    // ESP32 protects command writes with encrypted GATT permissions. Android needs
    // an explicit bond request; iOS performs pairing automatically on the first
    // protected write below.
    if (isAndroidNativePlatform() && !(await BleClient.isBonded(device.deviceId))) {
      await BleClient.createBond(device.deviceId);
    }

    await BleClient.startNotifications(
      device.deviceId,
      BLE_SERVICE_UUID,
      BLE_DATA_UUID,
      handleNotification,
    );

    if (!(await sendBleCommand({ command: "get_state" }))) {
      throw new Error(
        "کانال امن بلوتوث با ESP32 برقرار نشد؛ اتصال و جفت‌سازی را دوباره امتحان کنید.",
      );
    }
  } catch (error) {
    deviceId = null;
    await BleClient.disconnect(device.deviceId).catch(() => {});
    publishConnection({ connected: false, deviceName: null });
    throw error;
  }

  const deviceName = device.name?.trim() || "Achaemenid";
  publishConnection({ connected: true, deviceName });

  return deviceName;
}

export async function disconnectBle(): Promise<void> {
  const currentDeviceId = deviceId;
  deviceId = null;

  if (currentDeviceId) {
    const { BleClient } = await import("@capacitor-community/bluetooth-le");

    try {
      await BleClient.stopNotifications(currentDeviceId, BLE_SERVICE_UUID, BLE_DATA_UUID);
    } catch {
      // Notification subscription may already have been removed by the OS.
    }

    try {
      await BleClient.disconnect(currentDeviceId);
    } catch {
      // Disconnect is idempotent from the dashboard's perspective.
    }
  }

  publishConnection({ connected: false, deviceName: null });
}

export async function sendBleCommand(
  payload: HardwareCommandPayload,
  reportFallback = true,
): Promise<boolean> {
  const currentDeviceId = deviceId;

  if (!currentDeviceId) return false;

  const bytes = encoder.encode(JSON.stringify(payload));

  if (bytes.length === 0) return false;

  if (bytes.length > MAX_COMMAND_BYTES) {
    if (reportFallback) {
      getIoTStoreSnapshot().showToast(
        "حجم فرمان از محدودیت BLE بیشتر است؛ از Wi-Fi استفاده می‌شود.",
        "error",
      );
    }

    return false;
  }

  const startedAt = performance.now();

  try {
    const { BleClient } = await import("@capacitor-community/bluetooth-le");
    const value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // Write-with-response reliably triggers pairing for the ESP32 encrypted GATT characteristic.
    await BleClient.write(currentDeviceId, BLE_SERVICE_UUID, BLE_COMMAND_UUID, value);
    console.info(`[BLE] GATT write accepted in ${(performance.now() - startedAt).toFixed(1)} ms.`);

    return true;
  } catch (error) {
    if (reportFallback) {
      getIoTStoreSnapshot().showToast(
        "ارسال فرمان از طریق BLE ناموفق بود؛ مسیر Wi-Fi جایگزین شد.",
        "error",
      );
    }

    console.warn("[BLE] ESP32 command write failed; falling back to Wi-Fi transports.", error);

    return false;
  }
}
