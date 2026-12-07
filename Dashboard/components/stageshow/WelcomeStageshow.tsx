"use client";

import { Check, Clock, Cpu, Lightbulb, Radio } from "lucide-react";
import {
  StageBar,
  StageDimmerBar,
  StageRollLabel,
  StageSwitch,
  StageTouchIndicator,
} from "@/components/stageshow/StagePrimitives";
import { useStageLoop } from "@/components/stageshow/useStageLoop";
import { cn } from "@/lib/utils";

export type WelcomeStageScene = "lighting" | "modules" | "automation";

const SCENE_BEATS = [950, 750, 950, 2500, 800] as const;

const SCENE_META: Record<
  WelcomeStageScene,
  { readonly title: string; readonly ariaLabel: string }
> = {
  lighting: {
    title: "کنترل روشنایی",
    ariaLabel: "پیش‌نمایش کنترل لحظه‌ای چراغ و دیمر نور در داشبورد",
  },
  modules: {
    title: "ارتباط با ESP32",
    ariaLabel: "پیش‌نمایش اتصال و همگام‌سازی برد ESP32 با داشبورد",
  },
  automation: {
    title: "اتوماسیون زمان‌بندی",
    ariaLabel: "پیش‌نمایش اجرای خودکار فرمان روشنایی بر اساس زمان",
  },
};

/**
 * Stepped Stageshow showcase for `WelcomePortal`: keeps the outer miniature
 * workspace frame completely steady while smoothly morphing the active story
 * across lighting control, ESP32 sync, and automation rules.
 */
export default function WelcomeStageshow({
  activeScene,
}: {
  readonly activeScene: WelcomeStageScene;
}) {
  const { stageRef, beat, reducedMotion } = useStageLoop({
    durations: SCENE_BEATS,
    posterBeat: 3,
    sceneKey: activeScene,
  });

  const meta = SCENE_META[activeScene];

  return (
    <div
      ref={stageRef}
      role="img"
      aria-label={meta.ariaLabel}
      dir="rtl"
      className="relative h-[268px] w-full overflow-hidden rounded-xl border border-border-color bg-bg-main/80 select-none dark:bg-[#101012] dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.05)] sm:h-[284px]"
    >
      {/* Subtle architectural ruling */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.035] dark:opacity-[0.055] [background-image:linear-gradient(to_right,currentColor_1px,transparent_1px),linear-gradient(to_bottom,currentColor_1px,transparent_1px)] [background-size:24px_24px]"
      />

      {/* Corner-bleed dashboard window kept steady across all 3 scenes */}
      <div
        aria-hidden="true"
        className="absolute top-4 right-4 left-4 bottom-[-26px] flex flex-col overflow-hidden rounded-t-xl border border-border-color bg-card-bg-solid shadow-[0_18px_40px_-14px_rgba(0,0,0,0.35)] sm:right-5 sm:left-5"
      >
        {/* Quiet chrome bar (34px, zero browser fake chrome) */}
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-color/80 px-3.5">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-accent3" />
            <span className="text-[11px] font-bold text-text-primary">{meta.title}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-text-secondary">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            <span className="font-mono tabular-nums" dir="ltr">
              ESP32
            </span>
          </div>
        </div>

        {/* Scene viewport */}
        <div className="relative flex-1 p-3.5 sm:p-4">
          {activeScene === "lighting" ? (
            <LightingScene beat={beat} reducedMotion={reducedMotion} />
          ) : activeScene === "modules" ? (
            <ModulesScene beat={beat} reducedMotion={reducedMotion} />
          ) : (
            <AutomationScene beat={beat} reducedMotion={reducedMotion} />
          )}
        </div>
      </div>
    </div>
  );
}

