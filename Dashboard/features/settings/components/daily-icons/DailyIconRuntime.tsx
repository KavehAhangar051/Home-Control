"use client";

import { useEffect } from "react";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { DAILY_ICON_DAYS, type DailyIconDay } from "@/features/iot/hooks/store/dailyIcons";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";
import { syncDailyIconShortcuts } from "@/lib/capacitor/daily-icon-shortcuts";
import { hasAnimatedIconWidgetSupport } from "@/lib/capacitor/animated-icon-widget";
import { getDailyIconBlob } from "./dailyIconStorage";
import { blobToPngBase64 } from "./dailyIconConversion";
import { syncAnimatedWidgetSchedule } from "./animatedWidgetSync";

export default function DailyIconRuntime() {
  const localProfileId = usePreferencesStore((state) => state.userProfile.profileId);
  const authenticatedUserId = useAuthStore((state) => state.session?.user.id ?? null);
  const profileId = authenticatedUserId ?? localProfileId;
  const ensureUserProfileId = usePreferencesStore((state) => state.ensureUserProfileId);
  const enabled = usePreferencesStore((state) =>
    state.dailyIconsEnabledByProfile[authenticatedUserId ?? state.userProfile.profileId] !== false,
  );
  const assignmentsByProfile = usePreferencesStore((state) => state.dailyIconAssignmentsByProfile);
  const animatedWidgetEnabled = usePreferencesStore((state) =>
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
    void hasAnimatedIconWidgetSupport().then((available) => {
      if (!available || cancelled) return;
      const assignments = assignmentsByProfile[profileId] ?? {};
      void syncAnimatedWidgetSchedule(
        profileId,
        animatedWidgetEnabled,
        assignments,
      ).catch((error) => {
        console.warn("[DailyIcons] Animated Android widget synchronization is unavailable.", error);
      });
    });

    return () => {
      cancelled = true;
    };
  }, [animatedWidgetEnabled, assignmentsByProfile, profileId]);

  useEffect(() => {
    if (!profileId || !isAndroidNativePlatform()) return;

    const assignments = assignmentsByProfile[profileId] ?? {};
    let cancelled = false;

    void (async () => {
      const icons: { day: DailyIconDay; pngBase64: string }[] = [];

      if (enabled) {
        for (const { key } of DAILY_ICON_DAYS) {
          const assignment = assignments[key]?.app;
          if (!assignment) continue;

          try {
            const blob = await getDailyIconBlob(profileId, assignment);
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

    return () => {
      cancelled = true;
    };
  }, [assignmentsByProfile, enabled, profileId]);

  return null;
}
