"use client";

import PwaInstallAction from "../ota-section/PwaInstallAction";
import AndroidDeviceInfoCard from "./AndroidDeviceInfoCard";
import AnimationsToggle from "./AnimationsToggle";
import BackupRestoreSection from "./BackupRestoreSection";
import CloudflareIntegration from "./CloudflareIntegration";
import HapticsToggle from "./HapticsToggle";
import LowDataToggle from "./LowDataToggle";
import NotificationsToggle from "./NotificationsToggle";
import PermissionsStatusCard from "./PermissionsStatusCard";
import SharedPersonalizationsPanel from "./SharedPersonalizationsPanel";
import WakeLockToggle from "./WakeLockToggle";

export default function StabilitySection({
  showInstallFallback = false,
}: {
  showInstallFallback?: boolean;
}) {
  return (
    <div
      dir="rtl"
      className="min-w-0 space-y-fluid-lg wrap-anywhere text-start @max-[14rem]/settings-card:[&_button]:min-w-0 @max-[14rem]/settings-card:[&_button]:whitespace-normal"
    >
      <section aria-labelledby="stability-perf-heading" className="min-w-0 space-y-fluid-xs">
        <h2 id="stability-perf-heading" className="heading-panel">
          عملکرد و بازخورد
        </h2>
        <AnimationsToggle />
        <LowDataToggle />
        <HapticsToggle />
        <NotificationsToggle />
        <WakeLockToggle />
      </section>

      <section
        aria-labelledby="stability-device-heading"
        className="min-w-0 space-y-fluid-sm border-t border-border-color pt-fluid-md"
      >
        <h2 id="stability-device-heading" className="heading-panel">
          دسترسی‌ها و دستگاه
        </h2>
        <PermissionsStatusCard />
        <AndroidDeviceInfoCard />
        {showInstallFallback && <PwaInstallAction />}
      </section>

      <section
        aria-labelledby="stability-sync-heading"
        className="min-w-0 space-y-fluid-sm border-t border-border-color pt-fluid-md"
      >
        <h2 id="stability-sync-heading" className="heading-panel">
          پشتیبان‌گیری و همگام‌سازی
        </h2>
        <BackupRestoreSection />
        <CloudflareIntegration />
        <SharedPersonalizationsPanel />
      </section>
    </div>
  );
}
