"use client";

import { useEffect } from "react";
import { scheduleIdleTask } from "@/lib/asyncScheduler";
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
    let cancelIdleCleanup: (() => void) | null = null;

    // Acknowledge the loaded bundle immediately on every native launch so Capgo never
    // rolls back the active OTA bundle. Heavy SW/CacheStorage cleanup runs post-paint in idle time.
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
      .then(() => {
        if (!mounted) return;
        console.info("[HomeControl:OTA] Native updater acknowledged the active bundle.", {
          platform: getCapacitorPlatform(),
        });
      })
      .catch((cause: unknown) => {
        if (mounted) console.error("[HomeControl:OTA] notifyAppReady failed.", cause);
      })
      .finally(() => {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      });

    // Defer legacy PWA ServiceWorker/CacheStorage enumeration until after First Paint so
    // Android WebView cold start never competes with CacheStorage IPC on the main thread.
    const rafId = window.requestAnimationFrame(() => {
      cancelIdleCleanup = scheduleIdleTask(() => {
        if (!mounted) return;

        void removeLegacyPwaRuntime()
          .then((wasControlled) => {
            if (mounted) reloadOnceAfterWorkerRemoval(wasControlled);
          })
          .catch((cause: unknown) => {
            console.warn("[HomeControl:OTA] Legacy PWA cleanup failed.", cause);
          });
      }, 2500);
    });

    return () => {
      mounted = false;
      window.cancelAnimationFrame(rafId);
      cancelIdleCleanup?.();

      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, []);

  return null;
}
