"use client";

import { Smartphone } from "lucide-react";
import { useBridgeAuthUser } from "@/features/iot";
import { canBridgeUserEditHardwareConfig, canBridgeUserUseVoice } from "@/lib/authSessionBridge";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import AppIconPickerSection from "../daily-icons/AppIconPickerSection";
import OtaSection from "../ota-section/OtaSection";
import { SpeechModelManager } from "../voice-commands-section/SpeechModelManager";
import AnimatedWidgetSettingsCard from "./AnimatedWidgetSettingsCard";

/**
 * Unified native-Android settings tab consolidating all platform-specific
 * capabilities (launcher icon picker, animated home-screen widget, offline Vosk
 * speech models + always-on service, and Native APK / OTA updates) away from Web.
 */
export default function AndroidPlatformSection() {
  const isAndroidNative = useIsAndroidNative();
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);
  const canUseVoice = canBridgeUserUseVoice(bridgeUser);

  return (
    <div className="min-w-0 space-y-fluid-md text-start" dir="rtl">
      <div className="flex items-start gap-fluid-sm rounded-2xl border border-border-color bg-bg-main/60 p-fluid-sm">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-accent3">
          <Smartphone className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-1">
          <h2 className="heading-panel">تنظیمات اختصاصی اپلیکیشن اندروید</h2>
          <p className="text-xs leading-6 text-text-secondary">
            قابلیت‌های بومی اندروید شامل انتخاب آیکون لانچر، ویجت متحرک صفحه اصلی، مدل‌های صوتی آفلاین
            Vosk و به‌روزرسانی نسخه اپلیکیشن در این بخش متمرکز شده‌اند.
          </p>
        </div>
      </div>

      {!isAndroidNative ? (
        <p className="rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs leading-6 text-text-secondary">
          این تنظیمات فقط هنگام اجرا از داخل اپلیکیشن نصب‌شده اندروید فعال هستند.
        </p>
      ) : (
        <>
          <AppIconPickerSection />

          <AnimatedWidgetSettingsCard />

          {canUseVoice && <SpeechModelManager />}

          {canEditHardware && <OtaSection />}
        </>
      )}
    </div>
  );
}
