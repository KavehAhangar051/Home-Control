"use client";

import { useEffect } from "react";
import { getCapacitorUpdater, isCapacitorNativeRuntime } from "./capacitorUpdaterBridge";

export default function CapacitorUpdaterBootstrap() {
  useEffect(() => {
    if (!isCapacitorNativeRuntime()) return;

    let isMounted = true;

    void (async () => {
      try {
        const CapacitorUpdater = await getCapacitorUpdater();
        await Promise.race([
          CapacitorUpdater.notifyAppReady(),
          new Promise<never>((_, reject) => {
            window.setTimeout(
              () => reject(new Error("notifyAppReady did not respond within 10 seconds.")),
              10000,
            );
          }),
        ]);
      } catch (reason) {
        if (isMounted) {
          console.error("[HomeControl:OTA] Native updater readiness handshake failed.", reason);
        }
      }
    })();

    return () => {
      isMounted = false;
    };
  }, []);

  return null;
}
