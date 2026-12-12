"use client";

import { Smartphone } from "@/components/ui/hugeicons-groups/media";
import { useBridgeAuthUser } from "@/features/iot";
import { canBridgeUserEditHardwareConfig, canBridgeUserUseVoice } from "@/lib/authSessionBridge";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import AppIconPickerSection from "../daily-icons/AppIconPickerSection";
import OtaSection from "../ota-section/OtaSection";
import { PlatformHeading } from "../PlatformSettingsUI";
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
    <section
      aria-labelledby="android-settings-heading"
      className="min-w-0 space-y-fluid-md text-start"
      dir="rtl"
    >
      <PlatformHeading as="h2" id="android-settings-heading" icon={Smartphone}>
        اپلیکیشن اندروید
      </PlatformHeading>

      {!isAndroidNative ? (
        <p className="rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs leading-6 text-text-secondary">
          این تنظیمات فقط هنگام اجرا از داخل اپلیکیشن نصب‌شده اندروید فعال هستند.
        </p>
      ) : (
        <>
          {canEditHardware && <OtaSection />}
          <AppIconPickerSection />
          <AnimatedWidgetSettingsCard />

          {canUseVoice && <SpeechModelManager />}
        </>
      )}
    </section>
  );
}
