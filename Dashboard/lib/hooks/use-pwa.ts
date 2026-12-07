"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import { debugLog } from "@/lib/debug";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt: () => Promise<void>;
}

let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();
const SERVICE_WORKER_BYPASS_RELOAD_KEY = "home-control:sw-bypass-reloaded";

const DASHBOARD_CACHE_PREFIXES = [
  "home-control-pwa-",
  "home-control-shell-",
  "home-control-pages-",
  "home-control-fonts-",
];

function notifyPromptListeners() {
  for (const listener of promptListeners) listener();
}

function subscribeOnline(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);

  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot(): boolean {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

function getServerOnlineSnapshot(): boolean {
  return true;
}

/** SSR-safe reactive online/offline network status hook. */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribeOnline, getOnlineSnapshot, getServerOnlineSnapshot);
}

async function bypassDashboardServiceWorker(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;

  const expectedScope = new URL("./", window.location.href).href;
  const registrations = await navigator.serviceWorker.getRegistrations();

  const dashboardRegistrations = registrations.filter(
    (registration) => registration.scope === expectedScope,
  );

  await Promise.all(dashboardRegistrations.map((registration) => registration.unregister()));

  if ("caches" in window) {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter((name) => DASHBOARD_CACHE_PREFIXES.some((prefix) => name.startsWith(prefix)))
        .map((name) => caches.delete(name)),
    );
  }

  return Boolean(navigator.serviceWorker.controller);
}

/**
 * Registers the static Service Worker in production builds.
 * The ?bypass-sw=1 switch temporarily unregisters this dashboard's worker
 * and clears only its own CacheStorage for mobile troubleshooting.
 */
