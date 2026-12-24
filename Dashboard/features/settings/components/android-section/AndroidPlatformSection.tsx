"use client";

import { Smartphone } from "@/components/ui/hugeicons-groups/media";
import { useBridgeAuthUser } from "@/features/iot";
import { canBridgeUserEditHardwareConfig } from "@/lib/authSessionBridge";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import AppIconPickerSection from "../daily-icons/AppIconPickerSection";
import OtaSection from "../ota-section/OtaSection";
import { PlatformHeading } from "../PlatformSettingsUI";
import AndroidDeviceInfoCard from "./AndroidDeviceInfoCard";
import AnimatedWidgetSettingsCard from "./AnimatedWidgetSettingsCard";
import PermissionsStatusCard from "./PermissionsStatusCard";

/**
 * Unified native-Android settings tab consolidating all platform-specific
 * capabilities (Native APK / OTA updates, launcher icon picker, animated
 * home-screen widget, Android permissions, and device telemetry) away from Web.
 */
export default function AndroidPlatformSection() {
  const isAndroidNative = useIsAndroidNative();
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);

  return (
    <section
      aria-labelledby="android-settings-heading"
      className="min-w-0 space-y-fluid-md text-start"
      dir="rtl"
    >
      <PlatformHeading as="h2" id="android-settings-heading" icon={Smartphone}>
        اپ اندروید
      </PlatformHeading>

      {!isAndroidNative ? (
        <p className="rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs leading-6 text-text-secondary">
          این بخش فقط در اپ اندروید کار می‌کند. الان در مرورگر هستی.
        </p>
      ) : (
        <>
          {canEditHardware && <OtaSection />}
          <AppIconPickerSection />
          <AnimatedWidgetSettingsCard />
          <p className="rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs leading-6 text-text-secondary">
            فرمان‌های صوتی حالا در تب «دستورات صوتی» هستند.
          </p>
          <div className="min-w-0 space-y-fluid-sm border-t border-border-color pt-fluid-md">
            <PermissionsStatusCard />
            <AndroidDeviceInfoCard />
          </div>
        </>
      )}
    </section>
  );
}
