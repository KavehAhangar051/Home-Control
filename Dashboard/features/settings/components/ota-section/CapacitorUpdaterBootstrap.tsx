"use client";

import { useEffect } from "react";
import { getCapacitorPlatform, isCapacitorNativePlatform } from "@/lib/capacitor/runtime";

const CLEANUP_MARKER = "capacitor-sw-cleanup";
const UPDATER_READY_TIMEOUT_MS = 15_000;

const CACHE_PREFIXES = [
  "home-control-pwa-",
  "home-control-shell-",
  "home-control-pages-",
  "home-control-fonts-",
];

async function removeLegacyPwaRuntime(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;

  const expectedScope = new URL("/", window.location.origin).href;
  const expectedWorkerUrl = new URL("sw.js", expectedScope).href;
  const registrations = await navigator.serviceWorker.getRegistrations();

  const dashboardRegistrations = registrations.filter(
    (registration) =>
      registration.scope === expectedScope &&
      [registration.active, registration.waiting, registration.installing].some(
        (worker) => worker?.scriptURL === expectedWorkerUrl,
      ),
  );

  const wasControlled = navigator.serviceWorker.controller?.scriptURL === expectedWorkerUrl;

  await Promise.all(dashboardRegistrations.map((registration) => registration.unregister()));

  if ("caches" in window) {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => CACHE_PREFIXES.some((prefix) => name.startsWith(prefix)))
        .map((name) => caches.delete(name)),
    );
  }

  return wasControlled;
}

function reloadOnceAfterWorkerRemoval(wasControlled: boolean): void {
  const url = new URL(window.location.href);
  const alreadyReloaded = url.searchParams.get(CLEANUP_MARKER) === "1";

  if (wasControlled && !alreadyReloaded) {
    url.searchParams.set(CLEANUP_MARKER, "1");
    window.location.replace(url.href);

    return;
  }

  if (alreadyReloaded) {
    url.searchParams.delete(CLEANUP_MARKER);
    window.history.replaceState(window.history.state, "", url.href);
  }
}

export default function CapacitorUpdaterBootstrap() {
  useEffect(() => {
    if (!isCapacitorNativePlatform()) return;

    let mounted = true;
    let timeoutId: number | undefined;

    // Acknowledge the loaded bundle immediately on every native launch.
    // Do not wait for network requests, Service Worker cleanup, or app data.
    // The updater is a native-only dependency. Keep it out of the browser's
    // initial JavaScript graph and load it only after the platform guard.
    const updaterModule = import("@capgo/capacitor-updater");

    const readiness = updaterModule.then(({ CapacitorUpdater }) =>
      CapacitorUpdater.notifyAppReady(),
    );

    const timeout = new Promise<never>((_, reject) => {
      timeoutId = window.setTimeout(
        () => reject(new Error("notifyAppReady did not respond within 15 seconds.")),
        UPDATER_READY_TIMEOUT_MS,
      );
    });

    void Promise.race([readiness, timeout])
      .then(async () => {
        if (!mounted) return;
        const { CapacitorUpdater } = await updaterModule;
        const pluginVersion = await CapacitorUpdater.getPluginVersion().catch(() => "unavailable");
        console.info("[HomeControl:OTA] Native updater acknowledged the active bundle.", {
          platform: getCapacitorPlatform(),
          pluginVersion,
        });
      })
      .catch((cause: unknown) => {
        if (mounted) console.error("[HomeControl:OTA] notifyAppReady failed.", cause);
      })
      .finally(() => {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      });

    // Legacy PWA cleanup runs in parallel and cannot delay the readiness
    // handshake. A controlled page reloads once after unregistering its worker.
    void removeLegacyPwaRuntime()
      .then((wasControlled) => {
        if (mounted) reloadOnceAfterWorkerRemoval(wasControlled);
      })
      .catch((cause: unknown) => {
        console.warn("[HomeControl:OTA] Legacy PWA cleanup failed.", cause);
      });

    return () => {
      mounted = false;

      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, []);

  return null;
}
