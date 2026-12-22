"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useIoTStore } from "@/features/iot";
import { useAlwaysOnVoiceBridge } from "@/features/iot/public/AlwaysOnVoiceBridge";
import { useServiceWorkerRegistration } from "@/lib/hooks/use-pwa";
import { useBackgroundNotifications } from "@/features/auth/hooks/useBackgroundNotifications";
import { useScreenWakeLockObserver } from "@/lib/hooks/use-wake-lock";
import { usePerfObserver } from "@/lib/perfObserver";
import { notifyWhenBackgrounded, subscribePermissionsModal } from "@/lib/permissions";

const PermissionsOnboardingModal = dynamic(() => import("../modals/PermissionsOnboardingModal"), {
  ssr: false,
});

/**
 * Non-critical browser-platform observers, Service Worker registration, and first-run permission
 * onboarding are loaded asynchronously after First Paint so Wake Lock, SW registration, and
 * PerfObserver setup never block initial HTML hydration. GPU display telemetry stays in DashboardContainer.
 */
export default function DeferredPlatformRuntime() {
  useServiceWorkerRegistration();
  useBackgroundNotifications();
  useScreenWakeLockObserver();
  usePerfObserver();
  useAlwaysOnVoiceBridge();

  const [shouldLoadPermissionsModal, setShouldLoadPermissionsModal] = useState(false);

  useEffect(() => {
    return subscribePermissionsModal((open) => {
      if (open) {
        setShouldLoadPermissionsModal(true);
      }
    });
  }, []);

  useEffect(() => {
    let seenOnlineAtLeastOnce = useIoTStore.getState().isLocal;

    return useIoTStore.subscribe(
      (state) => state.isLocal,
      (isLocal, prevIsLocal) => {
        if (isLocal) {
          if (seenOnlineAtLeastOnce && !prevIsLocal) {
            notifyWhenBackgrounded(
              "اتصال دستگاه برقرار شد",
              "ارتباط داشبورد با کنترلر ESP32 دوباره آنلاین شد.",
            );
          }

          seenOnlineAtLeastOnce = true;
        } else if (seenOnlineAtLeastOnce && prevIsLocal) {
          notifyWhenBackgrounded(
            "قطع ارتباط با ESP32",
            "وضعیت دستگاه آفلاین شد. اتصال شبکه یا بروکر MQTT را بررسی کن.",
          );
        }
      },
    );
  }, []);

  return shouldLoadPermissionsModal ? <PermissionsOnboardingModal /> : null;
}
