"use client";

import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { memo, useMemo, useState } from "react";
import { useStageLoop } from "@/components/stageshow/useStageLoop";
import { Button } from "@/components/ui/button";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";

const MODULES = [
  {
    name: "هدر و فرمان صوتی",
    what: "وضعیت اتصال، پروفایل و فرمان صوتی در دسترس‌اند.",
    why: "دسترسی سریع به ابزارهای اصلی، بدون شلوغ‌کردن فضای کنترل.",
    rect: [3, 4, 94, 15],
    dimension: "QUICK ACCESS · 1 ROW",
  },
  {
    name: "کارت‌های سگمنت",
    what: "وضعیت، دیمر یا سنسور روی کارت هر قطعه دیده می‌شود.",
    why: "کنترل روزمره با یک لمس و بدون بازکردن صفحهٔ جدا انجام می‌شود.",
    rect: [4, 24, 92, 25],
    dimension: "STATUS + CONTROL · INLINE",
  },
  {
    name: "ماکروها و دسترسی سریع",
    what: "چند فرمان در یک دکمه برای اجرای گروهی سناریوها جمع می‌شوند.",
    why: "کارهای تکراری خانه با یک اقدام سریع‌تر انجام می‌شوند.",
    rect: [4, 54, 92, 16],
    dimension: "ONE ACTION · MULTI DEVICE",
  },
  {
    name: "جریان خودکارسازی",
    what: "ورودی، شرط و خروجی با اتصال‌های مشخص کنار هم قرار می‌گیرند.",
    why: "مسیر تصمیم‌گیری را می‌توانی پیش از اجرا دنبال کنی.",
    rect: [4, 74, 92, 22],
    dimension: "INPUT → RULE → ACTION",
  },
] as const;

const BEATS = [
  900, 760, 1250, 760, 1050, 900, 760, 1250, 760, 1050, 900, 760, 1250, 760, 1050, 900, 760, 1250,
  760, 1050,
] as const;

const PHASES = ["تمرکز", "نمای نقشه", "نشانه‌گذاری", "بازگشت رابط", "مزیت"] as const;

const StaticDashboard = memo(function StaticDashboard() {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 flex flex-col gap-[2.5%] bg-card-bg-solid p-[3%] text-[clamp(7px,1.7vw,11px)]"
    >
      <div className="flex h-[15%] items-center justify-between rounded-lg border border-border-color bg-bg-main/70 px-[3%]">
        <div className="flex items-center gap-2 font-semibold text-text-primary">
          <span className="size-3 rounded-full bg-accent3" /> خانهٔ من{" "}
          <span className="text-text-muted">⌄</span>
        </div>
        <div className="flex items-center gap-2 text-text-secondary">
          <span className="rounded-full border border-border-color px-2 py-1">متصل</span>
          <span className="rounded-full border border-border-color px-2 py-1">پروفایل</span>
          <span className="rounded-full bg-accent3/10 px-2 py-1 text-accent3">فرمان صوتی</span>
        </div>
      </div>
      <div className="grid h-[25%] grid-cols-3 gap-[2%]">
        {["چراغ نشیمن", "دمای اتاق", "پردهٔ اتاق"].map((label, index) => (
          <div
            key={label}
            className="flex min-w-0 flex-col justify-between rounded-lg border border-border-color bg-bg-main/55 p-[4%] text-text-primary"
          >
            <span className="truncate font-semibold">{label}</span>
            <div className="flex items-center justify-between gap-1">
              <span className="text-text-secondary">
                {index === 1 ? "۲۴°" : index === 0 ? "روشن" : "بسته"}
              </span>
              <span className="h-2 w-6 rounded-full bg-accent3/50" />
            </div>
          </div>
        ))}
      </div>
      <div className="flex h-[16%] items-center gap-[2%] rounded-lg border border-border-color bg-bg-main/45 px-[3%]">
        <span className="shrink-0 font-semibold text-text-primary">ماکروها</span>
        {["خروج از خانه", "شب", "همه خاموش"].map((label) => (
          <span
            key={label}
            className="rounded-full border border-border-color bg-card-bg-solid px-2 py-1 text-text-secondary"
          >
            {label}
          </span>
        ))}
      </div>
      <div className="flex h-[22%] items-center justify-between gap-2 rounded-lg border border-border-color bg-bg-main/45 px-[3%]">
        {["ورودی: دما", "شرط: بالاتر از ۲۶°", "خروجی: روشن‌کردن فن"].map((label, index) => (
          <div key={label} className="flex min-w-0 items-center gap-1">
            <span className="truncate rounded-md border border-border-color bg-card-bg-solid px-2 py-1.5 text-text-secondary">
              {label}
            </span>
            {index < 2 && <span className="text-accent3">←</span>}
          </div>
        ))}
      </div>
    </div>
  );
});

