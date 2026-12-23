"use client";

import { Smartphone } from "@/components/ui/hugeicons-groups/media";
import { createRetryableLazy } from "@/components/ui/retryable-lazy";
import { useBridgeAuthUser } from "@/features/iot";
import { canBridgeUserEditHardwareConfig } from "@/lib/authSessionBridge";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import AppIconPickerSection from "../daily-icons/AppIconPickerSection";
import OtaSection from "../ota-section/OtaSection";
import { PlatformHeading } from "../PlatformSettingsUI";
import AndroidDeviceInfoCard from "./AndroidDeviceInfoCard";
import AnimatedWidgetSettingsCard from "./AnimatedWidgetSettingsCard";
import PermissionsStatusCard from "./PermissionsStatusCard";

// Android-only simulation panel: loaded on the client after mount, never on Web or iOS.
const TinyAsrSimulationPanel = createRetryableLazy(() => import("./TinyAsrSimulationPanel"), {
  clientOnly: true,
});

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
          {isAndroidNativePlatform() && <TinyAsrSimulationPanel />}
          <div className="min-w-0 space-y-fluid-sm border-t border-border-color pt-fluid-md">
            <PermissionsStatusCard />
            <AndroidDeviceInfoCard />
          </div>
        </>
      )}
    </section>
  );
}
