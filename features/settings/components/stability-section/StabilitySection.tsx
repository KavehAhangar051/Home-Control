"use client";

import { ConnectivityBanner } from "@/components/connectivity/ConnectivityBanner";
import BackupRestoreSection from "./BackupRestoreSection";
import CloudflareIntegration from "./CloudflareIntegration";
import LowDataToggle from "./LowDataToggle";
import SharedPersonalizationsPanel from "./SharedPersonalizationsPanel";

export default function StabilitySection() {
  return (
    <div
      dir="rtl"
      className="min-w-0 space-y-fluid-lg wrap-anywhere text-start @max-[20rem]/settings-card:[&_button]:min-w-0 @max-[20rem]/settings-card:[&_button]:whitespace-normal"
    >
      <section aria-labelledby="stability-perf-heading" className="min-w-0 space-y-fluid-xs">
        <div className="space-y-1">
          <h2 id="stability-perf-heading" className="heading-panel">
            بهینه‌سازی مصرف و پایداری
          </h2>
          <p className="text-xs leading-5 text-text-secondary">
            مدیریت مصرف اینترنت و نحوهٔ همگام‌سازی خودکار داده‌ها با سرور.
          </p>
        </div>
        <LowDataToggle />
      </section>

      <section
        aria-labelledby="stability-sync-heading"
        className="min-w-0 space-y-fluid-sm border-t border-border-color pt-fluid-md"
      >
        <div className="space-y-1">
          <h2 id="stability-sync-heading" className="heading-panel">
            پشتیبان‌گیری و همگام‌سازی
          </h2>
          <p className="text-xs leading-5 text-text-secondary">
            ذخیره و بازیابی فایل پشتیبان، اتصال به همگام‌سازی ابری و اشتراک‌گذاری شخصی‌سازی‌های حساب
            کاربری.
          </p>
        </div>
        <ConnectivityBanner />
        <BackupRestoreSection />
        <CloudflareIntegration />
        <SharedPersonalizationsPanel />
      </section>
    </div>
  );
}