const StaticBlueprint = memo(function StaticBlueprint() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
    >
      <rect width="100" height="100" fill="#fff" />
      <g fill="#2ACCFF14" stroke="#0B8FC2" strokeWidth=".38" vectorEffect="non-scaling-stroke">
        <rect x="3" y="4" width="94" height="15" rx="2" />
        <rect x="4" y="24" width="92" height="25" rx="2" />
        <rect x="7" y="27" width="27" height="18" rx="1.5" />
        <rect x="37" y="27" width="27" height="18" rx="1.5" />
        <rect x="67" y="27" width="26" height="18" rx="1.5" />
        <rect x="4" y="54" width="92" height="16" rx="2" />
        <rect x="4" y="74" width="92" height="22" rx="2" />
      </g>
      <g fill="none" stroke="#0B8FC2" strokeWidth=".25" vectorEffect="non-scaling-stroke">
        <path d="M8 11h17m4 0h15m4 0h17m5 0h18" />
        <path d="M9 34h10m3 0h7m13 0h12m5 0h7m12 0h14" />
        <path d="M10 61h14m5 0h13m6 0h15m5 0h19" />
        <path d="M8 85h19m4 0h17m4 0h18m4 0h17" />
      </g>
      <g fill="#0B8FC2" fontFamily="monospace" fontSize="2.2">
        <text x="5" y="3">
          HOME DASHBOARD · SYSTEM MAP
        </text>
        <text x="84" y="99">
          RTL · UI
        </text>
      </g>
    </svg>
  );
});

