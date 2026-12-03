"use client";

import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { Toggle } from "@/components/ui/toggle";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";

interface AnimationsToggleProps {
  animationsEnabled: boolean;
  setAnimationsEnabled: (val: boolean) => void;
}

export default function AnimationsToggle({
  animationsEnabled,
  setAnimationsEnabled,
}: AnimationsToggleProps) {
  const handleToggle = () => {
    const nextVal = !animationsEnabled;
    setAnimationsEnabled(nextVal);

    if (nextVal) soundManager.playToggleOn();
    else soundManager.playToggleOff();
    triggerHaptic(nextVal ? "toggleOn" : "toggleOff");
  };

  return (
    <div className="space-y-3 border-b border-border-color pb-3.5 sm:space-y-3.5 sm:pb-4">
      <Toggle
        variant="outline"
        pressed={animationsEnabled}
        onPressedChange={handleToggle}
        aria-label="انیمیشن‌های رابط کاربری"
        className={`switch-toggle h-auto min-h-16 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-right transition-[background-color,border-color] duration-150 sm:p-4 ${
          animationsEnabled
            ? "border-accent3 bg-card-hover-bg"
            : "border-border-color bg-card-bg hover:bg-card-hover-bg"
        }`}
      >
        <span className="min-w-0 flex-1 space-y-1 text-right">
          <span
            className={`block font-sans text-xs font-medium leading-5 transition-colors duration-150 ${
              animationsEnabled ? "text-accent3" : "text-text-primary"
            }`}
          >
            انیمیشن‌های رابط کاربری
          </span>
          <span className="block font-sans text-[11px] leading-relaxed text-text-muted sm:text-xs sm:text-text-secondary">
            {animationsEnabled
              ? "فعال · جابه‌جایی نرم کارت‌ها و کنترل‌ها"
              : "غیرفعال · کاهش بار پردازشی دستگاه"}
          </span>
        </span>
        <GrainToggleEffect
          value={animationsEnabled}
          size="sm"
          onColor="var(--accent3)"
          offColor="var(--bg-main)"
          reducedMotion={!animationsEnabled}
          className="shrink-0"
        />
      </Toggle>
      {animationsEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 sm:px-2">
          <span className="text-xs font-medium text-text-secondary">نرخ فریم انیمیشن</span>
          <span
            aria-label="نرخ فریم هدف: ۶۰ فریم بر ثانیه"
            className="inline-flex h-8 items-center justify-center rounded-lg border border-accent3 bg-accent3 px-3 text-xs font-mono font-medium tabular-nums text-accent3-foreground"
            dir="ltr"
          >
            60 FPS
          </span>
        </div>
      )}
    </div>
  );
}
