"use client";

import { BatteryCharging, Check, Lightbulb, Wifi } from "lucide-react";
import {
  StageBar,
  StageDimmerBar,
  StageRollLabel,
  StageSwitch,
  StageTouchIndicator,
} from "@/components/stageshow/StagePrimitives";
import { useStageLoop } from "@/components/stageshow/useStageLoop";
import { cn } from "@/lib/utils";

const DOWNLOAD_STAGE_BEATS = [1100, 650, 800, 1050, 2600, 900] as const;

/**
 * Stageshow-framed Android product demonstration for `/download`:
 * pinned phone with bottom bleed (cropping only quiet filler) and a single
 * straddling ESP32 ACK satellite, honoring dashboard theme tokens & motion settings.
 */
export default function AndroidAppStageshow() {
  const { stageRef, beat, reducedMotion } = useStageLoop({
    durations: DOWNLOAD_STAGE_BEATS,
    posterBeat: 4,
    sceneKey: "android-download",
  });

  const lightOn = beat >= 2 && beat <= 4;
  const switchPressed = beat === 2;
  const dimmerPercent = beat >= 3 && beat <= 4 ? 80 : 35;
  const ackVisible = beat === 4;

  const touchVisible = beat >= 1 && beat <= 3;
  const touchPressed = beat === 2 || beat === 3;
  const touchX = beat === 1 || beat === 2 ? 24 : beat === 3 ? 72 : 54;
  const touchY = beat === 1 || beat === 2 ? 47 : beat === 3 ? 71 : 56;

  return (
    <div
      ref={stageRef}
      role="img"
      aria-label="پیش‌نمایش اپلیکیشن اندروید کنترل خانه هوشمند با کنترل روشنایی، دیمر و تأیید فرمان ESP32"
      className="relative h-[350px] w-full overflow-hidden rounded-2xl border border-border-color bg-bg-main/70 select-none dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.05)] sm:h-[385px]"
    >
      {/* Subtle architectural grid ground — zero glow or AI gradient */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.04] dark:opacity-[0.06] [background-image:linear-gradient(to_right,currentColor_1px,transparent_1px),linear-gradient(to_bottom,currentColor_1px,transparent_1px)] [background-size:28px_28px]"
      />

      {/* Pinned Android phone hero — fills ~70% width and bleeds cleanly off bottom */}
      <div
        dir="rtl"
        className="absolute top-6 right-1/2 w-[258px] translate-x-1/2 rounded-[34px] border-[5px] border-[#26262a] bg-bg-main shadow-[0_22px_50px_-14px_rgba(0,0,0,0.45)] ring-1 ring-white/10 dark:border-[#2c2c31] sm:right-8 sm:w-[268px] sm:translate-x-0"
      >
        {/* Android status bar + centered punch-hole camera */}
        <div className="relative flex items-center justify-between px-5 pt-3 pb-2 text-[10px] font-medium text-text-secondary">
          <span className="font-mono tabular-nums">21:15</span>
          <span
            aria-hidden="true"
            className="absolute top-2.5 left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-[#1a1a1e] ring-1 ring-white/10"
          />
          <span className="flex items-center gap-1.5" dir="ltr">
            <Wifi className="size-3" strokeWidth={2} aria-hidden="true" />
            <BatteryCharging className="size-3.5" strokeWidth={2} aria-hidden="true" />
          </span>
        </div>

        {/* Faux app screen body (zero h1-h6 elements) */}
        <div className="relative space-y-2.5 px-3.5 pt-1 pb-24">
          <StageTouchIndicator
            visible={touchVisible}
            pressed={touchPressed}
            xPercent={touchX}
            yPercent={touchY}
            reducedMotion={reducedMotion}
          />

          {/* Compact app header */}
          <div className="flex items-center justify-between px-0.5 pb-1">
            <div className="text-[13px] font-bold tracking-tight text-text-primary">
              خانه هوشمند
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-md border border-border-color/80 bg-card-bg-solid px-2 py-0.5 text-[10px] font-medium text-text-secondary">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              <span>ESP32 متصل</span>
            </div>
          </div>

          {/* Focal Card 1: Lighting Switch */}
          <div
            className={cn(
              "rounded-xl border p-3",
              reducedMotion ? "" : "transition-[border-color,background-color] duration-300",
              lightOn
                ? "border-accent3/45 bg-card-bg-solid dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.06)]"
                : "border-border-color bg-card-bg-solid/90",
            )}
          >
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                    reducedMotion ? "" : "transition-colors duration-300",
                    lightOn
                      ? "border-accent3/30 bg-accent3/15 text-accent3"
                      : "border-border-color bg-bg-main text-text-secondary",
                  )}
                >
                  <Lightbulb className="size-4" strokeWidth={2} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-text-primary">چراغ پذیرایی</div>
                  <div className="mt-0.5 text-[10px] text-text-secondary">
                    <StageRollLabel
                      active={lightOn}
                      idleText="خاموش"
                      activeText="روشن"
                      reducedMotion={reducedMotion}
                    />
                  </div>
                </div>
              </div>
              <StageSwitch
                checked={lightOn}
                pressed={switchPressed}
                reducedMotion={reducedMotion}
              />
            </div>
          </div>

          {/* Focal Card 2: PWM Dimmer */}
          <div className="rounded-xl border border-border-color bg-card-bg-solid p-3 dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.05)]">
            <StageDimmerBar
              label="نور مخفی سقف"
              percent={dimmerPercent}
              reducedMotion={reducedMotion}
            />
          </div>

          {/* Quiet filler row strictly at bottom bleed crop */}
          <div className="rounded-xl border border-border-color/60 bg-card-bg-solid/60 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex-1 space-y-2">
                <StageBar widthClass="w-[58%]" />
                <StageBar widthClass="w-[38%]" heightClass="h-1.5" />
              </div>
              <span className="h-5 w-9 rounded-[6px] bg-border-color/50 dark:bg-white/[0.07]" />
            </div>
          </div>
        </div>
      </div>

      {/* Straddling Satellite: ESP32 ACK Confirmation Toast over quiet left margin */}
      <div
        dir="rtl"
        className={cn(
          "pointer-events-none absolute bottom-5 left-3.5 z-30 flex items-center gap-2.5 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 shadow-[0_14px_30px_-8px_rgba(0,0,0,0.38)] dark:border-white/12 sm:bottom-7 sm:left-5",
          reducedMotion
            ? ""
            : ackVisible
              ? "transition-[transform,opacity] duration-260 [transition-timing-function:var(--ease-out)]"
              : "transition-[transform,opacity] duration-180 [transition-timing-function:var(--ease-out)]",
          ackVisible ? "translate-y-0 opacity-100" : "translate-y-2.5 opacity-0",
        )}
      >
        <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
          <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
        </span>
        <div className="leading-tight">
          <div className="text-[11px] font-bold text-text-primary">تأیید فرمان</div>
          <div className="mt-0.5 font-mono text-[10px] text-text-secondary tabular-nums" dir="ltr">
            ESP32 · GPIO 16
          </div>
        </div>
      </div>
    </div>
  );
}
