"use client";

import { useEffect, useState } from "react";
import { Bluetooth, BluetoothConnected, LoaderCircle } from "lucide-react";
import { useIoTStore } from "@/features/iot";
import {
  connectToEsp32Ble,
  disconnectBle,
  getBleConnectionSnapshot,
  subscribeBleConnection,
  type BleConnectionSnapshot,
} from "@/features/iot/services/ble/client";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";

export default function BleConnectionControl() {
  const [isNative, setIsNative] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<BleConnectionSnapshot>(() =>
    getBleConnectionSnapshot(),
  );
  const showToast = useIoTStore((state) => state.showToast);

  useEffect(() => {
    setIsNative(isCapacitorNativePlatform());
    return subscribeBleConnection(setConnection);
  }, []);

  if (!isNative) return null;

  const handleClick = async () => {
    if (busy) return;
    setBusy(true);

    try {
      if (connection.connected) {
        await disconnectBle();
        showToast("اتصال بلوتوث با ESP32 قطع شد.", "success");
      } else {
        const name = await connectToEsp32Ble();
        showToast(`اتصال بلوتوث با «${name}» برقرار شد.`, "success");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "اتصال بلوتوث برقرار نشد.";
      showToast(message, "error");
    } finally {
      setBusy(false);
    }
  };

  const Icon = busy ? LoaderCircle : connection.connected ? BluetoothConnected : Bluetooth;

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      aria-label={connection.connected ? "قطع اتصال بلوتوث از ESP32" : "اتصال بلوتوث به ESP32"}
      aria-pressed={connection.connected}
      className={`relative z-10 inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-wait disabled:opacity-70 sm:min-h-9 sm:gap-2 sm:px-3 ${
        connection.connected
          ? "border-success/40 bg-success/10 text-success hover:bg-success/15"
          : "border-border-color bg-card-bg text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-text"
      }`}
    >
      <Icon className={`size-4 shrink-0 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />
      <span className="hidden sm:inline">
        {busy ? "در حال اتصال" : connection.connected ? "بلوتوث متصل" : "اتصال BLE"}
      </span>
      {connection.connected && (
        <span className="hidden max-w-24 truncate sm:inline" dir="auto">
          {connection.deviceName}
        </span>
      )}
    </button>
  );
}