/** Four-module Explain-mode blueprint overview; presentation-only, no operational UI or data is changed. */
export default function DashboardBlueprintStageshow() {
  const systemReducedMotion = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [selectedStep, setSelectedStep] = useState(0);
  const [stepAnnouncement, setStepAnnouncement] = useState("");
  const posterBeat = selectedStep * 5 + 4;
  const durations = useMemo(() => BEATS, []);

  const {
    stageRef,
    beat,
    reducedMotion: dashboardReducedMotion,
  } = useStageLoop({
    durations,
    posterBeat,
    paused: paused || systemReducedMotion === true,
    sceneKey: "dashboard-blueprint-explain",
  });

  const reducedMotion = dashboardReducedMotion || systemReducedMotion === true;
  const isPaused = paused || systemReducedMotion === true;

  const step = Math.floor(beat / 5) % MODULES.length;
  const phase = beat % 5;
  const module = MODULES[step]!;
  const [x, y, width, height] = module.rect;
  const isBlueprint = phase === 1 || phase === 2 || phase === 3;

  const blueprintClip =
    phase === 1
      ? "inset(0 0 0 0)"
      : phase === 3
        ? "inset(100% 0 0 0)"
        : phase === 0 || phase === 4
          ? "inset(100% 0 0 0)"
          : "inset(0 0 0 0)";

  const selectStep = (index: number) => {
    setSelectedStep(index);
    setStepAnnouncement(`گام ${index + 1}: ${MODULES[index]?.name ?? ""}`);
    setPaused(true);
  };

  return (
    <LazyMotion features={domAnimation}>
      <section className="space-y-3" dir="rtl">
        <section
          ref={stageRef}
          aria-label="معرفی نقشه‌ای ساختار داشبورد"
          className="@container/blueprint relative min-w-0 overflow-hidden rounded-2xl border border-border-color bg-bg-main/80 p-3 dark:bg-[#101012] sm:p-4"
        >
          <div className="relative mx-auto aspect-[1.9/1] w-full max-w-3xl overflow-hidden rounded-xl border border-border-color bg-card-bg-solid">
            <StaticDashboard />
            <div className="pointer-events-none absolute inset-0 z-10" aria-hidden="true">
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className={cn(
                  "absolute inset-0 size-full",
                  reducedMotion ? "transition-none" : "transition-opacity duration-300",
                  phase === 0 || phase === 4 ? "opacity-100" : "opacity-0",
                )}
              >
                <defs>
                  <mask id="dashboard-bp-focus">
                    <rect width="100" height="100" fill="white" />
                    <rect x={x} y={y} width={width} height={height} rx="2" fill="black" />
                  </mask>
                </defs>
                <rect
                  width="100"
                  height="100"
                  fill="white"
                  opacity=".78"
                  mask="url(#dashboard-bp-focus)"
                />
                <rect
                  x={x}
                  y={y}
                  width={width}
                  height={height}
                  fill="none"
                  stroke="#0B8FC2"
                  strokeWidth=".3"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <m.div
                className="absolute inset-0"
                initial={false}
                animate={{
                  clipPath: blueprintClip,
                  opacity: phase === 2 ? 0.3 : isBlueprint ? 1 : 0,
                }}
                transition={{
                  clipPath: { duration: 0 },
                  opacity: { duration: reducedMotion ? 0 : 0.2, ease: EASE_OUT },
                }}
              >
                <StaticBlueprint />
              </m.div>
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className={cn(
                  "absolute inset-0 size-full overflow-visible",
                  reducedMotion ? "transition-none" : "transition-opacity duration-300",
                  phase === 2 ? "opacity-100" : "opacity-0",
                )}
              >
                <g fill="#fff" stroke="#0B8FC2" strokeWidth=".4" vectorEffect="non-scaling-stroke">
                  {[0, 1, 2, 3].map((corner) => {
                    const cx = corner % 2 === 0 ? x : x + width;
                    const cy = corner < 2 ? y : y + height;

                    return (
                      <rect key={corner} x={cx - 0.45} y={cy - 0.45} width="0.9" height="0.9" />
                    );
                  })}
                </g>
                <m.path
                  d={`M${x} ${Math.min(y + height + 2, 98)} H${Math.min(x + width, 96)}`}
                  fill="none"
                  stroke="#0B8FC2"
                  strokeWidth=".35"
                  strokeDasharray="2 4"
                  pathLength={1}
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: phase === 2 ? 1 : 0, opacity: phase === 2 ? 1 : 0 }}
                  transition={{
                    duration: reducedMotion ? 0 : 0.45,
                    delay: reducedMotion ? 0 : 0.1,
                    ease: EASE_OUT,
                  }}
                />
                <path
                  d={`M${x} ${y - 1} H${x + width}`}
                  fill="none"
                  stroke="#0B8FC2"
                  strokeWidth=".45"
                  vectorEffect="non-scaling-stroke"
                />
                <text
                  x={Math.min(x + 2, 70)}
                  y={Math.max(y - 2, 2)}
                  fill="#0B8FC2"
                  fontFamily="monospace"
                  fontSize="2.2"
                >
                  {module.dimension}
                </text>
              </svg>
              <m.div
                className="absolute inset-0"
                initial={false}
                animate={{
                  y: phase === 1 || phase === 3 ? ["0%", "100%"] : "100%",
                  opacity: phase === 1 || phase === 3 ? 1 : 0,
                }}
                transition={{ duration: reducedMotion ? 0 : 0.72, ease: EASE_OUT }}
              >
                <div className="absolute inset-x-0 top-0 h-[2px] bg-[#0B8FC2]" />
              </m.div>
            </div>
            <div
              className="pointer-events-none absolute inset-0 z-20 border-[10px] border-transparent"
              aria-hidden="true"
            />
          </div>
          <div className="mx-auto mt-3 grid max-w-3xl grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 rounded-xl border border-border-color bg-card-bg-solid p-3 text-start sm:grid-cols-[auto_auto_1fr] sm:items-center">
            <span className="font-mono text-xs font-bold text-accent3">
              <bdi dir="ltr">{String(step + 1).padStart(2, "0")}</bdi>
            </span>
            <h4 className="heading-item text-text-primary">{module.name}</h4>
            <span className="col-span-2 text-xs leading-5 text-text-secondary sm:col-span-1">
              {phase === 0
                ? `چیست: ${module.what}`
                : phase === 4
                  ? `چیست: ${module.what} چرا: ${module.why}`
                  : PHASES[phase]}
            </span>
          </div>
          <div className="mx-auto mt-3 flex max-w-3xl flex-wrap items-center justify-between gap-2">
            <fieldset className="flex min-w-0 flex-wrap gap-1.5 @sm/blueprint:flex-nowrap">
              <legend className="sr-only">انتخاب ماژول</legend>
              {MODULES.map((item, index) => (
                <button
                  key={item.name}
                  type="button"
                  aria-pressed={step === index}
                  aria-current={step === index ? "step" : undefined}
                  onClick={() => selectStep(index)}
                  className={cn(
                    "min-h-11 max-w-full rounded-lg border px-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-card-bg-solid",
                    reducedMotion
                      ? "transition-none"
                      : "transition-colors duration-150 ease-[var(--ease-out)]",
                    step === index
                      ? "border-accent3 bg-accent3/10 text-accent3"
                      : "border-border-color text-text-secondary pointer-fine:hover:bg-secondary",
                  )}
                >
                  <bdi dir="ltr">{index + 1}.</bdi> {item.name}
                </button>
              ))}
            </fieldset>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={isPaused}
              aria-label={
                reducedMotion
                  ? "پخش خودکار با تنظیم حرکت فعلی غیرفعال است"
                  : isPaused
                    ? "ادامهٔ پخش معرفی نقشه"
                    : "توقف پخش معرفی نقشه"
              }
              disabled={reducedMotion}
              className="min-h-11 min-w-11 focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-card-bg-solid"
              onClick={() => {
                setSelectedStep(step);
                setPaused((value) => !value);
              }}
            >
              {reducedMotion ? "حرکت خاموش" : isPaused ? "ادامهٔ معرفی" : "توقف معرفی"}
            </Button>
          </div>
          <p className="sr-only" aria-live="polite" aria-atomic="true">
            {stepAnnouncement}
          </p>
        </section>
      </section>
    </LazyMotion>
  );
}
