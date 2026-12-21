export interface BleConnectionSnapshot {
  status: "disconnected" | "connecting" | "connected" | "unsupported";
  deviceName?: string | null;
  error?: string | null;
}

let snapshot: BleConnectionSnapshot = { status: "disconnected", deviceName: null, error: null };
const listeners = new Set<(s: BleConnectionSnapshot) => void>();

export function getBleConnectionSnapshot(): BleConnectionSnapshot {
  return snapshot;
}
export function subscribeBleConnection(cb: (s: BleConnectionSnapshot) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export async function connectToEsp32Ble(): Promise<void> {
  snapshot = { status: "unsupported", error: "BLE در این محیط پشتیبانی نمی‌شود" };
  for (const l of listeners) l(snapshot);
}
export async function disconnectBle(): Promise<void> {
  snapshot = { status: "disconnected", deviceName: null, error: null };
  for (const l of listeners) l(snapshot);
}
