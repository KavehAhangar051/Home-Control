"use client";

import { useId } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { usePreferencesStore } from "@/features/iot";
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
  const tabMotionSelectId = useId();
  const tabMotionStyle = usePreferencesStore((state) => state.tabMotionStyle);
  const setTabMotionStyle = usePreferencesStore((state) => state.setTabMotionStyle);

  const handleToggle = () => {
    const nextVal = !animationsEnabled;
    setAnimationsEnabled(nextVal);

    if (nextVal) soundManager.playToggleOn();
    else soundManager.playToggleOff();
    triggerHaptic(nextVal ? "toggleOn" : "toggleOff");
  };

  return (
    <div className="space-y-2.5 sm:space-y-3">
      <Toggle
        variant="outline"
        pressed={animationsEnabled}
        onPressedChange={handleToggle}
        aria-label="انیمیشن‌های رابط کاربری"
        className={`switch-toggle flex h-auto min-h-[3.75rem] w-full items-center justify-between gap-3 whitespace-normal rounded-xl border p-3 text-right transition-[background-color,border-color] duration-150 sm:min-h-16 sm:p-4 ${
          animationsEnabled
            ? "border-accent3 bg-card-hover-bg"
            : "border-border-color bg-card-bg hover:bg-card-hover-bg"
        }`}
      >
        <span className="min-w-0 flex-1 space-y-1 text-right">
          <span
            className={`block font-sans text-[13px] sm:text-sm font-bold leading-snug transition-colors duration-150 ${
              animationsEnabled ? "text-accent3" : "text-text-primary"
            }`}
          >
            انیمیشن‌های رابط کاربری
          </span>
          <span className="block font-sans text-[11px] sm:text-xs font-normal leading-relaxed text-text-secondary">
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
        <div className="space-y-3 px-1 sm:px-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] sm:text-xs font-medium text-text-secondary">
              نرخ فریم انیمیشن
            </span>
            <span
              className="inline-flex h-7 items-center justify-center rounded-lg border border-accent3 bg-accent3 px-2.5 text-[11px] sm:text-xs font-mono font-bold tabular-nums text-accent3-foreground"
              dir="ltr"
            >
              60 FPS
            </span>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor={tabMotionSelectId}
              className="block text-xs font-medium text-text-secondary"
            >
              حرکت دکمه‌های تب
            </label>
            <Select
              id={tabMotionSelectId}
              value={tabMotionStyle}
              onChange={(event) => {
                const nextStyle = event.target.value;
                if (
                  nextStyle === "glide" ||
                  nextStyle === "block-fill" ||
                  nextStyle === "static"
                ) {
                  setTabMotionStyle(nextStyle);
                }
              }}
              aria-label="سبک حرکت دکمه‌های تب"
              size="sm"
            >
              <option value="glide">حرکت نشانگر</option>
              <option value="block-fill">پرشدن پله‌ای</option>
              <option value="static">ساده و بی‌حرکت</option>
            </Select>
          </div>
        </div>
      )}
    </div>
  );
}
