"use client";

import { useId } from "react";
import { Select } from "@/components/ui/select";
import { useIoTStore, usePreferencesStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { DASHBOARD_TARGET_FPS } from "@/lib/dashboardFrames";
import { triggerHaptic } from "@/lib/haptics";
import SettingsSwitchRow from "../SettingsSwitchRow";

export default function AnimationsToggle() {
  const effectSelectId = useId();
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const setAnimationsEnabled = useIoTStore((s) => s.setAnimationsEnabled);
  const animationToggleEffect = usePreferencesStore((state) => state.animationToggleEffect);
  const setAnimationToggleEffect = usePreferencesStore((state) => state.setAnimationToggleEffect);

  const handleToggle = () => {
    const nextVal = !animationsEnabled;
    setAnimationsEnabled(nextVal);

    if (nextVal) soundManager.playToggleOn();
    else soundManager.playToggleOff();
    triggerHaptic(nextVal ? "toggleOn" : "toggleOff");
  };

  return (
    <div className="space-y-2.5 sm:space-y-3">
      <SettingsSwitchRow
        label="انیمیشن‌های رابط کاربری"
        pressed={animationsEnabled}
        onPressedChange={handleToggle}
        effect={animationToggleEffect}
        description={
          animationsEnabled
            ? "روشن · جابه‌جایی نرم کارت‌ها و کنترل‌ها"
            : "خاموش · تغییرات بدون حرکت نمایشی"
        }
      />
      {animationsEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 sm:px-2">
          <span className="text-xs font-medium text-text-secondary">
            هدف نرخ فریم · هماهنگ با نمایشگر، بدون سقف 60
          </span>
          <span
            className="inline-flex h-7 items-center justify-center rounded-lg border border-accent3 bg-accent3 px-2.5 text-xs font-mono font-bold tabular-nums text-accent3-foreground"
            dir="ltr"
          >
            {DASHBOARD_TARGET_FPS}+ FPS
          </span>
        </div>
      )}
      <div className="space-y-1.5 px-1 sm:px-2">
        <label htmlFor={effectSelectId} className="block text-xs font-medium text-text-secondary">
          جلوهٔ کلید انیمیشن‌ها
        </label>
        <Select
          id={effectSelectId}
          value={animationToggleEffect}
          onChange={(event) => {
            const effect = event.target.value;

            if (effect === "grain" || effect === "block-fill" || effect === "standard") {
              setAnimationToggleEffect(effect);
            }
          }}
          className="min-h-11 w-full min-w-0"
          contentClassName="[&_[data-morph-option]]:min-h-11"
        >
          <option value="grain">تکه‌شدن مربع</option>
          <option value="block-fill">پرشدن پله‌ای پس‌زمینه</option>
          <option value="standard">معمولی</option>
        </Select>
      </div>
    </div>
  );
}
