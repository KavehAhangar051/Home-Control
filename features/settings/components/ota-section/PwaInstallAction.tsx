"use client";

import { useState } from "react";
import { Download } from "@/components/ui/hugeicons-groups/media";
import { soundManager } from "@/lib/audio";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import { triggerHaptic } from "@/lib/haptics";
import { usePWAInstall } from "@/lib/hooks/use-pwa";
import { PlatformIcon, secondaryAction } from "../PlatformSettingsUI";

/** Installation is a browser capability, not a Service Worker update or a hardware permission. */
export default function PwaInstallAction() {
  const { isStandalone, isInstallable, isIOS, install } = usePWAInstall();
  const [isPrompting, setIsPrompting] = useState(false);

  if (isStandalone || isCapacitorNativePlatform()) return null;

  if (!isInstallable) {
    return isIOS ? (
      <p className="text-xs leading-5 text-text-secondary">
        برای نصب نسخهٔ وب در Safari، از منوی <bdi dir="ltr">Share</bdi> گزینهٔ{" "}
        <bdi dir="ltr">Add to Home Screen</bdi> را انتخاب کنید.
      </p>
    ) : null;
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

  return (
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
}