function LightingScene({
  beat,
  reducedMotion,
}: {
  readonly beat: number;
  readonly reducedMotion: boolean;
}) {
  const lightOn = beat >= 2 && beat <= 3;
  const dimmerPercent = beat >= 2 && beat <= 3 ? 75 : 35;
  const ackLit = beat === 3;

  return (
    <div className="relative space-y-2.5">
      <StageTouchIndicator
        visible={beat === 1 || beat === 2}
        pressed={beat === 2}
        xPercent={beat === 1 || beat === 2 ? 14 : 38}
        yPercent={beat === 1 || beat === 2 ? 22 : 54}
        reducedMotion={reducedMotion}
      />

      <div
        className={cn(
          "flex items-center justify-between gap-3 rounded-xl border p-3",
          reducedMotion ? "" : "transition-colors duration-300",
          lightOn ? "border-accent3/45 bg-bg-main/70" : "border-border-color bg-bg-main/40",
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg border",
              reducedMotion ? "" : "transition-colors duration-300",
              lightOn
                ? "border-accent3/35 bg-accent3/15 text-accent3"
                : "border-border-color bg-card-bg-solid text-text-secondary",
            )}
          >
            <Lightbulb className="size-4" strokeWidth={2} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-text-primary">
              <span>چراغ نشیمن</span>
              <span
                className={cn(
                  "size-1.5 rounded-full bg-emerald-500",
                  reducedMotion ? "" : "transition-opacity duration-300",
                  ackLit ? "opacity-100" : "opacity-0",
                )}
              />
            </div>
            <div className="mt-0.5 text-[10px] text-text-secondary">
              <StageRollLabel
                active={lightOn}
                idleText="خاموش"
                activeText="روشن · تأیید شد"
                reducedMotion={reducedMotion}
              />
            </div>
          </div>
        </div>
        <StageSwitch checked={lightOn} pressed={beat === 2} reducedMotion={reducedMotion} />
      </div>

      <div className="rounded-xl border border-border-color bg-bg-main/40 p-3">
        <StageDimmerBar label="دیمر سقف" percent={dimmerPercent} reducedMotion={reducedMotion} />
      </div>

      {/* Bottom crop filler */}
      <div className="flex items-center justify-between rounded-xl border border-border-color/55 bg-bg-main/25 px-3 py-2.5">
        <div className="flex-1 space-y-1.5">
          <StageBar widthClass="w-[52%]" />
          <StageBar widthClass="w-[34%]" heightClass="h-1.5" />
        </div>
        <span className="h-4 w-8 rounded-[5px] bg-border-color/45 dark:bg-white/[0.07]" />
      </div>
    </div>
  );
}

function ModulesScene({
  beat,
  reducedMotion,
}: {
  readonly beat: number;
  readonly reducedMotion: boolean;
}) {
  const synced = beat >= 2 && beat <= 3;
  const pulseMid = beat === 1;

  return (
    <div className="flex h-full flex-col justify-between pb-8">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 pt-2">
        {/* ESP32 hardware node */}
        <div className="rounded-xl border border-border-color bg-bg-main/60 p-3">
          <div className="flex items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border-color bg-card-bg-solid text-text-primary">
              <Cpu className="size-3.5" strokeWidth={2} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="font-mono text-xs font-bold text-text-primary" dir="ltr">
                ESP32
              </div>
              <div className="font-mono text-[10px] text-text-secondary tabular-nums" dir="ltr">
                GPIO 16 · 18
              </div>
            </div>
          </div>
        </div>

        {/* Clean 1px connector with GPU-composited traveling signal dot */}
        <div className="relative flex w-10 items-center sm:w-14" dir="ltr">
          <span className="h-px w-full bg-border-color" />
          <span className="pointer-events-none absolute inset-y-0 right-2 left-0">
            <span
              className={cn(
                "block size-full",
                reducedMotion
                  ? "translate-x-full opacity-100"
                  : "transition-[transform,opacity] duration-450 [transition-timing-function:var(--ease-in-out)]",
                !reducedMotion &&
                  (synced
                    ? "translate-x-full opacity-100"
                    : pulseMid
                      ? "translate-x-1/2 opacity-100"
                      : "translate-x-0 opacity-50"),
              )}
            >
              <span className="absolute top-1/2 left-0 size-2 -translate-y-1/2 rounded-full bg-accent3" />
            </span>
          </span>
        </div>

        {/* Dashboard sync receiver */}
        <div
          className={cn(
            "rounded-xl border p-3",
            reducedMotion ? "" : "transition-colors duration-300",
            synced ? "border-accent3/45 bg-bg-main/80" : "border-border-color bg-bg-main/45",
          )}
        >
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-lg border",
                reducedMotion ? "" : "transition-colors duration-300",
                synced
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-500"
                  : "border-border-color bg-card-bg-solid text-text-secondary",
              )}
            >
              <Radio className="size-3.5" strokeWidth={2} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-text-primary">داشبورد</div>
              <div className="text-[10px] text-text-secondary">
                <StageRollLabel
                  active={synced}
                  idleText="همگام‌سازی..."
                  activeText="متصل · ۴۲ms"
                  reducedMotion={reducedMotion}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Quiet bottom telemetry filler rows */}
      <div className="mt-4 space-y-2 rounded-xl border border-border-color/60 bg-bg-main/30 p-3">
        <div className="flex items-center justify-between gap-4">
          <StageBar widthClass="w-[46%]" />
          <StageBar widthClass="w-[24%]" heightClass="h-1.5" />
        </div>
        <div className="flex items-center justify-between gap-4">
          <StageBar widthClass="w-[64%]" />
          <StageBar widthClass="w-[18%]" heightClass="h-1.5" />
        </div>
      </div>
    </div>
  );
}

