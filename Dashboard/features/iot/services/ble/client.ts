import { getIoTStoreSnapshot } from "../storeBridge";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";

export const BLE_SERVICE_UUID = "6f7d0001-7a2b-4f5a-9c31-4a434841454d";
export const BLE_COMMAND_UUID = "6f7d0002-7a2b-4f5a-9c31-4a434841454d";
export const BLE_DATA_UUID = "6f7d0003-7a2b-4f5a-9c31-4a434841454d";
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

function applyStateNotification(data: Record<string, unknown>): void {
  const store = getIoTStoreSnapshot();

  if (data.type === "ble_ack") {
    if (data.accepted === false) store.showToast("ESP32 فرمان بلوتوث را نپذیرفت.", "error");
    return;
  }

  if (
    (data.type === undefined || data.type === "pin_update") &&
    (data.state !== undefined || data.value !== undefined)
  ) {
    const pin = normalizeManagedPin(String(data.pin ?? ""));
    if (pin === null) return;
    const numericValue =
      typeof data.value === "number" && Number.isFinite(data.value)
        ? Math.min(4095, Math.max(0, Math.round(data.value)))
        : undefined;
    const state =
      data.state !== undefined
        ? data.state === 1 || data.state === true
        : numericValue !== undefined && numericValue > 0;
    store.setPinsState({ [pin]: state });
    if (numericValue !== undefined) {
      store.setPinsAnalogValue({ [pin]: numericValue });
      if (numericValue > 0) store.setPinsLastNonZeroValue({ [pin]: numericValue });
    }
    if (typeof data.resolution === "number" && data.resolution >= 8 && data.resolution <= 12) {
      store.setPinsPwmResolution({ [pin]: Math.round(data.resolution) });
    }
    return;
  }

  if (
    data.type !== "state_sync" ||
    !data.states ||
    typeof data.states !== "object" ||
    Array.isArray(data.states)
  ) return;

  const states: Record<string, boolean> = {};
  for (const [rawPin, value] of Object.entries(data.states)) {
    const pin = normalizeManagedPin(rawPin);
    if (pin !== null && (typeof value === "boolean" || value === 0 || value === 1)) {
      states[pin] = value === true || value === 1;
    }
  }
  if (Object.keys(states).length > 0) store.setPinsState(states);

  if (data.values && typeof data.values === "object" && !Array.isArray(data.values)) {
    const values: Record<string, number> = {};
    for (const [rawPin, value] of Object.entries(data.values)) {
      const pin = normalizeManagedPin(rawPin);
      const numeric = Number(value);
      if (pin !== null && Number.isFinite(numeric)) {
        values[pin] = Math.min(4095, Math.max(0, Math.round(numeric)));
      }
    }
    if (Object.keys(values).length > 0) {
      store.setPinsAnalogValue(values);
      store.setPinsLastNonZeroValue((previous) => {
        const next = { ...previous };
        for (const [pin, value] of Object.entries(values)) {
          if (value > 0) next[pin] = value;
        }
        return next;
      });
    }
  }

  if (data.timers && typeof data.timers === "object" && !Array.isArray(data.timers)) {
    const timers: Record<string, number> = {};
    for (const [rawPin, value] of Object.entries(data.timers)) {
      const pin = normalizeManagedPin(rawPin);
      const numeric = Number(value);
      if (pin !== null && Number.isFinite(numeric) && numeric >= 0) {
        timers[pin] = Math.ceil(numeric);
      }
    }
    store.setAutoOffRemaining(timers);
  }
}
function handleNotification(value: DataView): void {
  try {
    const message: unknown = JSON.parse(decoder.decode(value));
    if (!message || typeof message !== "object" || Array.isArray(message)) return;
    applyStateNotification(message as Record<string, unknown>);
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

    await BleClient.startNotifications(device.deviceId, BLE_SERVICE_UUID, BLE_DATA_UUID, handleNotification);
    if (!(await sendBleCommand({ command: "get_state" }))) {
      throw new Error("کانال امن بلوتوث با ESP32 برقرار نشد؛ اتصال و جفت‌سازی را دوباره امتحان کنید.");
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

export async function sendBleCommand(payload: object, reportFallback = true): Promise<boolean> {
  const currentDeviceId = deviceId;
  if (!currentDeviceId) return false;

  const bytes = encoder.encode(JSON.stringify(payload));
  if (bytes.length === 0) return false;
  if (bytes.length > MAX_COMMAND_BYTES) {
    if (reportFallback) {
      getIoTStoreSnapshot().showToast("حجم فرمان از محدودیت BLE بیشتر است؛ از Wi-Fi استفاده می‌شود.", "error");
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
      getIoTStoreSnapshot().showToast("ارسال فرمان از طریق BLE ناموفق بود؛ مسیر Wi-Fi جایگزین شد.", "error");
    }
    console.warn("[BLE] ESP32 command write failed; falling back to Wi-Fi transports.", error);
    return false;
  }
}
