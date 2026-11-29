"use client";

import { useEffect } from "react";

function isCapacitorNativeRuntime(): boolean {
  if (typeof window === "undefined") return false;

  const capacitor = (
    window as Window & {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        isNative?: boolean;
        getPlatform?: () => string;
      };
    }
  ).Capacitor;

  if (typeof capacitor?.isNativePlatform === "function") return capacitor.isNativePlatform();
  if (typeof capacitor?.isNative === "boolean") return capacitor.isNative;
  return typeof capacitor?.getPlatform === "function" && capacitor.getPlatform() !== "web";
}

export default function CapacitorUpdaterBootstrap() {
  useEffect(() => {
    if (!isCapacitorNativeRuntime()) return;

    // Must run on every native launch so the updater can confirm bundle health
    // and automatically roll back a bundle that fails to start.
    void import("@capgo/capacitor-updater").then(({ CapacitorUpdater }) => {
      void CapacitorUpdater.notifyAppReady();
    });
  }, []);

  return null;
}
