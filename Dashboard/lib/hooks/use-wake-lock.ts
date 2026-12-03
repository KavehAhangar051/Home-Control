"use client";

import { useEffect } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { debugLog } from "@/lib/debug";

/**
 * SSR-safe capability check for the W3C Screen Wake Lock API.
 */
export function isWakeLockSupported(): boolean {
  return typeof navigator !== "undefined" && "wakeLock" in navigator;
}

/**
 * Keeps the screen awake via `navigator.wakeLock.request("screen")` whenever
 * `wakeLockEnabled` is active and the document is visible.
 * Automatically re-acquires the sentinel after tab switches / lock-screen wakeups
 * and releases cleanly when disabled or unmounted.
 */
export function useScreenWakeLockObserver(): void {
  const wakeLockEnabled = usePreferencesStore((s) => s.wakeLockEnabled);
  const isPageVisible = useIoTStore((s) => s.isPageVisible);

  useEffect(() => {
    if (!wakeLockEnabled || !isPageVisible || !isWakeLockSupported()) {
      return;
    }

    let disposed = false;
    let dashboardPageHidden = document.documentElement.dataset.pageHidden === "true";
    let sentinel: WakeLockSentinel | null = null;
    let acquirePromise: Promise<void> | null = null;

    const releaseSentinel = () => {
      const current = sentinel;
      sentinel = null;

      if (current && !current.released) {
        current.release().catch(() => {
          // Ignore already-released sentinel errors
        });
      }
    };

    const acquireWakeLock = () => {
      if (
        disposed ||
        dashboardPageHidden ||
        document.visibilityState !== "visible" ||
        (sentinel && !sentinel.released) ||
        acquirePromise
      ) {
        return;
      }

      // Visibility, pageshow and focus can fire together on Android resume.
      // Share one pending request so lifecycle bursts never create duplicate acquisitions.
      acquirePromise = navigator.wakeLock
        .request("screen")
        .then((nextSentinel) => {
          if (disposed || dashboardPageHidden || document.visibilityState !== "visible") {
            nextSentinel.release().catch(() => {});

            return;
          }

          sentinel = nextSentinel;
          nextSentinel.addEventListener(
            "release",
            () => {
              if (sentinel === nextSentinel) {
                sentinel = null;
              }
            },
            { once: true },
          );
        })
        .catch((error: unknown) => {
          const reason = error instanceof Error ? error : new Error(String(error));
          debugLog.warn("WakeLock", "Could not acquire screen wake lock.", reason);
        })
        .finally(() => {
          acquirePromise = null;
        });
    };

    const handleReacquire = () => {
      if (!dashboardPageHidden && document.visibilityState === "visible") {
        void acquireWakeLock();
      }
    };

    const handleDashboardVisibilityChange = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;

      dashboardPageHidden = event.detail === false;

      if (dashboardPageHidden) {
        // Native Activity.onPause can precede React's effect cleanup; release immediately.
        releaseSentinel();
      } else {
        handleReacquire();
      }
    };

    void acquireWakeLock();
    document.addEventListener("visibilitychange", handleReacquire);
    document.addEventListener("dashboard:pagevisibilitychange", handleDashboardVisibilityChange);
    window.addEventListener("pageshow", handleReacquire);
    window.addEventListener("focus", handleReacquire);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleReacquire);
      document.removeEventListener(
        "dashboard:pagevisibilitychange",
        handleDashboardVisibilityChange,
      );
      window.removeEventListener("pageshow", handleReacquire);
      window.removeEventListener("focus", handleReacquire);
      releaseSentinel();
    };
  }, [wakeLockEnabled, isPageVisible]);
}
