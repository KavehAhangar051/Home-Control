"use client";

import { useState } from "react";
import {
  StageBar,
  StageCheck,
  StageConnector,
  StageCount,
  StageDimmerBar,
  StageRollText,
  StageSwitch,
  StageTouchIndicator,
} from "@/components/stageshow/StagePrimitives";
import { useStageLoop } from "@/components/stageshow/useStageLoop";
import { Wifi01Icon } from "@/components/ui/hugeicons-groups/controls";
import { Cpu, Lightbulb } from "@/components/ui/hugeicons-groups/navigation";
import { Clock } from "@/components/ui/hugeicons-groups/shell";
import { cn } from "@/lib/utils";

export type WelcomeStageScene = "lighting" | "modules" | "automation";

/**
 * Per-scene causal choreography beats (ms):
 * lighting:   0 calm → 1 approach → 2 press → 3 switch on & move → 4 dimmer scrub → 5 ack hold → 6 reverse unwind
 * modules:    0 calm → 1 command draw → 2 ack & latency roll → 3 rows settle → 4 hold → 5 unwind
 * automation: 0 calm → 1 clock roll 19:29→19:30 → 2 vertical connector draw → 3 action confirm → 4 hold → 5 unwind
 */
const SCENE_BEATS: Record<WelcomeStageScene, readonly number[]> = {
  lighting: [1100, 640, 260, 820, 960, 2300, 820],
  modules: [1050, 760, 860, 760, 2300, 780],
  automation: [1050, 720, 760, 820, 2300, 780],
};

const SCENE_POSTER_BEAT: Record<WelcomeStageScene, number> = {
  lighting: 5,
  modules: 4,
  automation: 4,
};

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
 * Stepped Stageshow showcase for `WelcomePortal`:
 * keeps the pinned bottom-bleed dashboard window steady across all three scenes
 * while crossfading only the interior viewport (`200ms`, `8px` rise) and driving
 * each story with causal beats, rolling counters, morphing checkmarks, and
 * reverse-stagger unwinds.
 */
