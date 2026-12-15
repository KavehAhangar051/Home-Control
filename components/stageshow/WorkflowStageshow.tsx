"use client";

import {
  StageBar,
  StageCheck,
  StageCount,
  StageRollText,
  StageSwitch,
} from "@/components/stageshow/StagePrimitives";
import { useStageLoop } from "@/components/stageshow/useStageLoop";
import { Thermometer } from "@/components/ui/hugeicons-groups/controls";
import { Clock, Zap } from "@/components/ui/hugeicons-groups/shell";
import { cn } from "@/lib/utils";
import { useState } from "react";

/**
 * 6-beat causal collection-graph choreography (ms):
 * 0 calm still → 1 temperature rises 24°→28° → 2 incoming routes converge on AND junction →
 * 3 output route delivers & fan triggers → 4 payoff hold (2.3s) → 5 reverse unwind.
 */
const WORKFLOW_STAGE_BEATS = [1050, 760, 760, 820, 2300, 780] as const;

/**
 * Presentation-only Stageshow showcase for `WorkflowEmptyState`:
 * modeled on Stageshow's collection-graph annotations (`annotations.md`):
 * two inputs converge into a single `AND` junction before delivering to the
 * output actuator, keeping all operational workflow logic untouched.
 */
export default function WorkflowStageshow() {
  const [paused, setPaused] = useState(false);
  const { stageRef, beat, reducedMotion } = useStageLoop({
    durations: WORKFLOW_STAGE_BEATS,
    posterBeat: 4,
    sceneKey: "workflow-empty",
    paused,
  });

  const tempHigh = beat >= 1 && beat <= 4;
  const inputsReady = beat >= 2 && beat <= 4;
  const outputPending = beat === 2;
  const fanActive = beat >= 3 && beat <= 4;

  const fanStatus = fanActive ? "روشن شد" : outputPending ? "در حال ارسال…" : "آماده‌باش";

  return (
    <>
      <div
        ref={stageRef}
        role="img"
        aria-label="پیش‌نمایش مدار منطقی اتوماسیون: ترکیب سنسور دما و زمان‌بندی از طریق گیت AND برای روشن کردن فن تهویه"
        dir="rtl"
        className="relative h-[288px] w-full overflow-hidden rounded-xl border border-border-color bg-bg-main/80 text-start select-none dark:bg-[#101012] dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.05)] sm:h-[300px]"
      >
        {/* Dot-grid ground matching the real Workflow Studio canvas */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage: "radial-gradient(var(--border-color) 1.15px, transparent 1.15px)",
            backgroundSize: "16px 16px",
          }}
        />

        {/* Pinned bottom-bleed miniature studio frame */}
        <div
          aria-hidden="true"
          className="absolute top-3.5 right-3.5 left-3.5 bottom-[-28px] flex flex-col overflow-hidden rounded-t-xl border border-border-color bg-card-bg-solid shadow-[0_18px_40px_-14px_rgba(0,0,0,0.35)] sm:top-4 sm:right-4 sm:left-4"
        >
          {/* Quiet 36px canvas bar */}
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-color/80 px-3.5">
            <span className="text-[11px] font-bold text-text-primary">مدار نمونه اتوماسیون</span>
            <span className="font-mono text-[10px] font-medium text-text-secondary" dir="ltr">
              AND
            </span>
          </div>

          <div className="relative flex-1 p-3.5">
            {/* Row 1: Two input nodes */}
            <div className="grid grid-cols-2 gap-2.5">
              <div
                className={cn(
                  "rounded-xl border p-2.5",
                  reducedMotion ? "" : "transition-colors duration-260",
                  tempHigh
                    ? "border-accent3/45 bg-bg-main/75"
                    : "border-border-color bg-bg-main/45",
                )}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={cn(
                      "flex size-6.5 shrink-0 items-center justify-center rounded-lg border",
                      reducedMotion ? "" : "transition-colors duration-260",
                      tempHigh
                        ? "border-accent3/35 bg-accent3/15 text-accent3"
                        : "border-border-color bg-card-bg-solid text-text-secondary",
                    )}
                  >
                    <Thermometer
                      size={14}
                      strokeWidth={2}
                      animateOnHover={false}
                      aria-hidden="true"
                    />
                  </span>
                  <StageCount
                    value={tempHigh ? 28 : 24}
                    unit="°C"
                    durationMs={520}
                    reducedMotion={reducedMotion}
                    className={cn(
                      "text-xs font-bold",
                      tempHigh ? "text-text-primary" : "text-text-secondary",
                    )}
                  />
                </div>
                <div className="mt-1.5 truncate text-[11px] font-semibold text-text-primary">
                  سنسور دما
                </div>
              </div>

              <div
                className={cn(
                  "rounded-xl border p-2.5",
                  reducedMotion ? "" : "transition-colors duration-260",
                  inputsReady
                    ? "border-accent3/40 bg-bg-main/75"
                    : "border-border-color bg-bg-main/45",
                )}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={cn(
                      "flex size-6.5 shrink-0 items-center justify-center rounded-lg border",
                      reducedMotion ? "" : "transition-colors duration-260",
                      inputsReady
                        ? "border-accent3/35 bg-accent3/15 text-accent3"
                        : "border-border-color bg-card-bg-solid text-text-secondary",
                    )}
                  >
                    <Clock size={14} strokeWidth={2} animateOnHover={false} aria-hidden="true" />
                  </span>
                  <span
                    className="font-mono text-xs font-bold text-text-primary tabular-nums"
                    dir="ltr"
                  >
                    18:00
                  </span>
                </div>
                <div className="mt-1.5 truncate text-[11px] font-semibold text-text-primary">
                  بازه عصر
                </div>
              </div>
            </div>

            {/* Row 2: Converging collection SVG routes + central AND junction */}
            <div className="relative flex h-12 w-full items-center justify-center">
              <svg
                viewBox="0 0 240 48"
                aria-hidden="true"
                className="h-12 w-full max-w-[260px] overflow-visible"
              >
                {/* Static quiet guide rails */}
                <path
                  d="M 60 0 C 60 18, 120 12, 120 24"
                  fill="none"
                  strokeWidth="1.25"
                  className="stroke-border-color"
                />
                <path
                  d="M 180 0 C 180 18, 120 12, 120 24"
                  fill="none"
                  strokeWidth="1.25"
                  className="stroke-border-color"
                />
                <line
                  x1="120"
                  y1="24"
                  x2="120"
                  y2="46"
                  strokeWidth="1.25"
                  className="stroke-border-color"
                />

                {/* Active incoming paths draw first */}
                <path
                  d="M 60 0 C 60 18, 120 12, 120 24"
                  fill="none"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  pathLength={1}
                  className="stroke-accent3"
                  style={{
                    strokeDasharray: 1,
                    strokeDashoffset: inputsReady ? 0 : 1,
                    opacity: inputsReady ? 1 : 0,
                    transition: reducedMotion
                      ? "none"
                      : inputsReady
                        ? "stroke-dashoffset 380ms var(--ease-stage-travel), opacity 140ms ease-out"
                        : "opacity 160ms var(--ease-out)",
                  }}
                />
                <path
                  d="M 180 0 C 180 18, 120 12, 120 24"
                  fill="none"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  pathLength={1}
                  className="stroke-accent3"
                  style={{
                    strokeDasharray: 1,
                    strokeDashoffset: inputsReady ? 0 : 1,
                    opacity: inputsReady ? 1 : 0,
                    transition: reducedMotion
                      ? "none"
                      : inputsReady
                        ? "stroke-dashoffset 380ms var(--ease-stage-travel) 60ms, opacity 140ms ease-out"
                        : "opacity 160ms var(--ease-out)",
                  }}
                />

                {/* Shared output delivery route starts ONLY after both inputs arrive */}
                <line
                  x1="120"
                  y1="24"
                  x2="120"
                  y2="46"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  pathLength={1}
                  className={fanActive ? "stroke-emerald-500" : "stroke-accent3"}
                  style={{
                    strokeDasharray: 1,
                    strokeDashoffset: fanActive ? 0 : 1,
                    opacity: fanActive ? 1 : 0,
                    transition: reducedMotion
                      ? "none"
                      : fanActive
                        ? "stroke-dashoffset 320ms var(--ease-stage-travel), opacity 120ms ease-out"
                        : "opacity 160ms var(--ease-out)",
                  }}
                />
              </svg>

              {/* Central AND logic junction node */}
              <span
                dir="ltr"
                className={cn(
                  "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold shadow-xs",
                  reducedMotion ? "" : "transition-colors duration-240",
                  inputsReady
                    ? "border-accent3/50 bg-card-bg-solid text-text-primary"
                    : "border-border-color bg-card-bg-solid text-text-secondary",
                )}
              >
                AND
              </span>
            </div>

            {/* Row 3: Output actuator node */}
            <div
              className={cn(
                "flex items-center justify-between gap-3 rounded-xl border p-3",
                reducedMotion ? "" : "transition-colors duration-260",
                fanActive ? "border-accent3/45 bg-bg-main/80" : "border-border-color bg-bg-main/40",
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={cn(
                    "flex size-7.5 shrink-0 items-center justify-center rounded-lg border",
                    reducedMotion ? "" : "transition-colors duration-260",
                    fanActive
                      ? "border-accent3/35 bg-accent3/15 text-accent3"
                      : "border-border-color bg-card-bg-solid text-text-secondary",
                  )}
                >
                  <Zap size={14} strokeWidth={2} animateOnHover={false} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-text-primary">
                    <span className="truncate">فن تهویه</span>
                    <StageCheck
                      on={fanActive}
                      pending={outputPending}
                      size={14}
                      reducedMotion={reducedMotion}
                    />
                  </div>
                  <div className="mt-0.5 text-[11px] text-text-secondary">
                    <StageRollText text={fanStatus} reducedMotion={reducedMotion} />
                  </div>
                </div>
              </div>
              <StageSwitch checked={fanActive} reducedMotion={reducedMotion} />
            </div>

            {/* Bottom-bleed filler strip — crops cleanly off bottom edge */}
            <div className="mt-2.5 flex items-center justify-between rounded-xl border border-border-color/55 bg-bg-main/25 px-3 py-2.5">
              <div className="flex-1 space-y-1.5">
                <StageBar widthClass="w-[50%]" />
                <StageBar widthClass="w-[30%]" heightClass="h-1.5" />
              </div>
              <span className="h-4 w-8 rounded-[5px] bg-border-color/45 dark:bg-white/[0.07]" />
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
