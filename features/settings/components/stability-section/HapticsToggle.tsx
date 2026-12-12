"use client";

import { Waves } from "@/components/ui/hugeicons-groups/controls";
import { usePreferencesStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { isHapticsSupported, triggerHaptic } from "@/lib/haptics";
import SettingsSwitchRow from "../SettingsSwitchRow";

/** Browser-local haptic preference, persisted separately from ESP32 configuration. */
export default function HapticsToggle() {
  const hapticsEnabled = usePreferencesStore((s) => s.hapticsEnabled);
  const setHapticsEnabled = usePreferencesStore((s) => s.setHapticsEnabled);
  const supported = isHapticsSupported();

  const handleToggle = () => {
    const nextVal = !hapticsEnabled;
    setHapticsEnabled(nextVal);

    if (nextVal) soundManager.playToggleOn();
    else soundManager.playToggleOff();
    triggerHaptic(nextVal ? "toggleOn" : "toggleOff", { force: true });
  };

  return (
    <SettingsSwitchRow
      label="بازخورد لمسی"
      icon={Waves}
      pressed={hapticsEnabled}
      onPressedChange={handleToggle}
      description={
        supported
          ? hapticsEnabled
            ? "روشن · لرزش کوتاه هنگام استفاده از کنترل‌ها"
            : "خاموش · بدون لرزش لمسی"
          : "این مرورگر از لرزش پشتیبانی نمی‌کند."
      }
    />
  );
}
