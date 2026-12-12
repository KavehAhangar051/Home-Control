"use client";

import { useEffect, useState } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { House } from "@/components/ui/hugeicons-groups/navigation";
import { Toggle } from "@/components/ui/toggle";
import { useAuthStore } from "@/features/auth";
import { useIoTStore, usePreferencesStore } from "@/features/iot";
import {
  hasAnimatedIconWidgetSupport,
  setAnimatedIconWidgetEnabled,
} from "@/lib/capacitor/animated-icon-widget";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";
import { triggerHaptic } from "@/lib/haptics";
import { PlatformHeading } from "../PlatformSettingsUI";

/**
 * Android-native toggle card for the animated home-screen widget.
 * Never rendered on Web browsers; lives strictly inside AndroidPlatformSection.
 */
export default function AnimatedWidgetSettingsCard() {
  const showToast = useIoTStore((state) => state.showToast);
  const animationsEnabled = usePreferencesStore((state) => state.animationsEnabled);
  const localProfileId = usePreferencesStore((state) => state.userProfile.profileId);
  const ensureUserProfileId = usePreferencesStore((state) => state.ensureUserProfileId);
  const authenticatedUserId = useAuthStore((state) => state.session?.user.id ?? null);
  const profileId = authenticatedUserId ?? localProfileId;

  const animatedWidgetEnabled = usePreferencesStore(
    (state) =>
      state.animatedHomeWidgetEnabledByProfile[
        authenticatedUserId ?? state.userProfile.profileId
      ] === true,
  );

  const setAnimatedHomeWidgetEnabled = usePreferencesStore(
    (state) => state.setAnimatedHomeWidgetEnabled,
  );

  const [supported, setSupported] = useState<boolean | null>(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (!profileId) ensureUserProfileId();
  }, [ensureUserProfileId, profileId]);

  useEffect(() => {
    if (!isAndroidNativePlatform()) {
      setSupported(false);

      return;
    }

    let cancelled = false;

    void hasAnimatedIconWidgetSupport().then((available) => {
      if (!cancelled) setSupported(available);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggle = async () => {
    if (updating || !supported) return;

    const targetProfileId = profileId || ensureUserProfileId();

    if (!targetProfileId) return;

    const nextEnabled = !animatedWidgetEnabled;

    setUpdating(true);
    setAnimatedHomeWidgetEnabled(targetProfileId, nextEnabled);

    try {
      await setAnimatedIconWidgetEnabled(targetProfileId, nextEnabled);
      triggerHaptic(nextEnabled ? "toggleOn" : "toggleOff");
      showToast(
        nextEnabled
          ? "ویجت متحرک صفحه اصلی اندروید فعال شد."
          : "ویجت متحرک صفحه اصلی اندروید غیرفعال شد.",
        "success",
      );
    } catch (error) {
      setAnimatedHomeWidgetEnabled(targetProfileId, !nextEnabled);
      showToast(
        error instanceof Error ? error.message : "تغییر وضعیت ویجت متحرک ناموفق بود.",
        "error",
      );
    } finally {
      setUpdating(false);
    }
  };

  return (
    <section className="min-w-0 space-y-3 border-t border-border-color pt-fluid-md" dir="rtl">
      <PlatformHeading as="h3" icon={House}>
        ویجت صفحه اصلی
      </PlatformHeading>

      {supported === null ? (
        <p className="text-xs text-text-muted">در حال بررسی پشتیبانی ویجت…</p>
      ) : !supported ? (
        <p className="text-xs leading-5 text-text-muted">
          برای استفاده از ویجت متحرک، نسخهٔ جدید برنامه را نصب کنید.
        </p>
      ) : (
        <Toggle
          variant="outline"
          pressed={animatedWidgetEnabled}
          disabled={updating}
          onPressedChange={() => void handleToggle()}
          aria-label="همگام‌سازی ویجت متحرک"
          className={`switch-toggle flex h-auto min-h-16 w-full min-w-0 items-center justify-between gap-3 rounded-xl border p-3 text-start whitespace-normal transition-[background-color,border-color] duration-150 ${
            animatedWidgetEnabled
              ? "border-accent3/60 bg-accent3-transparent"
              : "border-border-color bg-card-bg-solid hover:bg-card-hover-bg"
          }`}
        >
          <div className="min-w-0 flex-1 space-y-0.5 text-start">
            <span className="block break-words text-xs font-semibold text-text-primary">
              همگام‌سازی ویجت متحرک
            </span>
            <span className="block break-words text-xs leading-5 text-text-secondary">
              {animatedWidgetEnabled
                ? "روشن · ویجت با آیکون برنامه هماهنگ می‌شود"
                : "خاموش · ظاهر ویجت تغییر نمی‌کند"}
            </span>
          </div>
          <GrainToggleEffect
            value={animatedWidgetEnabled}
            size="sm"
            onColor="var(--accent3)"
            offColor="var(--bg-main)"
            reducedMotion={!animationsEnabled}
            className="shrink-0"
          />
        </Toggle>
      )}
    </section>
  );
}
