"use client";

import { Monitor } from "@/components/ui/hugeicons-groups/media";
import { usePreferencesStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";
import { isWakeLockSupported } from "@/lib/hooks/use-wake-lock";
import SettingsSwitchRow from "../SettingsSwitchRow";

/** Browser-local Screen Wake Lock preference for wall-mounted displays. */
export default function WakeLockToggle() {
  const wakeLockEnabled = usePreferencesStore((s) => s.wakeLockEnabled);
  const setWakeLockEnabled = usePreferencesStore((s) => s.setWakeLockEnabled);
  const supported = isWakeLockSupported();

  const handleToggle = () => {
    const nextVal = !wakeLockEnabled;
    setWakeLockEnabled(nextVal);

    if (nextVal) {
      soundManager.playToggleOn();
      triggerHaptic("toggleOn");
    } else {
      soundManager.playToggleOff();
      triggerHaptic("toggleOff");
    }
  };

  return (
    <SettingsSwitchRow
      label="بیدار نگه‌داشتن نمایشگر"
      icon={Monitor}
      pressed={wakeLockEnabled}
      onPressedChange={handleToggle}
      description={
        supported
          ? wakeLockEnabled
            ? "روشن · جلوگیری از خاموش‌شدن خودکار نمایشگر"
            : "خاموش · طبق زمان‌بندی دستگاه"
          : "این مرورگر از قفل بیداری پشتیبانی نمی‌کند."
      }
    />
  );
}