export function useServiceWorkerRegistration(): void {
  useEffect(() => {
    if (typeof window === "undefined" || isCapacitorNativePlatform()) return;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      // SAFETY: Chrome emits this event with the documented beforeinstallprompt fields.
      cachedDeferredPrompt = event as BeforeInstallPromptEvent;
      notifyPromptListeners();
    };

    const handleAppInstalled = () => {
      cachedDeferredPrompt = null;
      notifyPromptListeners();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    const isMobileDevice =
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      window.matchMedia("(display-mode: standalone)").matches;

    const bypassServiceWorker =
      new URLSearchParams(window.location.search).get("bypass-sw") === "1";

    if (bypassServiceWorker && "serviceWorker" in navigator) {
      let cancelled = false;

      void (async () => {
        try {
          const wasControlled = await bypassDashboardServiceWorker();

          if (cancelled) return;

          const reloadUrl = new URL(window.location.href);

          const alreadyReloaded =
            reloadUrl.searchParams.get("sw-bypass-reloaded") === "1" ||
            (() => {
              try {
                return sessionStorage.getItem(SERVICE_WORKER_BYPASS_RELOAD_KEY) === "1";
              } catch {
                return false;
              }
            })();

          if (wasControlled && !alreadyReloaded) {
            reloadUrl.searchParams.set("sw-bypass-reloaded", "1");

            try {
              sessionStorage.setItem(SERVICE_WORKER_BYPASS_RELOAD_KEY, "1");
            } catch {
              // The URL marker still prevents a reload loop without session storage.
            }

            window.location.replace(reloadUrl.href);

            return;
          }

          if (!wasControlled) {
            reloadUrl.searchParams.delete("sw-bypass-reloaded");
            window.history.replaceState(window.history.state, "", reloadUrl.href);

            try {
              sessionStorage.removeItem(SERVICE_WORKER_BYPASS_RELOAD_KEY);
            } catch {
              // Ignore restricted session storage.
            }
          }

          debugLog.info("PWA", "Service Worker bypass is active for this dashboard session.", {
            controlled: Boolean(navigator.serviceWorker.controller),
          });
        } catch {
          debugLog.warn("PWA", "Could not bypass the dashboard Service Worker.");
        }
      })();

      return () => {
        cancelled = true;
        window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
        window.removeEventListener("appinstalled", handleAppInstalled);
      };
    }

    let cancelDeferredRegistration: (() => void) | null = null;

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      if (isMobileDevice) {
        let registered = false;
        let idleTimer: number | null = null;

        const registerMobileWorker = () => {
          if (registered) return;
          registered = true;
          cleanupTriggers();

          navigator.serviceWorker
            .register("./sw.js", { scope: "./", updateViaCache: "none" })
            .then((registration) => {
              debugLog.info("PWA", "Mobile Service Worker registered.", {
                scope: registration.scope,
                waiting: Boolean(registration.waiting),
              });
              void registration.update().catch((cause: unknown) => {
                debugLog.warn("PWA", "Background update check failed.", cause);
              });
            })
            .catch((error) => {
              debugLog.warn("PWA", "Mobile Service Worker registration failed.", error);
            });
        };

        const onFirstInteraction = () => registerMobileWorker();

        const scheduleAfterLoad = () => {
          window.addEventListener("pointerdown", onFirstInteraction, { once: true, passive: true });
          window.addEventListener("keydown", onFirstInteraction, { once: true, passive: true });
          window.addEventListener("scroll", onFirstInteraction, { once: true, passive: true });
          idleTimer = window.setTimeout(registerMobileWorker, 10_000);
        };

        const cleanupTriggers = () => {
          window.removeEventListener("load", scheduleAfterLoad);
          window.removeEventListener("pointerdown", onFirstInteraction);
          window.removeEventListener("keydown", onFirstInteraction);
          window.removeEventListener("scroll", onFirstInteraction);

          if (idleTimer !== null) {
            window.clearTimeout(idleTimer);
            idleTimer = null;
          }
        };

        // Never compete with Slow 4G critical resources during initial load;
        // register on the first user interaction after load or after a quiet idle window.
        if (document.readyState === "complete") {
          scheduleAfterLoad();
        } else {
          window.addEventListener("load", scheduleAfterLoad, { once: true });
        }

        cancelDeferredRegistration = cleanupTriggers;
      } else {
        void navigator.serviceWorker
          .getRegistration("./")
          .then((registration) => {
            if (registration?.active?.scriptURL.endsWith("/sw.js")) {
              void registration.unregister();
              debugLog.info("PWA", "Removed legacy desktop Service Worker registration.");
            }
          })
          .catch((cause: unknown) => {
            debugLog.warn("PWA", "Desktop Service Worker cleanup failed.", cause);
          });
      }
    }

    return () => {
      cancelDeferredRegistration?.();
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  // SAFETY: Safari exposes the non-standard standalone flag on its Navigator instance.
  const nav = navigator as Navigator & { standalone?: boolean };

  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    nav.standalone === true
  );
}

function detectIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const isAppleMobile = /iPad|iPhone|iPod/.test(ua);
  const isIpadOS = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;

  return isAppleMobile || isIpadOS;
}

export interface PWAInstallState {
  isStandalone: boolean;
  isInstallable: boolean;
  isIOS: boolean;
  install: () => Promise<"accepted" | "dismissed" | "unavailable">;
}

/**
 * Exposes PWA installation capability, standalone status, iOS Safari fallback detection,
 * and one-click native install prompt trigger.
 */
export function usePWAInstall(): PWAInstallState {
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => cachedDeferredPrompt,
  );

  useEffect(() => {
    setIsStandalone(detectStandalone());
    setIsIOS(detectIOS());
    setDeferredPrompt(cachedDeferredPrompt);

    const syncPrompt = () => {
      setDeferredPrompt(cachedDeferredPrompt);
      setIsStandalone(detectStandalone());
    };

    promptListeners.add(syncPrompt);
    const mediaQuery = window.matchMedia("(display-mode: standalone)");
    const handleDisplayModeChange = () => setIsStandalone(detectStandalone());
    mediaQuery.addEventListener?.("change", handleDisplayModeChange);

    return () => {
      promptListeners.delete(syncPrompt);
      mediaQuery.removeEventListener?.("change", handleDisplayModeChange);
    };
  }, []);

  const install = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    const promptEvent = deferredPrompt ?? cachedDeferredPrompt;

    if (!promptEvent) return "unavailable";

    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;

    if (outcome === "accepted") {
      cachedDeferredPrompt = null;
      setDeferredPrompt(null);
      notifyPromptListeners();
    }

    return outcome;
  }, [deferredPrompt]);

  return {
    isStandalone,
    isInstallable: !isStandalone && deferredPrompt !== null,
    isIOS,
    install,
  };
}