export default function WelcomeStageshow({
  activeScene,
}: {
  readonly activeScene: WelcomeStageScene;
}) {
  const [paused, setPaused] = useState(false);
  const { stageRef, beat, reducedMotion } = useStageLoop({
    durations: SCENE_BEATS[activeScene],
    posterBeat: SCENE_POSTER_BEAT[activeScene],
    sceneKey: activeScene,
    paused,
    holdWhenPaused: true,
  });

  const meta = SCENE_META[activeScene];

  return (
    <div className="min-w-0">
      <div
        ref={stageRef}
        role="img"
        aria-label={meta.ariaLabel}
        dir="rtl"
        className="@container/welcome-stage relative h-[284px] w-full min-w-0 overflow-hidden rounded-xl border border-border-color bg-bg-main/80 select-none dark:bg-[#101012] dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.05)] sm:h-[296px]"
      >
        {/* Subtle architectural ruling */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.032] dark:opacity-[0.05] [background-image:linear-gradient(to_right,currentColor_1px,transparent_1px),linear-gradient(to_bottom,currentColor_1px,transparent_1px)] [background-size:24px_24px]"
        />

        {/* Pinned bottom-bleed dashboard window kept steady across scene swaps */}
        <div
          aria-hidden="true"
          className="absolute top-3.5 right-3.5 left-3.5 bottom-[-30px] flex flex-col overflow-hidden rounded-t-xl border border-border-color bg-card-bg-solid shadow-[0_18px_40px_-14px_rgba(0,0,0,0.35)] sm:top-4 sm:right-4 sm:left-4"
        >
          {/* Quiet 36px chrome bar — single signal, zero decorative dots */}
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-color/80 px-3.5">
            <StageRollText
              text={meta.title}
              reducedMotion={reducedMotion}
              className="text-[11px] font-bold text-text-primary"
            />
            <span
              className="font-mono text-[10px] font-medium text-text-secondary tabular-nums"
              dir="ltr"
            >
              ESP32
            </span>
          </div>

          {/* Scene viewport — body crossfade (200ms, 8px rise) while chrome stays locked */}
          <div
            key={activeScene}
            className={cn(
              "relative flex-1 p-3.5 sm:p-4",
              !reducedMotion && "[animation:stage-body-in_200ms_var(--ease-out)_both]",
            )}
          >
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
          className="min-h-11 rounded-lg border border-border-color px-3 text-xs font-medium text-text-secondary transition-colors duration-150 ease-[var(--ease-out)] hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-card-bg-solid disabled:cursor-not-allowed disabled:opacity-60"
          onClick={() => setPaused((current) => !current)}
        >
          {reducedMotion ? "حرکت خاموش" : paused ? "ادامهٔ پیش‌نمایش" : "توقف پیش‌نمایش"}
        </button>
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
  const switchPressed = beat === 2;
  const lightOn = beat >= 3 && beat <= 5;
  const dimmerActive = beat >= 4 && beat <= 5;
  const dimmerPercent = dimmerActive ? 78 : 35;
  const ackPending = beat === 3 || beat === 4;
  const ackConfirmed = beat === 5;

  const touchVisible = beat >= 1 && beat <= 4;
  const touchPressed = beat === 2 || beat === 4;
  const touchX = beat <= 2 ? 13 : beat === 3 ? 44 : 74;
  const touchY = beat <= 2 ? 21 : 57;

  const statusText = ackConfirmed ? "روشن · تأیید شد" : lightOn ? "روشن" : "خاموش";

  return (
    <div className="relative space-y-2.5">
      <StageTouchIndicator
        visible={touchVisible}
        pressed={touchPressed}
        xPercent={touchX}
        yPercent={touchY}
        reducedMotion={reducedMotion}
      />

      <div
        className={cn(
          "flex items-center justify-between gap-3 rounded-xl border p-3",
          reducedMotion
            ? ""
            : "transition-colors duration-260 [transition-timing-function:var(--ease-out)]",
          lightOn ? "border-accent3/45 bg-bg-main/70" : "border-border-color bg-bg-main/40",
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg border",
              reducedMotion ? "" : "transition-colors duration-260",
              lightOn
                ? "border-accent3/35 bg-accent3/15 text-accent3"
                : "border-border-color bg-card-bg-solid text-text-secondary",
            )}
          >
            <Lightbulb size={16} strokeWidth={2} animateOnHover={false} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold text-text-primary">
              <span className="truncate">چراغ نشیمن</span>
              <StageCheck
                on={ackConfirmed}
                pending={ackPending}
                size={14}
                reducedMotion={reducedMotion}
              />
            </div>
            <div className="mt-0.5 text-[11px] text-text-secondary">
              <StageRollText text={statusText} reducedMotion={reducedMotion} />
            </div>
          </div>
        </div>
        <StageSwitch checked={lightOn} pressed={switchPressed} reducedMotion={reducedMotion} />
      </div>

      <div
        className={cn(
          "rounded-xl border p-3",
          reducedMotion ? "" : "transition-colors duration-260",
          dimmerActive ? "border-accent3/35 bg-bg-main/65" : "border-border-color bg-bg-main/40",
        )}
      >
        <StageDimmerBar
          label="دیمر سقف"
          percent={dimmerPercent}
          active={dimmerActive}
          reducedMotion={reducedMotion}
        />
      </div>

      {/* Bottom crop filler — strictly outside focal content */}
      <div className="flex items-center justify-between rounded-xl border border-border-color/55 bg-bg-main/25 px-3 py-2.5">
        <div className="flex-1 space-y-1.5">
          <StageBar widthClass="w-[54%]" />
          <StageBar widthClass="w-[34%]" heightClass="h-1.5" />
        </div>
        <span className="h-4 w-8 rounded-[5px] bg-border-color/45 dark:bg-white/[0.07]" />
      </div>
    </div>
  );
}

const SYNCED_ROWS = [
  { id: "gpio16", title: "چراغ نشیمن", pin: "GPIO 16" },
  { id: "gpio18", title: "دیمر سقف", pin: "GPIO 18" },
] as const;

function ModulesScene({
  beat,
  reducedMotion,
}: {
  readonly beat: number;
  readonly reducedMotion: boolean;
}) {
  const linkDrawing = beat >= 1 && beat <= 4;
  const ackPending = beat === 1;
  const synced = beat >= 2 && beat <= 4;
  const rowsSettled = beat >= 3 && beat <= 4;
  const latencyMs = synced ? 42 : 0;

  return (
    <div className="space-y-2.5">
      {/* System transfer header: ESP32 → progressive MQTT connector → Dashboard */}
      <div className="grid min-w-0 grid-cols-1 items-center gap-2 pt-1 @sm/welcome-stage:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="rounded-xl border border-border-color bg-bg-main/60 p-2.5">
          <div className="flex items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border-color bg-card-bg-solid text-text-primary">
              <Cpu size={14} strokeWidth={2} animateOnHover={false} aria-hidden="true" />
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

        <StageConnector
          active={linkDrawing}
          dashed={synced}
          badge={synced ? "ACK" : "MQTT"}
          tone={synced ? "success" : "accent"}
          reducedMotion={reducedMotion}
          className="w-full @sm/welcome-stage:w-14"
        />

        <div
          className={cn(
            "rounded-xl border p-2.5",
            reducedMotion ? "" : "transition-colors duration-260",
            synced ? "border-accent3/45 bg-bg-main/80" : "border-border-color bg-bg-main/45",
          )}
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-lg border",
                  reducedMotion ? "" : "transition-colors duration-260",
                  synced
                    ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-500"
                    : "border-border-color bg-card-bg-solid text-text-secondary",
                )}
              >
                <Wifi01Icon size={14} strokeWidth={2} animateOnHover={false} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-text-primary">داشبورد</div>
                <div className="flex items-center gap-1 text-[10px] text-text-secondary">
                  {synced ? (
                    <StageCount
                      value={latencyMs}
                      unit="ms"
                      durationMs={520}
                      reducedMotion={reducedMotion}
                      className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400"
                    />
                  ) : (
                    <StageRollText
                      text={ackPending ? "همگام‌سازی…" : "آماده اتصال"}
                      reducedMotion={reducedMotion}
                    />
                  )}
                </div>
              </div>
            </div>
            <StageCheck on={synced} pending={ackPending} size={15} reducedMotion={reducedMotion} />
          </div>
        </div>
      </div>

      {/* Real synced pin rows — fills the pane cleanly with staggered arrival */}
      <div className="divide-y divide-border-color/60 overflow-hidden rounded-xl border border-border-color/80 bg-bg-main/40">
        {SYNCED_ROWS.map((row, index) => (
          <div
            key={row.id}
            className="flex items-center justify-between gap-2 px-3 py-2"
            style={{
              transition: reducedMotion ? "none" : `opacity 240ms var(--ease-out) ${index * 65}ms`,
              opacity: rowsSettled ? 1 : 0.62,
            }}
          >
            <span className="text-[11px] font-semibold text-text-primary">{row.title}</span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] text-text-secondary tabular-nums" dir="ltr">
                {row.pin}
              </span>
              <StageCheck
                on={rowsSettled}
                pending={synced && !rowsSettled}
                size={13}
                reducedMotion={reducedMotion}
              />
            </div>
          </div>
        ))}
        {/* Quiet bottom-bleed filler row */}
        <div className="flex items-center justify-between gap-4 px-3 py-2.5 opacity-75">
          <StageBar widthClass="w-[46%]" />
          <StageBar widthClass="w-[22%]" heightClass="h-1.5" />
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
  const timeMatched = beat >= 1 && beat <= 4;
  const routeActive = beat >= 2 && beat <= 4;
  const pendingAction = beat === 2;
  const triggered = beat >= 3 && beat <= 4;

  const statusText = triggered ? "روشن شد" : pendingAction ? "در حال اجرا…" : "در انتظار زمان";

  return (
    <div className="flex flex-col items-stretch">
      {/* Stacked Card 1: Trigger with rolling sunset minute */}
      <div
        className={cn(
          "flex items-center justify-between gap-3 rounded-xl border p-3",
          reducedMotion ? "" : "transition-colors duration-260",
          timeMatched ? "border-accent3/40 bg-bg-main/70" : "border-border-color bg-bg-main/45",
        )}
      >
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-lg border",
              reducedMotion ? "" : "transition-colors duration-260",
              timeMatched
                ? "border-accent3/35 bg-accent3/15 text-accent3"
                : "border-border-color bg-card-bg-solid text-text-secondary",
            )}
          >
            <Clock size={14} strokeWidth={2} animateOnHover={false} aria-hidden="true" />
          </span>
          <div>
            <div className="text-xs font-bold text-text-primary">زمان‌بندی غروب</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-text-secondary">
              <span dir="ltr" className="inline-flex items-baseline font-mono tabular-nums">
                <span>19:</span>
                <StageCount
                  value={timeMatched ? 30 : 29}
                  padDigits={2}
                  durationMs={460}
                  reducedMotion={reducedMotion}
                />
              </span>
              <span aria-hidden="true">·</span>
              <span>هر روز</span>
            </div>
          </div>
        </div>
        <StageCheck
          on={timeMatched}
          pending={false}
          tone="accent"
          size={15}
          reducedMotion={reducedMotion}
        />
      </div>

      {/* Progressive vertical SVG connector — arrival dot appears after route lands */}
      <StageConnector
        active={routeActive}
        orientation="vertical"
        tone={triggered ? "success" : "accent"}
        reducedMotion={reducedMotion}
      />

      {/* Stacked Card 2: Action Result with morphing check + rolling status + switch */}
      <div
        className={cn(
          "flex items-center justify-between gap-3 rounded-xl border p-3",
          reducedMotion ? "" : "transition-colors duration-260",
          triggered ? "border-accent3/45 bg-bg-main/80" : "border-border-color bg-bg-main/40",
        )}
      >
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-lg border",
              reducedMotion ? "" : "transition-colors duration-260",
              triggered
                ? "border-accent3/30 bg-accent3/15 text-accent3"
                : "border-border-color bg-card-bg-solid text-text-secondary",
            )}
          >
            <Lightbulb size={14} strokeWidth={2} animateOnHover={false} aria-hidden="true" />
          </span>
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-text-primary">
              <span>روشنایی حیاط</span>
              <StageCheck
                on={triggered}
                pending={pendingAction}
                size={14}
                reducedMotion={reducedMotion}
              />
            </div>
            <div className="mt-0.5 text-[11px] text-text-secondary">
              <StageRollText text={statusText} reducedMotion={reducedMotion} />
            </div>
          </div>
        </div>
        <StageSwitch checked={triggered} reducedMotion={reducedMotion} />
      </div>

      {/* Quiet bottom-bleed filler row so the pane never ends in a void */}
      <div className="mt-2.5 flex items-center justify-between rounded-xl border border-border-color/55 bg-bg-main/25 px-3 py-2.5">
        <div className="flex-1 space-y-1.5">
          <StageBar widthClass="w-[58%]" />
          <StageBar widthClass="w-[32%]" heightClass="h-1.5" />
        </div>
        <span className="h-4 w-8 rounded-[5px] bg-border-color/45 dark:bg-white/[0.07]" />
      </div>
    </div>
  );
}
