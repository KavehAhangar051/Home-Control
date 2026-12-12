"use client";

import { useState } from "react";
import { Download } from "@/components/ui/hugeicons-groups/media";
import { soundManager } from "@/lib/audio";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import { triggerHaptic } from "@/lib/haptics";
import { usePWAInstall } from "@/lib/hooks/use-pwa";
import { PlatformIcon, secondaryAction } from "../PlatformSettingsUI";

/** Installation is a browser capability, not a Service Worker update or a hardware permission. */
export default function PwaInstallAction({
  variant = "inline",
}: {
  variant?: "inline" | "banner";
} = {}) {
  const { isStandalone, isInstallable, isIOS, install } = usePWAInstall();
  const [isPrompting, setIsPrompting] = useState(false);

  if (isStandalone || isCapacitorNativePlatform()) return null;

  if (!isInstallable) {
    if (!isIOS) return null;

    if (variant === "banner") {
      return (
        <section
          aria-labelledby="pwa-install-banner-heading"
          className="min-w-0 space-y-2 rounded-xl border border-border-color bg-card-bg-solid p-fluid-sm text-start"
        >
          <h3 id="pwa-install-banner-heading" className="heading-item">
            نصب نسخهٔ وب روی دستگاه
          </h3>
          <p className="text-xs leading-5 text-text-secondary">
            برای نصب نسخهٔ وب در Safari، از منوی <bdi dir="ltr">Share</bdi> گزینهٔ{" "}
            <bdi dir="ltr">Add to Home Screen</bdi> را انتخاب کنید.
          </p>
        </section>
      );
    }

    return (
      <p className="text-xs leading-5 text-text-secondary">
        برای نصب نسخهٔ وب در Safari، از منوی <bdi dir="ltr">Share</bdi> گزینهٔ{" "}
        <bdi dir="ltr">Add to Home Screen</bdi> را انتخاب کنید.
      </p>
    );
  }

  const handleInstall = async () => {
    soundManager.playClick();
    triggerHaptic("tap");
    setIsPrompting(true);

    try {
      await install();
    } finally {
      setIsPrompting(false);
    }
  };

  const button = (
    <button
      type="button"
      onClick={handleInstall}
      disabled={isPrompting}
      aria-busy={isPrompting}
      className={secondaryAction}
    >
      <PlatformIcon icon={Download} />
      {isPrompting ? "در حال نصب…" : "نصب نسخهٔ وب"}
    </button>
  );

  if (variant === "banner") {
    return (
      <section
        aria-labelledby="pwa-install-banner-heading"
        className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid p-fluid-sm text-start"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <h3 id="pwa-install-banner-heading" className="heading-item">
            نصب نسخهٔ وب روی دستگاه
          </h3>
          <p className="text-xs leading-5 text-text-secondary">
            داشبورد را به‌صورت اپلیکیشن مستقل روی صفحهٔ اصلی دستگاه نصب کنید.
          </p>
        </div>
        <div className="w-full shrink-0 sm:w-auto">{button}</div>
      </section>
    );
  }

  return button;
}
