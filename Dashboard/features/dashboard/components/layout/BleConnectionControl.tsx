"use client";

import { useEffect, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import {
  Bluetooth,
  BluetoothConnected,
  LoaderCircle,
} from "@/components/ui/dashboard-direct-icons";
import { useIoTStore } from "@/features/iot";
import {
  type BleConnectionSnapshot,
  connectToEsp32Ble,
  disconnectBle,
  getBleConnectionSnapshot,
  subscribeBleConnection,
} from "@/features/iot/public/BleClient";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import { cn } from "@/lib/utils";

export default function BleConnectionControl() {
  const [isNative, setIsNative] = useState(false);
  const [busy, setBusy] = useState(false);
  const reduceMotion = useDashboardReducedMotion();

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
    <Button
      variant="outline"
      size="icon-lg"
      onClick={handleClick}
      disabled={busy}
      aria-label={connection.connected ? "قطع اتصال بلوتوث از ESP32" : "اتصال بلوتوث به ESP32"}
      aria-pressed={connection.connected}
      className={cn(
        "relative size-11 min-h-11 min-w-11 gap-1.5 rounded-lg px-0 text-xs font-semibold disabled:cursor-wait disabled:opacity-70 @sm/dashboard-header:w-auto @sm/dashboard-header:px-3",
        connection.connected
          ? "border-success/40 bg-success/10 text-success hover:bg-success/15 hover:text-success"
          : "border-border-color bg-card-bg-solid text-sidebar-muted hover:bg-card-hover-bg hover:text-sidebar-text",
      )}
    >
      <Icon
        className={cn("size-4 shrink-0", busy && !reduceMotion && "animate-spin")}
        aria-hidden="true"
      />
      <span className="hidden @sm/dashboard-header:inline">
        {busy ? "در حال اتصال" : connection.connected ? "بلوتوث متصل" : "اتصال BLE"}
      </span>
      {connection.connected && !busy && (
        <span
          aria-hidden="true"
          className="absolute end-1.5 top-1.5 size-1.5 rounded-full bg-success"
        />
      )}
      <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {busy
          ? "در حال برقراری اتصال بلوتوث"
          : connection.connected
            ? `بلوتوث متصل به ${connection.deviceName || "ESP32"}`
            : "بلوتوث قطع است"}
      </span>
    </Button>
  );
}
