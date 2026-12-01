"use client";

import { useEffect } from "react";
import { getCapacitorUpdater, isCapacitorNativeRuntime } from "./capacitorUpdaterBridge";

export default function CapacitorUpdaterBootstrap() {
  useEffect(() => {
    if (!isCapacitorNativeRuntime()) return;

    // Must run on every native launch so the updater can confirm bundle health
    // and automatically roll back a bundle that fails to start.
    void getCapacitorUpdater()
      .then((CapacitorUpdater) => CapacitorUpdater.notifyAppReady())
      .catch(() => {});
  }, []);

  return null;
}
