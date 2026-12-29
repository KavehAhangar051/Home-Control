"use client";

import { useId, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { Smartphone } from "@/components/ui/hugeicons-groups/media";
import { Layers } from "@/components/ui/hugeicons-groups/navigation";
import { ChevronDown } from "@/components/ui/hugeicons-groups/shell";
import { useBridgeAuthUser } from "@/features/iot";
import { canBridgeUserEditHardwareConfig } from "@/lib/authSessionBridge";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import { cn } from "@/lib/utils";
import AppIconPickerSection from "../daily-icons/AppIconPickerSection";
import OtaSection from "../ota-section/OtaSection";
import { PlatformHeading, PlatformIcon } from "../PlatformSettingsUI";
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
  const [showMore, setShowMore] = useState(false);
  const morePanelId = useId();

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

          <div className="min-w-0 border-t border-border-color pt-fluid-md">
            <button
              type="button"
              aria-expanded={showMore}
              aria-controls={morePanelId}
              onClick={() => setShowMore((open) => !open)}
              className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-start transition-colors hover:border-accent3/50 hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent3/10 text-accent3">
                <PlatformIcon icon={Layers} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-text-primary">موارد بیشتر</span>
                <span className="block text-micro leading-5 text-text-secondary">
                  آیکون برنامه، ویجت، دسترسی‌ها و مشخصات گوشی
                </span>
              </span>
              <PlatformIcon
                icon={ChevronDown}
                className={cn(
                  "text-text-secondary motion-safe:transition-transform",
                  showMore && "rotate-180",
                )}
              />
            </button>

            <AutoHeight id={morePanelId}>
              {showMore && (
                <div className="min-w-0 space-y-fluid-md pt-fluid-md">
                  <AppIconPickerSection />
                  <AnimatedWidgetSettingsCard />
                  <p className="rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs leading-6 text-text-secondary">
                    تنظیمات و فرمان‌های صوتی در تب «دستیار هوش مصنوعی» قرار دارند.
                  </p>
                  <div className="min-w-0 space-y-fluid-sm">
                    <PermissionsStatusCard />
                    <AndroidDeviceInfoCard />
                  </div>
                </div>
              )}
            </AutoHeight>
          </div>
        </>
      )}
    </section>
  );
}
