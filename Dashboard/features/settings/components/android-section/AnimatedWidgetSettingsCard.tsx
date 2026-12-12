"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { Toggle } from "@/components/ui/toggle";
import { useAuthStore } from "@/features/auth";
import { useIoTStore, usePreferencesStore } from "@/features/iot";
import {
  hasAnimatedIconWidgetSupport,
  setAnimatedIconWidgetEnabled,
} from "@/lib/capacitor/animated-icon-widget";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";
import { triggerHaptic } from "@/lib/haptics";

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
    <section className="space-y-3 border-b border-border-color pb-5" dir="rtl">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-accent3" aria-hidden="true" />
          <h3 className="heading-group">ویجت متحرک صفحه اصلی اندروید</h3>
        </div>
        <p className="text-xs leading-5 text-text-secondary">
          ویجت صفحه اصلی گوشی را با آیکون و وضعیت روزمره شما هماهنگ و فعال می‌کند.
        </p>
      </div>

      {supported === null ? (
        <p className="rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs text-text-muted">
          در حال بررسی پشتیبانی ویجت روی این نسخه APK...
        </p>
      ) : !supported ? (
        <p className="rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs leading-5 text-text-muted">
          این نسخه APK از ویجت متحرک صفحه اصلی پشتیبانی نمی‌کند؛ برای فعال‌سازی، نسخه جدید اپ اندروید
          را نصب کنید.
        </p>
      ) : (
        <Toggle
          variant="outline"
          pressed={animatedWidgetEnabled}
          disabled={updating}
          onPressedChange={() => void handleToggle()}
          aria-label={
            animatedWidgetEnabled
              ? "ویجت متحرک صفحه اصلی اندروید · فعال"
              : "ویجت متحرک صفحه اصلی اندروید · غیرفعال"
          }
          className={`switch-toggle flex h-auto min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-xl border p-3 text-right transition-[background-color,border-color] duration-150 ${
            animatedWidgetEnabled
              ? "border-accent3/60 bg-accent3-transparent"
              : "border-border-color bg-card-bg-solid hover:bg-card-hover-bg"
          }`}
        >
          <div className="min-w-0 flex-1 space-y-0.5 text-right">
            <span className="block break-words text-xs font-semibold text-text-primary">
              همگام‌سازی ویجت متحرک با صفحه اصلی گوشی
            </span>
            <span className="block break-words text-xs leading-5 text-text-secondary">
              {animatedWidgetEnabled
                ? "فعال · تغییرات ظاهر و وضعیت مستقیماً به ویجت لانچر ارسال می‌شوند"
                : "خاموش · ویجت متحرک صفحه اصلی به‌روزرسانی نمی‌شود"}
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