function AutomationScene({
  beat,
  reducedMotion,
}: {
  readonly beat: number;
  readonly reducedMotion: boolean;
}) {
  const triggered = beat >= 2 && beat <= 3;

  return (
    <div className="flex flex-col items-stretch pb-8">
      {/* Stacked Card 1: Trigger */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-border-color bg-bg-main/60 p-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-accent3/30 bg-accent3/12 text-accent3">
            <Clock className="size-3.5" strokeWidth={2} aria-hidden="true" />
          </span>
          <div>
            <div className="text-xs font-bold text-text-primary">زمان‌بندی غروب</div>
            <div
              className="mt-0.5 font-mono text-[10px] text-text-secondary tabular-nums"
              dir="ltr"
            >
              19:30 · هر روز
            </div>
          </div>
        </div>
        <span className="rounded-md border border-border-color bg-card-bg-solid px-2 py-0.5 text-[10px] font-medium text-text-secondary">
          محرک
        </span>
      </div>

      {/* Crisp 1px vertical leader with terminal dot */}
      <div className="flex justify-center py-0.5" aria-hidden="true">
        <div className="relative h-6 w-px bg-border-color">
          <span
            className={cn(
              "absolute -bottom-1 left-1/2 size-2 -translate-x-1/2 rounded-full",
              reducedMotion ? "" : "transition-colors duration-300",
              triggered ? "bg-emerald-500" : "bg-border-color",
            )}
          />
        </div>
      </div>

      {/* Stacked Card 2: Action Result */}
      <div
        className={cn(
          "flex items-center justify-between gap-3 rounded-xl border p-3",
          reducedMotion ? "" : "transition-colors duration-300",
          triggered ? "border-accent3/45 bg-bg-main/80" : "border-border-color bg-bg-main/40",
        )}
      >
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-lg border",
              reducedMotion ? "" : "transition-colors duration-300",
              triggered
                ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-500"
                : "border-border-color bg-card-bg-solid text-text-secondary",
            )}
          >
            {triggered ? (
              <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
            ) : (
              <Lightbulb className="size-3.5" strokeWidth={2} aria-hidden="true" />
            )}
          </span>
          <div>
            <div className="text-xs font-bold text-text-primary">روشنایی حیاط</div>
            <div className="mt-0.5 text-[10px] text-text-secondary">
              <StageRollLabel
                active={triggered}
                idleText="در انتظار زمان"
                activeText="روشن شد"
                reducedMotion={reducedMotion}
              />
            </div>
          </div>
        </div>
        <StageSwitch checked={triggered} reducedMotion={reducedMotion} />
      </div>
    </div>
  );
}
