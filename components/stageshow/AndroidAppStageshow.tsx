"use client";

import {
  StageBar,
  StageCheck,
  StageDimmerBar,
  StageRollText,
  StageSwitch,
  StageTouchIndicator,
} from "@/components/stageshow/StagePrimitives";
import { useStageLoop } from "@/components/stageshow/useStageLoop";
import { Wifi01Icon } from "@/components/ui/hugeicons-groups/controls";
import { Lightbulb } from "@/components/ui/hugeicons-groups/navigation";
import { cn } from "@/lib/utils";
import { useState } from "react";

/**
 * 7-beat causal Android phone-touch choreography (ms):
 * 0 calm opening → 1 pointer approach → 2 tactile press feedback →
 * 3 switch flips & glide to dimmer → 4 dimmer scrub 35%→80% →
 * 5 ESP32 ACK satellite payoff hold (2.4s) → 6 reverse-stagger unwind.
 */
const DOWNLOAD_STAGE_BEATS = [1100, 640, 260, 780, 960, 2400, 820] as const;

/**
 * Stageshow-framed Android product demonstration for `/download`:
 * pinned phone with bottom bleed (cropping only quiet filler) and a single
 * straddling ESP32 ACK satellite positioned over the left margin so it never
 * obscures focal text or controls on either desktop or 390px compact screens.
 */
