"use client";

import { useCallback, useEffect, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { Activity } from "@/components/ui/hugeicons-groups/media";
import { RefreshCw, Trash2 } from "@/components/ui/hugeicons-groups/shell";
import { Toggle } from "@/components/ui/toggle";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";
import {
  type DashboardPerfSnapshot,
  getDashboardPerfReport,
  isDiagnosticsPersisted,
  setDiagnosticsPersisted,
} from "@/lib/perfObserver";
import {
  getPerfumeSnapshot,
  type PerfumeSnapshot,
  startPerfumeMonitor,
  subscribePerfume,
} from "@/lib/perfumeMonitor";
import {
  getWebVitalsSnapshot,
  startWebVitalsMonitor,
  subscribeWebVitals,
  type WebVitalsSnapshot,
} from "@/lib/webVitalsMonitor";
import OptimizationPerfumePanel from "./OptimizationPerfumePanel";
import OptimizationR3fPanel from "./OptimizationR3fPanel";
import OptimizationVitalsPanel from "./OptimizationVitalsPanel";

type OptimizationToolTab = "vitals" | "perfume" | "r3f";

interface OptimizationToolsCardProps {
  animationsEnabled: boolean;
  isDark: boolean;
}

const TOOL_TABS: readonly { id: OptimizationToolTab; label: string }[] = [
  { id: "vitals", label: "Web Vitals" },
  { id: "perfume", label: "Perfume.js" },
  { id: "r3f", label: "React Three Fiber" },
];

export default function OptimizationToolsCard({
  animationsEnabled,
  isDark,
}: OptimizationToolsCardProps) {
  const [activeTab, setActiveTab] = useState<OptimizationToolTab>("vitals");
  const [persisted, setPersisted] = useState(false);
  const [vitals, setVitals] = useState<WebVitalsSnapshot>(() => getWebVitalsSnapshot());
  const [perfume, setPerfume] = useState<PerfumeSnapshot>(() => getPerfumeSnapshot());
  const [perfReport, setPerfReport] = useState<DashboardPerfSnapshot | null>(null);

  const refreshReport = useCallback(() => {
    const nextReport = getDashboardPerfReport();
    setPerfReport(nextReport);
    setVitals(getWebVitalsSnapshot());
    setPerfume(getPerfumeSnapshot());
  }, []);

  useEffect(() => {
    setPersisted(isDiagnosticsPersisted());
    startWebVitalsMonitor();
    startPerfumeMonitor();

    const unsubVitals = subscribeWebVitals((nextVitals) => {
      setVitals(nextVitals);
    });
    const unsubPerfume = subscribePerfume((nextPerfume) => {
      setPerfume(nextPerfume);
    });

    refreshReport();

    return () => {
      unsubVitals();
      unsubPerfume();
    };
  }, [refreshReport]);

  const handleTogglePersisted = () => {
    const nextValue = !persisted;
    setPersisted(nextValue);
    setDiagnosticsPersisted(nextValue);

    if (nextValue) soundManager.playToggleOn();
    else soundManager.playToggleOff();

    triggerHaptic(nextValue ? "toggleOn" : "toggleOff");
    refreshReport();
  };

  const handleReset = () => {
    window.__dashboardPerf?.reset();
    refreshReport();
  };

  return (
    <div className="border-b border-border-color pb-3.5 sm:pb-4">
      <div className="space-y-3 rounded-xl border border-border-color bg-card-bg p-3 text-right sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity aria-hidden="true" className="size-4 text-accent3" />
            <span className="text-xs font-semibold text-text-primary">
              ابزارهای بهینه‌سازی و سنجش عملکرد
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={refreshReport}
              aria-label="به‌روزرسانی شاخص‌های عملکرد"
              className="inline-flex size-8 items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer"
            >
              <RefreshCw aria-hidden="true" className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={handleReset}
              aria-label="پاک‌سازی داده‌های نشست جاری"
              className="inline-flex size-8 items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer"
            >
              <Trash2 aria-hidden="true" className="size-3.5" />
            </button>
          </div>
        </div>

        <Toggle
          variant="outline"
          pressed={persisted}
          onPressedChange={handleTogglePersisted}
          aria-label="پایش خودکار عملکرد از ابتدای بارگذاری"
          className={`switch-toggle h-auto min-h-14 flex w-full items-center justify-between gap-3 rounded-lg border p-2.5 text-right transition-[background-color,border-color] duration-150 ${
            persisted
              ? "border-accent3 bg-card-hover-bg"
              : "border-border-color bg-bg-main/60 hover:bg-card-hover-bg"
          }`}
        >
          <span className="min-w-0 flex-1 space-y-0.5 text-right">
            <span
              className={`block font-sans text-xs font-medium leading-5 ${
                persisted ? "text-accent3" : "text-text-primary"
              }`}
            >
              پایش خودکار از ابتدای بارگذاری
            </span>
            <span className="block font-sans text-[11px] leading-relaxed text-text-secondary">
              {persisted
                ? "فعال · ثبت خودکار Web Vitals و Perfume.js در هر بازگشایی"
                : "فقط هنگام باز کردن این بخش اجرا می‌شود"}
            </span>
          </span>
          <GrainToggleEffect
            value={persisted}
            size="sm"
            onColor="var(--accent3)"
            offColor="var(--bg-main)"
            reducedMotion={!animationsEnabled}
            className="shrink-0"
          />
        </Toggle>

        <div
          role="tablist"
          aria-label="ابزارهای بهینه‌سازی داشبورد"
          className="grid grid-cols-3 gap-1.5 rounded-lg border border-border-color bg-bg-main p-1"
        >
          {TOOL_TABS.map((tab) => {
            const selected = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id !== "r3f") refreshReport();
                }}
                dir="ltr"
                className={`rounded-md px-2 py-1.5 font-mono text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer ${
                  selected
                    ? "bg-accent3 text-accent3-foreground"
                    : "text-text-secondary hover:bg-card-hover-bg hover:text-text-primary"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab === "r3f" ? (
          <div role="tabpanel" aria-label="React Three Fiber">
            <OptimizationR3fPanel isDark={isDark} animationsEnabled={animationsEnabled} />
          </div>
        ) : (
          <AutoHeight deps={[activeTab, vitals.updatedAt, perfume.updatedAt]}>
            <Effect
              key={activeTab}
              fade
              slide={{ direction: "down", offset: 4 }}
              transition={{ duration: animationsEnabled ? 0.18 : 0.01, ease: [0.22, 1, 0.36, 1] }}
              role="tabpanel"
              aria-label={activeTab === "vitals" ? "Web Vitals" : "Perfume.js"}
            >
              {activeTab === "vitals" ? (
                <OptimizationVitalsPanel vitals={vitals} perfReport={perfReport} />
              ) : (
                <OptimizationPerfumePanel perfume={perfume} onRefresh={refreshReport} />
              )}
            </Effect>
          </AutoHeight>
        )}
      </div>
    </div>
  );
}
