"use client";

import { useEffect } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { getMqttClient } from "@/features/iot/services/mqtt/client";
import { publishPresence } from "@/features/iot/services/mqtt/systemPublishers";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import { dispatchDashboardPageVisibility } from "@/lib/contracts/dashboardEvents";

const syncDocumentPageHidden = (isVisible: boolean) => {
  if (typeof document !== "undefined") {
    document.documentElement.dataset["pageHidden"] = isVisible ? "false" : "true";
    dispatchDashboardPageVisibility(isVisible);
  }
};

const resumeActiveMqtt = () => {
  if (useIoTStore.getState().isLocalWebSocketConnected) return;

  if (!getMqttClient()) return;

  void import("@/features/iot/services/mqtt/init").then(({ notifyMqttResume }) => {
    if (!useIoTStore.getState().isLocalWebSocketConnected) {
      notifyMqttResume();
    }
  });
};

export function usePageVisibility() {
  const setIsPageVisible = useIoTStore((state) => state.setIsPageVisible);

  useEffect(() => {
    let lastVisibility: boolean | null = null;
    let isDisposed = false;
    const nativeAppListeners: Array<{ remove: () => Promise<void> }> = [];

    const registerNativeListener = (registration: Promise<{ remove: () => Promise<void> }>) => {
      void registration
        .then((listener) => {
          if (isDisposed) {
            void listener.remove();

            return;
          }

          nativeAppListeners.push(listener);
        })
        .catch(() => {
          console.warn("[HomeControl:Lifecycle] Native lifecycle listener unavailable.");
        });
    };

    const applyVisibility = (isVisible: boolean, shouldResume = false) => {
      if (lastVisibility === isVisible) {
        if (isVisible && shouldResume) {
          resumeActiveMqtt();
        }

        return;
      }

      lastVisibility = isVisible;
      syncDocumentPageHidden(isVisible);
      setIsPageVisible(isVisible);

      if (isVisible) {
        resumeActiveMqtt();
      } else if (getMqttClient()?.connected) {
        publishPresence(false);
      }
    };

    const handleVisibilityChange = () => {
      applyVisibility(!document.hidden);
    };

    const handleOnline = () => {
      if (!document.hidden) {
        resumeActiveMqtt();
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      applyVisibility(!document.hidden, event.persisted);
    };

    const handlePageHide = () => {
      applyVisibility(false);
    };

    const handleFreeze = () => {
      applyVisibility(false);
    };

    const handleResume = () => {
      if (!document.hidden) {
        applyVisibility(true, true);
      }
    };

    if (isCapacitorNativePlatform()) {
      void import("@capacitor/app")
        .then(({ App }) => {
          if (isDisposed) return;

          // pause fires at Activity.onPause, earlier than appStateChange's Android onStop signal.
          // This stops decorative CSS and Canvas/WebGL work as soon as Android backgrounds the app.
          registerNativeListener(
            App.addListener("pause", () => {
              applyVisibility(false);
            }),
          );
          registerNativeListener(
            App.addListener("resume", () => {
              applyVisibility(true, true);
            }),
          );
          registerNativeListener(
            App.addListener("appStateChange", ({ isActive }) => {
              applyVisibility(isActive);
            }),
          );
        })
        .catch(() => {
          console.warn("[HomeControl:Lifecycle] Native lifecycle plugin unavailable.");
        });
    }

    const initialVisible = !document.hidden;
    lastVisibility = initialVisible;
    syncDocumentPageHidden(initialVisible);
    setIsPageVisible(initialVisible);

    document.addEventListener("visibilitychange", handleVisibilityChange, { passive: true });
    document.addEventListener("freeze", handleFreeze, { passive: true });
    document.addEventListener("resume", handleResume, { passive: true });
    window.addEventListener("online", handleOnline, { passive: true });
    window.addEventListener("pageshow", handlePageShow, { passive: true });
    window.addEventListener("pagehide", handlePageHide, { passive: true });

    return () => {
      isDisposed = true;

      for (const listener of nativeAppListeners) {
        void listener.remove();
      }

      nativeAppListeners.length = 0;

      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.removeEventListener("freeze", handleFreeze);
      document.removeEventListener("resume", handleResume);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [setIsPageVisible]);
}
