"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { getCapacitorUpdater, isCapacitorNativeRuntime } from "./capacitorUpdaterBridge";

export default function CapacitorUpdaterBootstrap() {
  useEffect(() => {
    if (!isCapacitorNativeRuntime()) return;

    let isMounted = true;

    void (async () => {
      try {
        // Remove a Service Worker installed by an older mobile-PWA build before
        // notifying Capgo that the native bundle is healthy. A controlling
        // worker can prevent Capacitor's native plugin bridge from initializing.
        if (Capacitor.isNativePlatform() && "serviceWorker" in navigator) {
          const expectedScope = new URL("./", window.location.href).href;
          const registrations = await navigator.serviceWorker.getRegistrations();

          const ownedRegistrations = registrations.filter(
            (registration) => registration.scope === expectedScope,
          );

          const wasControlled = Boolean(navigator.serviceWorker.controller);

          await Promise.all(ownedRegistrations.map((registration) => registration.unregister()));

          if ("caches" in window) {
            const cacheNames = await caches.keys();

            const dashboardPrefixes = [
              "home-control-pwa-",
              "home-control-shell-",
              "home-control-pages-",
              "home-control-fonts-",
            ];

            await Promise.all(
              cacheNames
                .filter((name) => dashboardPrefixes.some((prefix) => name.startsWith(prefix)))
                .map((name) => caches.delete(name)),
            );
          }

          const reloadUrl = new URL(window.location.href);
          const cleanupMarker = "capacitor-sw-cleanup";
          const alreadyReloaded = reloadUrl.searchParams.get(cleanupMarker) === "1";

          if (wasControlled && !alreadyReloaded) {
            reloadUrl.searchParams.set(cleanupMarker, "1");
            window.location.replace(reloadUrl.href);

            return;
          }

          if (alreadyReloaded) {
            reloadUrl.searchParams.delete(cleanupMarker);
            window.history.replaceState(window.history.state, "", reloadUrl.href);
          }
        }

        const CapacitorUpdater = await getCapacitorUpdater();
        let readinessTimeout: number | undefined;

        try {
          await Promise.race([
            CapacitorUpdater.notifyAppReady(),
            new Promise<never>((_, reject) => {
              readinessTimeout = window.setTimeout(
                () => reject(new Error("notifyAppReady did not respond within 10 seconds.")),
                10000,
              );
            }),
          ]);
        } finally {
          if (readinessTimeout !== undefined) window.clearTimeout(readinessTimeout);
        }

        if (isMounted) {
          console.info("[HomeControl:OTA] Native updater is ready.", {
            platform: Capacitor.getPlatform(),
            native: Capacitor.isNativePlatform(),
            pluginVersion: await CapacitorUpdater.getPluginVersion().catch(() => "unavailable"),
          });
        }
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
