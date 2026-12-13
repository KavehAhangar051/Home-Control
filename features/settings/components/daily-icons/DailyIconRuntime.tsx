"use client";

import { useEffect } from "react";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { DAILY_ICON_DAYS, type DailyIconDay } from "@/features/iot/hooks/store/dailyIcons";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { scheduleIdleTask } from "@/lib/asyncScheduler";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";

/**
 * Post-hydration Android daily-icon & animated-widget synchronizer.
 * Defers IndexedDB blob reads, PNG base64 conversion, and native Capacitor IPC
 * behind First Paint + idle time so Android WebView cold start stays unblocked.
 */
export default function DailyIconRuntime() {
  const localProfileId = usePreferencesStore((state) => state.userProfile.profileId);
  const authenticatedUserId = useAuthStore((state) => state.session?.user.id ?? null);
  const profileId = authenticatedUserId ?? localProfileId;
  const ensureUserProfileId = usePreferencesStore((state) => state.ensureUserProfileId);
  const enabled = usePreferencesStore(
    (state) =>
      state.dailyIconsEnabledByProfile[authenticatedUserId ?? state.userProfile.profileId] !==
      false,
  );
  const assignmentsByProfile = usePreferencesStore((state) => state.dailyIconAssignmentsByProfile);
  const animatedWidgetEnabled = usePreferencesStore(
    (state) =>
      state.animatedHomeWidgetEnabledByProfile[
        authenticatedUserId ?? state.userProfile.profileId
      ] === true,
  );

  useEffect(() => {
    if (!profileId) ensureUserProfileId();
  }, [ensureUserProfileId, profileId]);

  useEffect(() => {
    if (!profileId || !isAndroidNativePlatform()) return;

    let cancelled = false;
    let cancelIdle: (() => void) | null = null;

    const rafId = window.requestAnimationFrame(() => {
      cancelIdle = scheduleIdleTask(() => {
        if (cancelled) return;

        void Promise.all([
          import("@/lib/capacitor/animated-icon-widget"),
          import("./animatedWidgetSync"),
        ])
          .then(async ([{ hasAnimatedIconWidgetSupport }, { syncAnimatedWidgetSchedule }]) => {
            if (cancelled) return;
            const available = await hasAnimatedIconWidgetSupport();
            if (!available || cancelled) return;
            const assignments = assignmentsByProfile[profileId] ?? {};
            await syncAnimatedWidgetSchedule(profileId, animatedWidgetEnabled, assignments);
          })
          .catch((error) => {
            console.warn(
              "[DailyIcons] Animated Android widget synchronization is unavailable.",
              error,
            );
          });
      }, 3500);
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      cancelIdle?.();
    };
  }, [animatedWidgetEnabled, assignmentsByProfile, profileId]);

  useEffect(() => {
    if (!profileId || !isAndroidNativePlatform()) return;

    const assignments = assignmentsByProfile[profileId] ?? {};
    let cancelled = false;
    let cancelIdle: (() => void) | null = null;

    const rafId = window.requestAnimationFrame(() => {
      cancelIdle = scheduleIdleTask(() => {
        if (cancelled) return;

        void (async () => {
          const [{ syncDailyIconShortcuts }, { getDailyIconBlob }, { blobToPngBase64 }] =
            await Promise.all([
              import("@/lib/capacitor/daily-icon-shortcuts"),
              import("./dailyIconStorage"),
              import("./dailyIconConversion"),
            ]);

          if (cancelled) return;

          const icons: { day: DailyIconDay; pngBase64: string }[] = [];

          if (enabled) {
            for (const { key } of DAILY_ICON_DAYS) {
              const assignment = assignments[key]?.app;
              if (!assignment) continue;

              try {
                const blob = await getDailyIconBlob(profileId, assignment);
                if (cancelled) return;
                const pngBase64 = await blobToPngBase64(blob);
                if (pngBase64) icons.push({ day: key, pngBase64 });
              } catch (error) {
                console.warn("[DailyIcons] Could not prepare an Android shortcut image.", error);
              }
            }
          }

          if (cancelled) return;

          try {
            await syncDailyIconShortcuts(profileId, enabled, icons);
          } catch (error) {
            console.warn("[DailyIcons] Android shortcut synchronization is unavailable.", error);
          }
        })();
      }, 3500);
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      cancelIdle?.();
    };
  }, [assignmentsByProfile, enabled, profileId]);

  return null;
}
