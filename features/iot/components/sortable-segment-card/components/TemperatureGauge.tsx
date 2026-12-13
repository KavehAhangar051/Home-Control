"use client";

import React, { type ReactNode } from "react";
import { CustomGauge } from "./custom-gauge";
import type { AnalogGaugeRangeConfig, AnalogGaugeTone } from "@/features/iot/utils/analogInput";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface TemperatureGaugeProps {
  title: string;
  value: number;
  gaugeTitle: string;
  gaugeUnit: string;
  gaugeDecimals: number;
  gaugeRange: AnalogGaugeRangeConfig;
  gaugeStartAngle: number;
  gaugeEndAngle: number;
  gaugeTickCount: number;
  activeTone?: AnalogGaugeTone;
  icon: ReactNode;
  isAlertHigh: boolean;
  isRefreshing: boolean;
  isCompact: boolean;
  isUltraCompact: boolean;
  animationsEnabled: boolean;
  onRefresh: () => void;
}

function TemperatureGauge({
  title,
  value,
  gaugeTitle,
  gaugeUnit,
  gaugeDecimals,
  gaugeRange,
  gaugeStartAngle,
  gaugeEndAngle,
  gaugeTickCount,
  activeTone,
  icon,
  isAlertHigh,
  isRefreshing,
  isCompact,
  isUltraCompact,
  animationsEnabled,
  onRefresh,
}: TemperatureGaugeProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const shouldAnimate = animationsEnabled && !dashboardReduced;
  const sectionSize = isUltraCompact ? "min-h-36" : isCompact ? "min-h-44" : "min-h-48";

  const gaugeSize = isUltraCompact
    ? "max-h-20 max-w-24"
    : isCompact
      ? "max-h-26 max-w-32"
      : "max-h-30 max-w-36";

  return (
    <section
      aria-label={`${title}: ${value.toFixed(gaugeDecimals)} ${gaugeUnit}`}
      className={`flex size-full flex-col gap-0.5 px-1.5 py-1 text-text-primary ${sectionSize}`}
    >
      <div className="flex min-h-11 min-w-0 items-center justify-between gap-2 pe-14">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center text-text-secondary"
          >
            {icon}
          </span>
          <span className="truncate text-sm font-semibold" title={title}>
            {title}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {isAlertHigh ? (
            <span className="rounded-md border border-border-color px-2 py-1 text-[10px] font-medium text-text-secondary">
              هشدار
            </span>
          ) : null}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onRefresh}
                  aria-label={`خواندن آنی ${title}`}
                  className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-secondary text-text-secondary transition-colors hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.96]"
                >
                  <RefreshCw
                    className={`size-4 ${isRefreshing ? "animate-spin" : ""}`}
                    strokeWidth={2}
                  />
                </button>
              }
            />
            <TooltipContent dir="rtl" className="z-[150]">
              خواندن آنی دما
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center" dir="ltr">
        <div className={`inline-block h-full max-w-full aspect-[1.12/1] ${gaugeSize}`}>
          <CustomGauge
            value={value}
            min={gaugeRange.min}
            max={gaugeRange.max}
            title={gaugeTitle}
            unit={gaugeUnit}
            decimals={gaugeDecimals}
            startAngle={gaugeStartAngle}
            endAngle={gaugeEndAngle}
            tickCount={gaugeTickCount}
            cutoffs={gaugeRange.cutoffs}
            activeTone={activeTone}
            animationsEnabled={shouldAnimate}
          />
        </div>
      </div>
      <span className="sr-only">
        {title}: {value.toFixed(gaugeDecimals)} {gaugeUnit}
      </span>
    </section>
  );
}

export default React.memo(TemperatureGauge);
