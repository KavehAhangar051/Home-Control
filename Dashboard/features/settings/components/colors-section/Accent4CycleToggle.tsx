"use client";

import { usePreferencesStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";
import SettingsSwitchRow from "../SettingsSwitchRow";

export default function Accent4CycleToggle() {
  const animationsEnabled = usePreferencesStore((state) => state.animationsEnabled);
  const enabled = usePreferencesStore((state) => state.accent4CycleEnabled);
  const setEnabled = usePreferencesStore((state) => state.setAccent4CycleEnabled);

  const handleToggle = (nextValue: boolean) => {
    setEnabled(nextValue);

    if (nextValue) soundManager.playToggleOn();
    else soundManager.playToggleOff();
    triggerHaptic(nextValue ? "toggleOn" : "toggleOff");
  };

  return (
    <SettingsSwitchRow
      label="چرخش رنگ چهارم"
      pressed={enabled}
      onPressedChange={handleToggle}
      description={
        enabled
          ? animationsEnabled
            ? "در تم سفارشی، رنگ چهارم بین دو رنگ جابه‌جا می‌شود."
            : "چرخه در تم سفارشی و با انیمیشن‌های روشن اجرا می‌شود."
          : "خاموش · رنگ چهارم ثابت می‌ماند"
      }
    />
  );
}
