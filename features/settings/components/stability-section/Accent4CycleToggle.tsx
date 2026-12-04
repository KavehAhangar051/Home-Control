"use client";

import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { Toggle } from "@/components/ui/toggle";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";

export default function Accent4CycleToggle({
  animationsEnabled,
}: {
  animationsEnabled: boolean;
}) {
  const enabled = usePreferencesStore((state) => state.accent4CycleEnabled);
  const setEnabled = usePreferencesStore((state) => state.setAccent4CycleEnabled);

  const handleToggle = (nextValue: boolean) => {
    setEnabled(nextValue);

    if (nextValue) soundManager.playToggleOn();
    else soundManager.playToggleOff();
    triggerHaptic(nextValue ? "toggleOn" : "toggleOff");
  };

  return (
    <div className="border-b border-border-color pb-3.5 sm:pb-4">
      <Toggle
        variant="outline"
        pressed={enabled}
        onPressedChange={handleToggle}
        aria-label="تغییر پویا رنگ چهارم"
        className={`switch-toggle h-auto min-h-16 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-right transition-[background-color,border-color] duration-150 sm:p-4 ${
          enabled
            ? "border-accent3 bg-card-hover-bg"
            : "border-border-color bg-card-bg hover:bg-card-hover-bg"
        }`}
      >
        <span className="min-w-0 flex-1 space-y-1 text-right">
          <span
            className={`block font-sans text-xs font-medium leading-5 transition-colors duration-150 ${
              enabled ? "text-accent3" : "text-text-primary"
            }`}
          >
            تغییر پویا رنگ چهارم
          </span>
          <span className="block font-sans text-xs leading-relaxed text-text-secondary">
            {enabled
              ? animationsEnabled
                ? "فعال · تغییر آرام بین دو رنگ انتخاب‌شده"
                : "انتخاب شده · با فعال‌سازی انیمیشن‌های رابط اجرا می‌شود"
              : "غیرفعال · رنگ چهارم ثابت می‌ماند"}
          </span>
        </span>
        <GrainToggleEffect
          value={enabled}
          size="sm"
          onColor="var(--accent3)"
          offColor="var(--bg-main)"
          reducedMotion={!animationsEnabled}
          className="shrink-0"
        />
      </Toggle>
    </div>
  );
}