export default function AndroidAppStageshow() {
  const [paused, setPaused] = useState(false);
  const { stageRef, beat, reducedMotion } = useStageLoop({
    durations: DOWNLOAD_STAGE_BEATS,
    posterBeat: 5,
    sceneKey: "android-download",
    paused,
  });

  const switchPressed = beat === 2;
  const lightOn = beat >= 3 && beat <= 5;
  const dimmerActive = beat >= 4 && beat <= 5;
  const dimmerPercent = dimmerActive ? 80 : 35;
  const ackVisible = beat === 5;
  const ackPending = beat === 4;

  const touchVisible = beat >= 1 && beat <= 4;
  const touchPressed = beat === 2 || beat === 4;
  const touchX = beat <= 2 ? 21 : beat === 3 ? 46 : 74;
  const touchY = beat <= 2 ? 43 : 68;

  return (
    <>
      <div
        ref={stageRef}
        role="img"
        aria-label="پیش‌نمایش اپلیکیشن اندروید کنترل خانه هوشمند با کنترل روشنایی، دیمر و تأیید فرمان ESP32"
        className="relative h-[364px] w-full overflow-hidden rounded-2xl border border-border-color bg-bg-main/75 select-none dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.05)] sm:h-[396px]"
      >
        {/* Subtle architectural grid ground — zero glow or AI gradient */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.036] dark:opacity-[0.055] [background-image:linear-gradient(to_right,currentColor_1px,transparent_1px),linear-gradient(to_bottom,currentColor_1px,transparent_1px)] [background-size:28px_28px]"
        />

        {/* Pinned Android phone hero — offset right to reserve a clean left column for the straddling satellite */}
        <div
          dir="rtl"
          className="absolute top-5 right-3.5 w-[248px] rounded-[34px] border-[5px] border-[#26262a] bg-bg-main shadow-[0_22px_50px_-14px_rgba(0,0,0,0.45)] ring-1 ring-white/10 dark:border-[#2c2c31] sm:top-6 sm:right-7 sm:w-[272px]"
        >
          {/* Android status bar + centered punch-hole camera */}
          <div className="relative flex items-center justify-between px-5 pt-3 pb-2 text-[11px] font-medium text-text-secondary">
            <span className="font-mono tabular-nums" dir="ltr">
              21:15
            </span>
            <span
              aria-hidden="true"
              className="absolute top-2.5 left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-[#1a1a1e] ring-1 ring-white/10"
            />
            <span className="flex items-center gap-1.5" dir="ltr">
              <Wifi01Icon size={13} strokeWidth={2} animateOnHover={false} aria-hidden="true" />
              <span className="inline-flex h-2.5 w-4.5 items-center rounded-[3px] border border-current/60 p-[1.5px]">
                <span className="h-full w-[78%] rounded-[1px] bg-current" />
              </span>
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

            {/* Quiet app header — say ESP32 confirmation once on the satellite, not twice */}
            <div className="flex items-center justify-between px-0.5 pb-1">
              <div className="text-[13px] font-bold tracking-tight text-text-primary">
                خانه هوشمند
              </div>
              <span
                className="font-mono text-[11px] font-medium text-text-secondary tabular-nums"
                dir="ltr"
              >
                ESP32
              </span>
            </div>

            {/* Focal Card 1: Lighting Switch */}
            <div
              className={cn(
                "rounded-xl border p-3",
                reducedMotion ? "" : "transition-[border-color,background-color] duration-260",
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
                      reducedMotion ? "" : "transition-colors duration-260",
                      lightOn
                        ? "border-accent3/30 bg-accent3/15 text-accent3"
                        : "border-border-color bg-bg-main text-text-secondary",
                    )}
                  >
                    <Lightbulb
                      size={16}
                      strokeWidth={2}
                      animateOnHover={false}
                      aria-hidden="true"
                    />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-text-primary">چراغ پذیرایی</div>
                    <div className="mt-0.5 text-[11px] text-text-secondary">
                      <StageRollText
                        text={lightOn ? "روشن" : "خاموش"}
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

            {/* Focal Card 2: PWM Dimmer with rolling StageCount */}
            <div
              className={cn(
                "rounded-xl border bg-card-bg-solid p-3 dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.05)]",
                reducedMotion ? "" : "transition-colors duration-260",
                dimmerActive ? "border-accent3/40" : "border-border-color",
              )}
            >
              <StageDimmerBar
                label="نور مخفی سقف"
                percent={dimmerPercent}
                active={dimmerActive}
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

        {/* Straddling Satellite: ESP32 ACK Confirmation over left bezel/margin — never covers focal cards */}
        <div
          dir="rtl"
          className={cn(
            "pointer-events-none absolute bottom-4 left-3 z-30 flex items-center gap-2.5 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 shadow-[0_14px_30px_-8px_rgba(0,0,0,0.42)] dark:border-white/12 sm:bottom-7 sm:left-5",
            reducedMotion
              ? ""
              : ackVisible
                ? "transition-[transform,opacity] duration-260 [transition-timing-function:var(--ease-out)]"
                : "transition-[transform,opacity] duration-180 [transition-timing-function:var(--ease-out)]",
            ackVisible ? "translate-y-0 opacity-100" : "translate-y-2.5 opacity-0",
          )}
        >
          <StageCheck
            on={ackVisible}
            pending={ackPending}
            size={20}
            reducedMotion={reducedMotion}
          />
          <div className="leading-tight">
            <div className="text-[11px] font-bold text-text-primary">تأیید فرمان</div>
            <div
              className="mt-0.5 font-mono text-[11px] text-text-secondary tabular-nums"
              dir="ltr"
            >
              ESP32 · GPIO 16
            </div>
          </div>
        </div>
      </div>
      <div className="mt-2 flex justify-end">
        <button
          type="button"
          aria-pressed={paused}
          aria-label={
            reducedMotion
              ? "پخش خودکار با تنظیم حرکت فعلی غیرفعال است"
              : paused
                ? "ادامهٔ پیش‌نمایش"
                : "توقف پیش‌نمایش"
          }
          disabled={reducedMotion}
          onClick={() => setPaused((current) => !current)}
          className="min-h-11 rounded-lg border border-border-color px-3 text-xs font-medium text-text-secondary transition-colors duration-150 ease-[var(--ease-out)] hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-card-bg-solid disabled:cursor-not-allowed disabled:opacity-60"
        >
          {reducedMotion ? "حرکت خاموش" : paused ? "ادامهٔ پیش‌نمایش" : "توقف پیش‌نمایش"}
        </button>
      </div>
    </>
  );
}
