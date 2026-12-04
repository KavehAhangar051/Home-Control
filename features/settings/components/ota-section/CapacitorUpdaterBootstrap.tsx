"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater } from "@capgo/capacitor-updater";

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
  const wasControlled =
    navigator.serviceWorker.controller?.scriptURL === expectedWorkerUrl;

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
    if (!Capacitor.isNativePlatform()) return;

    let mounted = true;
    let timeoutId: number | undefined;

    // Acknowledge the loaded bundle immediately on every native launch.
    // Do not wait for network requests, Service Worker cleanup, or app data.
    let readiness: Promise<unknown>;
    try {
      readiness = CapacitorUpdater.notifyAppReady();
    } catch (reason) {
      readiness = Promise.reject(reason);
    }

    const timeout = new Promise<never>((_, reject) => {
      timeoutId = window.setTimeout(
        () => reject(new Error("notifyAppReady did not respond within 15 seconds.")),
        UPDATER_READY_TIMEOUT_MS,
      );
    });

    void Promise.race([readiness, timeout])
      .then(async () => {
        if (!mounted) return;
        const pluginVersion = await CapacitorUpdater.getPluginVersion().catch(() => "unavailable");
        console.info("[HomeControl:OTA] Native updater acknowledged the active bundle.", {
          platform: Capacitor.getPlatform(),
          pluginVersion,
        });
      })
      .catch((reason: unknown) => {
        if (mounted) console.error("[HomeControl:OTA] notifyAppReady failed.", reason);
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
      .catch((reason: unknown) => {
        console.warn("[HomeControl:OTA] Legacy PWA cleanup failed.", reason);
      });

    return () => {
      mounted = false;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, []);

  return null;
}
