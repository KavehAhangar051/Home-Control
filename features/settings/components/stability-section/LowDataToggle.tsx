"use client";

import { WifiOff } from "@/components/ui/hugeicons-groups/shell";
import { useIoTStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";
import SettingsSwitchRow from "../SettingsSwitchRow";

export default function LowDataToggle() {
  const lowDataMode = useIoTStore((s) => s.lowDataMode);
  const setLowDataMode = useIoTStore((s) => s.setLowDataMode);

  const handleToggle = () => {
    const nextVal = !lowDataMode;
    setLowDataMode(nextVal);

    if (nextVal) soundManager.playToggleOn();
    else soundManager.playToggleOff();
    triggerHaptic(nextVal ? "toggleOn" : "toggleOff");
  };

  return (
    <SettingsSwitchRow
      label="حالت کم‌مصرف اینترنت"
      icon={WifiOff}
      pressed={lowDataMode}
      onPressedChange={handleToggle}
      description={
        lowDataMode ? "روشن · همگام‌سازی فقط با درخواست دستی" : "خاموش · همگام‌سازی خودکار با سرور"
      }
    />
  );
}
