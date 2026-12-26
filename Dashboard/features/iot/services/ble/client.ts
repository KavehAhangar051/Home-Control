import { deviceTelemetryTracker } from "@/lib/iot/safety-boundary/device-telemetry-tracker";
import { logicalOutput, logicalOutputSnapshot } from "../../utils/outputPolarity";
import type { HardwareCommandPayload } from "../deviceGatewayAdapter";
import { getIoTStoreSnapshot } from "../storeBridge";
import { V2_SYNC_REQ_FRAME } from "../mqtt/wireV2";
import {
  BLE_MAX_TX_BYTES,
  BleChunkReassembler,
  type BleStateNotification,
  chunkBlePayload,
  readBleNotification,
} from "./framing";

const BLE_SERVICE_UUID = "6f7d0001-7a2b-4f5a-9c31-4a434841454d";
const BLE_COMMAND_UUID = "6f7d0002-7a2b-4f5a-9c31-4a434841454d";
const BLE_DATA_UUID = "6f7d0003-7a2b-4f5a-9c31-4a434841454d";
const INITIAL_SYNC_TIMEOUT_MS = 2500;

export interface BleConnectionSnapshot {
  connected: boolean;
  deviceName: string | null;
}

type BleConnectionListener = (snapshot: BleConnectionSnapshot) => void;

let deviceId: string | null = null;
let connection: BleConnectionSnapshot = { connected: false, deviceName: null };
let initialized = false;
let writeQueue: Promise<void> = Promise.resolve();
let initialSyncWaiter: ((synced: boolean) => void) | null = null;

const listeners = new Set<BleConnectionListener>();
const encoder = new TextEncoder();
const reassembler = new BleChunkReassembler();

function publishConnection(next: BleConnectionSnapshot): void {
  if (!next.connected) deviceTelemetryTracker.clearSource("ble");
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

function resolveInitialSyncWaiter(synced: boolean): void {
  const waiter = initialSyncWaiter;

  if (!waiter) return;

  initialSyncWaiter = null;
  waiter(synced);
}

function dataViewToBytes(value: DataView): Uint8Array {
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}

function applyStateNotification(notification: BleStateNotification): void {
  const store = getIoTStoreSnapshot();

  if (notification.kind === "ack") {
    if (!notification.accepted) store.showToast("ESP32 فرمان بلوتوث را نپذیرفت.", "error");

    return;
  }

  if (notification.kind === "aux_node_ack") {
    const label = notification.id !== null ? `#${notification.id} ` : "";

    const msg =
      notification.action === "delete"
        ? `برد کمکی ${label}از ESP32 مرکزی حذف شد.`
        : `برد کمکی ${label}در حافظه ESP32 مرکزی ذخیره شد.`;

    store.showToast(msg, "success");

    return;
  }

  if (notification.kind === "pin_update") {
    const { pin, state, value, resolution } = notification;

    const logical = logicalOutput(
      store.segments.find((s) => s.pin === pin),
      state ?? false,
      value ?? undefined,
      resolution ?? store.pinsPwmResolution[pin],
    );
    if (state !== null) store.setPinsState({ [pin]: logical.state });

    if (logical.value !== undefined) {
      store.setPinsAnalogValue({ [pin]: logical.value });

      if (logical.value > 0) store.setPinsLastNonZeroValue({ [pin]: logical.value });
    }

    if (resolution !== null) store.setPinsPwmResolution({ [pin]: resolution });

    return;
  }

  // The parser also maps command_ack to pin_update; only full state snapshots are observed here.
  for (const [pin, state] of Object.entries(notification.states)) {
    deviceTelemetryTracker.recordPin("ble", pin, state);
  }

  const { states, values } = logicalOutputSnapshot(
    store,
    notification.states,
    notification.values,
    notification.resolutions,
  );
  if (Object.keys(states).length > 0) store.setPinsState(states);

  if (values && Object.keys(values).length > 0) {
    store.setPinsAnalogValue(values);
    store.setPinsLastNonZeroValue((previous) => {
      const next = { ...previous };

      for (const [pin, value] of Object.entries(values)) {
        if (value > 0) next[pin] = value;
      }

      return next;
    });
  }

  if (Object.keys(notification.resolutions).length > 0) {
    store.setPinsPwmResolution(notification.resolutions);
  }

  if (Object.keys(notification.timers).length > 0) {
    store.setAutoOffRemaining(notification.timers);
  }

  if (notification.nodes.length > 0) {
    store.updateAuxNodesOnlineStatus?.(notification.nodes);
  }

  resolveInitialSyncWaiter(true);
}

function handleNotification(value: DataView): void {
  const assembled = reassembler.feed(dataViewToBytes(value));

  if (!assembled) return;

  const notification = readBleNotification(assembled);

  if (notification) applyStateNotification(notification);
}

async function waitForInitialStateSync(targetDeviceId: string): Promise<void> {
  const syncedByNotify = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      if (initialSyncWaiter === finish) {
        initialSyncWaiter = null;
        resolve(false);
      }
    }, INITIAL_SYNC_TIMEOUT_MS);

    const finish = (synced: boolean) => {
      clearTimeout(timer);
      resolve(synced);
    };

    initialSyncWaiter = finish;
  });

  if (syncedByNotify) return;

  try {
    const { BleClient } = await import("@capacitor-community/bluetooth-le");
    const raw = await BleClient.read(targetDeviceId, BLE_SERVICE_UUID, BLE_DATA_UUID);
    const parsed = readBleNotification(dataViewToBytes(raw));

    if (parsed) applyStateNotification(parsed);
  } catch {
    // Non-fatal: notifications remain active for subsequent state updates.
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
      // Stale native GATT handles can remain after WebView suspension.
    }

    deviceId = null;
    reassembler.reset();
    publishConnection({ connected: false, deviceName: null });
  }

  try {
    await BleClient.disconnect(device.deviceId);
  } catch {
    // Clear any residual connection handle on the target device.
  }

  await BleClient.connect(device.deviceId, (disconnectedDeviceId: string) => {
    if (deviceId !== disconnectedDeviceId) return;

    deviceId = null;
    reassembler.reset();
    resolveInitialSyncWaiter(false);
    publishConnection({ connected: false, deviceName: null });
  });

  deviceId = device.deviceId;
  reassembler.reset();

  try {
    await BleClient.startNotifications(
      device.deviceId,
      BLE_SERVICE_UUID,
      BLE_DATA_UUID,
      handleNotification,
    );

    const syncPromise = waitForInitialStateSync(device.deviceId);

    if (!(await sendBleBinaryFrame(V2_SYNC_REQ_FRAME, false))) {
      resolveInitialSyncWaiter(false);
      throw new Error("ارتباط بلوتوث با ESP32 برقرار نشد؛ لطفاً دوباره امتحان کن.");
    }

    await syncPromise;
  } catch (error) {
    deviceId = null;
    reassembler.reset();
    resolveInitialSyncWaiter(false);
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
  reassembler.reset();
  resolveInitialSyncWaiter(false);

  if (currentDeviceId) {
    const { BleClient } = await import("@capacitor-community/bluetooth-le");

    try {
      await BleClient.stopNotifications(currentDeviceId, BLE_SERVICE_UUID, BLE_DATA_UUID);
    } catch {
      // Notification subscription may already have been cleared by the OS.
    }

    try {
      await BleClient.disconnect(currentDeviceId);
    } catch {
      // Disconnect is idempotent.
    }
  }

  publishConnection({ connected: false, deviceName: null });
}

function enqueueBleWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.then(
    () => undefined,
    () => undefined,
  );

  return run;
}

async function writeBlePayload(bytes: Uint8Array, reportFallback: boolean): Promise<boolean> {
  const currentDeviceId = deviceId;

  if (!currentDeviceId || bytes.length === 0) return false;

  if (bytes.length > BLE_MAX_TX_BYTES) {
    if (reportFallback) {
      getIoTStoreSnapshot().showToast(
        "حجم فرمان از محدودیت BLE بیشتر است؛ از Wi-Fi استفاده می‌شود.",
        "error",
      );
    }

    return false;
  }

  const packets = chunkBlePayload(bytes);

  if (packets.length === 0) return false;

  const startedAt = performance.now();

  try {
    const { BleClient } = await import("@capacitor-community/bluetooth-le");
    await enqueueBleWrite(async () => {
      if (deviceId !== currentDeviceId) throw new Error("BLE disconnected before write");

      for (const packet of packets) {
        const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
        await BleClient.write(currentDeviceId, BLE_SERVICE_UUID, BLE_COMMAND_UUID, view);
      }
    });
    console.info(
      `[BLE] GATT write accepted (${packets.length} pkt, ${bytes.length}B) in ${(performance.now() - startedAt).toFixed(1)} ms.`,
    );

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

export async function sendBleCommand(
  payload: HardwareCommandPayload,
  reportFallback = true,
): Promise<boolean> {
  return writeBlePayload(encoder.encode(JSON.stringify(payload)), reportFallback);
}

export async function sendBleBinaryFrame(
  frame: Uint8Array,
  reportFallback = true,
): Promise<boolean> {
  return writeBlePayload(frame, reportFallback);
}
